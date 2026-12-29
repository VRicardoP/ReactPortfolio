import { renderHook, act, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { DismissalsProvider } from '../../context/DismissalsContext'
import useAIJobMatch, { ALL_MATCH_SOURCES, TAB_RESULTS, TAB_SKILLS_GAP } from '../useAIJobMatch'

// Characterization tests for the AI match hook: core feed lifecycle
// (persisted result + start re-read, no progress polling), pagination,
// translation cache and guarded tabs.

const mockAuthenticatedFetch = vi.fn()

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    authenticatedFetch: mockAuthenticatedFetch,
    isAuthenticated: true,
  }),
}))

const makeJobs = (n, extra = {}) =>
  Array.from({ length: n }, (_, i) => ({ id: `j${i}`, title: `Job ${i}`, ...extra }))

const okJson = (body) => ({ ok: true, json: () => Promise.resolve(body) })

// DT-187: `authenticatedFetch` LANZA ante cualquier respuesta que no sea 2xx,
// con `status` en el error. Antes estos tests devolvian `{ ok: false }`, un
// escenario que en produccion no ocurre, y por eso los hooks arrastraban ramas
// `!response.ok` inalcanzables. El fallo se simula ahora como el real.
const httpError = (status) =>
    Object.assign(new Error(`HTTP ${status}`), { status })

const storedResult = (jobs, metadata = null) =>
  okJson({ available: true, data: { results: jobs, metadata } })

const noStoredResult = () => okJson({ available: false, data: null })

/**
 * Route the fetch mock by URL substring. Later calls can override a route by
 * passing a function responder (called with url, opts). First match wins.
 */
const routeFetch = (routes) => {
  mockAuthenticatedFetch.mockImplementation((url, opts) => {
    for (const [pattern, responder] of routes) {
      if (url.includes(pattern)) {
        const valor = typeof responder === 'function' ? responder(url, opts) : responder
        return valor instanceof Error ? Promise.reject(valor) : Promise.resolve(valor)
      }
    }
    return Promise.reject(httpError(404))
  })
}

const idleMountRoutes = [
  ['/analyze/result', noStoredResult()],
]

describe('useAIJobMatch', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('starts empty on the results tab when no stored result exists', async () => {
    routeFetch(idleMountRoutes)
    const { result } = renderHook(() => useAIJobMatch(), { wrapper: DismissalsProvider })
    await waitFor(() => {
      expect(mockAuthenticatedFetch).toHaveBeenCalled()
    })
    expect(result.current.results).toEqual([])
    expect(result.current.metadata).toBeNull()
    expect(result.current.loading).toBe(false)
    expect(result.current.error).toBeNull()
    expect(result.current.page).toBe(0)
    expect(result.current.totalPages).toBe(1)
    expect(result.current.activeTab).toBe(TAB_RESULTS)
    expect(result.current.llmUnavailable).toBe(false)
  })

  it('loads the persisted result automatically on mount', async () => {
    routeFetch([
      ['/analyze/result', storedResult(makeJobs(3), { total_jobs_analyzed: 3, computed_at: '2026-07-19T10:00:00Z' })],
    ])
    const { result } = renderHook(() => useAIJobMatch(), { wrapper: DismissalsProvider })
    await waitFor(() => {
      expect(result.current.results).toHaveLength(3)
    })
    expect(result.current.metadata.computed_at).toBe('2026-07-19T10:00:00Z')
    expect(result.current.loading).toBe(false)
  })

  it('runAnalysis re-reads the core feed from the start response and stores results', async () => {
    routeFetch([
      ['/analyze/start', okJson({ status: 'cached', source: 'core', data: { results: makeJobs(3), metadata: { total_jobs_analyzed: 3, total_time_ms: 1200 } } })],
      ['/analyze/result', noStoredResult()],
    ])
    const { result } = renderHook(() => useAIJobMatch(), { wrapper: DismissalsProvider })

    await act(async () => {
      await result.current.runAnalysis()
    })

    expect(mockAuthenticatedFetch).toHaveBeenCalledWith(
      // DT-161: se enviaba `?force=true` y el backend lo IGNORABA; el nucleo
      // central mantiene el feed al dia por su cuenta.
      expect.stringContaining('/api/v1/ai-match/analyze/start'),
      expect.objectContaining({ method: 'POST' })
    )
    expect(result.current.results).toHaveLength(3)
    expect(result.current.metadata).toEqual({ total_jobs_analyzed: 3, total_time_ms: 1200 })
    expect(result.current.page).toBe(0)
    expect(result.current.loading).toBe(false)
  })

  it('start failure sets error and keeps previous results and page', async () => {
    // Seed 15 results via mount, move to page 1
    routeFetch([
      ['/analyze/result', storedResult(makeJobs(15))],
    ])
    const { result } = renderHook(() => useAIJobMatch(), { wrapper: DismissalsProvider })
    await waitFor(() => expect(result.current.results).toHaveLength(15))
    act(() => result.current.nextPage())
    expect(result.current.page).toBe(1)

    routeFetch([
      ['/analyze/start', httpError(500)],
    ])
    await act(async () => {
      await result.current.runAnalysis()
    })

    expect(result.current.error).toBe('HTTP 500')
    expect(result.current.results).toHaveLength(15) // previous results kept
    expect(result.current.page).toBe(1) // page NOT reset on error
  })

  it('paginates with AI_MATCH_PAGE_SIZE slices', async () => {
    routeFetch([
      ['/analyze/result', storedResult(makeJobs(25))],
    ])
    const { result } = renderHook(() => useAIJobMatch(), { wrapper: DismissalsProvider })
    await waitFor(() => expect(result.current.results).toHaveLength(25))

    expect(result.current.totalPages).toBe(3)
    expect(result.current.pagedResults).toHaveLength(10)
    expect(result.current.pagedResults[0].id).toBe('j0')

    act(() => result.current.nextPage())
    expect(result.current.pagedResults[0].id).toBe('j10')

    act(() => result.current.prevPage())
    expect(result.current.pagedResults[0].id).toBe('j0')
  })

  it('filters the complete feed by portal and remote jobs before paginating', async () => {
    const jobs = [
      { id: 'j0', title: 'A', source: 'jobicy', remote: true },
      { id: 'j1', title: 'B', source: 'jobicy', remote: false },
      { id: 'j2', title: 'C', source: 'remotive', remote: true },
      { id: 'j3', title: 'D', source: 'remotive', remote: false },
    ];
    routeFetch([
      ['/analyze/result', storedResult(jobs)],
    ]);
    const { result } = renderHook(() => useAIJobMatch(), { wrapper: DismissalsProvider });
    await waitFor(() => expect(result.current.results).toHaveLength(4));

    expect(result.current.availableSources).toEqual(['jobicy', 'remotive']);
    expect(result.current.sourceCounts[ALL_MATCH_SOURCES]).toBe(4);

    act(() => result.current.selectSource('jobicy'));
    expect(result.current.filteredResults.map(job => job.id)).toEqual(['j0', 'j1']);

    act(() => result.current.toggleRemoteOnly());
    expect(result.current.filteredResults.map(job => job.id)).toEqual(['j0']);
    expect(result.current.sourceCounts).toMatchObject({ all: 2, jobicy: 1, remotive: 1 });

    act(() => result.current.selectSource('remotive'));
    expect(result.current.filteredResults.map(job => job.id)).toEqual(['j2']);
  });

  it('toggleExpanded expands a global slot and collapses it on repeat', async () => {
    routeFetch(idleMountRoutes)
    const { result } = renderHook(() => useAIJobMatch(), { wrapper: DismissalsProvider })
    act(() => result.current.toggleExpanded(12))
    expect(result.current.expandedId).toBe(12)
    act(() => result.current.toggleExpanded(12))
    expect(result.current.expandedId).toBeNull()
  })

  it('translateTitles posts only untranslated titles of the current page and merges additively', async () => {
    routeFetch([
      ['/analyze/result', storedResult(makeJobs(2))],
      ['/translate-titles', okJson({ translations: { 'Job 0': 'Trabajo 0' } })],
    ])
    const { result } = renderHook(() => useAIJobMatch(), { wrapper: DismissalsProvider })
    await waitFor(() => expect(result.current.results).toHaveLength(2))

    await act(async () => {
      await result.current.translateTitles()
    })

    expect(mockAuthenticatedFetch).toHaveBeenLastCalledWith(
      expect.stringContaining('/api/v1/ai-match/translate-titles'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ titles: ['Job 0', 'Job 1'] }),
      })
    )
    expect(result.current.translatedTitles).toEqual({ 'Job 0': 'Trabajo 0' })

    // Second call: 'Job 0' already cached -> only 'Job 1' sent
    routeFetch([
      ['/translate-titles', okJson({ translations: { 'Job 1': 'Trabajo 1' } })],
    ])
    await act(async () => {
      await result.current.translateTitles()
    })
    expect(mockAuthenticatedFetch).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ body: JSON.stringify({ titles: ['Job 1'] }) })
    )
    // Additive merge, nothing cleared
    expect(result.current.translatedTitles).toEqual({ 'Job 0': 'Trabajo 0', 'Job 1': 'Trabajo 1' })
  })

  it('translateTitles is a no-op when every title on the page is already translated', async () => {
    routeFetch([
      ['/analyze/result', storedResult(makeJobs(1))],
      ['/translate-titles', okJson({ translations: { 'Job 0': 'X' } })],
    ])
    const { result } = renderHook(() => useAIJobMatch(), { wrapper: DismissalsProvider })
    await waitFor(() => expect(result.current.results).toHaveLength(1))
    await act(async () => {
      await result.current.translateTitles()
    })
    mockAuthenticatedFetch.mockClear()

    await act(async () => {
      await result.current.translateTitles()
    })
    expect(mockAuthenticatedFetch).not.toHaveBeenCalled()
  })

  it('translation failure is silent: no error state, cache untouched', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    routeFetch([
      ['/analyze/result', storedResult(makeJobs(1))],
    ])
    const { result } = renderHook(() => useAIJobMatch(), { wrapper: DismissalsProvider })
    await waitFor(() => expect(result.current.results).toHaveLength(1))

    mockAuthenticatedFetch.mockRejectedValueOnce(new Error('boom'))
    await act(async () => {
      await result.current.translateTitles()
    })

    expect(result.current.error).toBeNull() // analyze error state untouched
    expect(result.current.translatedTitles).toEqual({})
    expect(result.current.translating).toBe(false)
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('selectTab blocks Skills Gap while the LLM is unavailable', async () => {
    routeFetch([
      ['/analyze/result', storedResult(makeJobs(2, { llm_unavailable: true }))],
    ])
    const { result } = renderHook(() => useAIJobMatch(), { wrapper: DismissalsProvider })
    await waitFor(() => expect(result.current.results).toHaveLength(2))

    expect(result.current.llmUnavailable).toBe(true)
    act(() => result.current.selectTab(TAB_SKILLS_GAP))
    expect(result.current.activeTab).toBe(TAB_RESULTS) // blocked
  })

  it('forces back to Results if the LLM becomes unavailable while Skills Gap is open', async () => {
    routeFetch([
      ['/analyze/result', storedResult(makeJobs(2))],
    ])
    const { result } = renderHook(() => useAIJobMatch(), { wrapper: DismissalsProvider })
    await waitFor(() => expect(result.current.results).toHaveLength(2))
    act(() => result.current.selectTab(TAB_SKILLS_GAP))
    expect(result.current.activeTab).toBe(TAB_SKILLS_GAP)

    // Re-analysis returns llm_unavailable results -> effect resets the tab
    routeFetch([
      ['/analyze/start', okJson({ status: 'cached', source: 'core', data: { results: makeJobs(2, { llm_unavailable: true }) } })],
    ])
    await act(async () => {
      await result.current.runAnalysis()
    })

    await waitFor(() => {
      expect(result.current.activeTab).toBe(TAB_RESULTS)
    })
  })
})


describe('core background feed', () => {
  beforeEach(() => vi.clearAllMocks())

  it('loads core data without attaching to legacy progress', async () => {
    routeFetch([
      ['/analyze/result', okJson({ available: true, source: 'core', data: { results: makeJobs(2), metadata: { source: 'core_feed' } } })],
    ])
    const { result } = renderHook(() => useAIJobMatch(), { wrapper: DismissalsProvider })
    await waitFor(() => expect(result.current.results).toHaveLength(2))
    expect(result.current.dataSource).toBe('core')
    expect(mockAuthenticatedFetch).toHaveBeenCalledTimes(1)
  })

  it('uses the core start response without a second feed request or polling', async () => {
    routeFetch(idleMountRoutes)
    const { result } = renderHook(() => useAIJobMatch(), { wrapper: DismissalsProvider })
    await waitFor(() => expect(mockAuthenticatedFetch).toHaveBeenCalledTimes(1))
    mockAuthenticatedFetch.mockClear()
    routeFetch([
      ['/analyze/start', okJson({ status: 'cached', source: 'core', data: { results: makeJobs(50), metadata: { source: 'core_feed' } } })],
    ])
    await act(async () => { await result.current.runAnalysis() })
    expect(mockAuthenticatedFetch).toHaveBeenCalledTimes(1)
    expect(result.current.results).toHaveLength(50)
    expect(result.current.dataSource).toBe('core')
  })

  it('never polls the legacy progress route, even when start carries no data', async () => {
    routeFetch([
      ['/analyze/result', noStoredResult()],
      ['/analyze/start', okJson({ status: 'started' })],
    ])
    const { result } = renderHook(() => useAIJobMatch(), { wrapper: DismissalsProvider })
    await act(async () => { await result.current.runAnalysis() })
    const urls = mockAuthenticatedFetch.mock.calls.map(([url]) => url)
    expect(urls.some(url => url.includes('/analyze/progress'))).toBe(false)
    expect(result.current.loading).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('an unavailable core is not represented as a successful empty feed', async () => {
    routeFetch([['/analyze/result', httpError(503)]])
    const { result } = renderHook(() => useAIJobMatch(), { wrapper: DismissalsProvider })
    await waitFor(() => expect(result.current.error).toBe('HTTP 503'))
  })

  it('exposes canary fallback provenance', async () => {
    routeFetch([
      ['/analyze/result', okJson({ available: true, source: 'local_fallback', data: { results: makeJobs(1), metadata: {} } })],
    ])
    const { result } = renderHook(() => useAIJobMatch(), { wrapper: DismissalsProvider })
    await waitFor(() => expect(result.current.results).toHaveLength(1))
    expect(result.current.dataSource).toBe('local_fallback')
  })
})

// R-37: la carga inicial y la relectura a petición pueden solaparse, porque el
// botón está activo mientras la inicial sigue en vuelo.
describe('carga inicial solapada con una relectura', () => {
  beforeEach(() => vi.clearAllMocks())

  const mountWithPendingInitialLoad = (startResponder) => {
    let initialLoad
    const pending = new Promise((resolve, reject) => { initialLoad = { resolve, reject } })
    routeFetch([
      ['/analyze/result', () => pending],
      ['/analyze/start', startResponder],
    ])
    const { result } = renderHook(() => useAIJobMatch(), { wrapper: DismissalsProvider })
    return { result, initialLoad }
  }

  const freshFeed = okJson({ source: 'core', data: { results: makeJobs(3) } })

  it('la carga inicial que llega tarde no pisa la relectura', async () => {
    const { result, initialLoad } = mountWithPendingInitialLoad(freshFeed)
    await act(() => result.current.runAnalysis())
    await act(async () => initialLoad.resolve(storedResult(makeJobs(1))))
    expect(result.current.results).toHaveLength(3)
    expect(result.current.dataSource).toBe('core')
  })

  it('el fallo tardío de la carga inicial no da error sobre la relectura', async () => {
    const { result, initialLoad } = mountWithPendingInitialLoad(freshFeed)
    await act(() => result.current.runAnalysis())
    await act(async () => initialLoad.reject(httpError(503)))
    expect(result.current.results).toHaveLength(3)
    expect(result.current.error).toBeNull()
  })

  it('si la relectura falla, la carga inicial sí se muestra', async () => {
    const { result, initialLoad } = mountWithPendingInitialLoad(httpError(500))
    await act(() => result.current.runAnalysis())
    await act(async () => initialLoad.resolve(storedResult(makeJobs(1))))
    expect(result.current.results).toHaveLength(1)
  })
})
