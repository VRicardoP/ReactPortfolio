import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DismissalsProvider, useDismissals } from '../../context/DismissalsContext'
import { RESTORE_LATE, RESTORE_WAITING } from '../useRestoredOffers'
import useAIJobMatch from '../useAIJobMatch'

// Buscador del feed y vuelta de lo recuperado de la papelera.

const mockFetch = vi.fn()
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ authenticatedFetch: mockFetch }) }))

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const job = (n) => ({ id: uuid(n), job_ref: uuid(n), source: 'jobicy', title: `Job ${n}` })
const feed = (...ns) => ({
  ok: true,
  json: async () => ({ available: true, source: 'core', data: { results: ns.map(job), metadata: { computed_at: 't' } } }),
})
const titles = (result) => result.current.results.map(({ title }) => title)
const resultCalls = () => mockFetch.mock.calls.filter(([url]) => url.includes('/analyze/result')).length

const deferred = () => {
  let resolve
  let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

// `reads(q)` contesta las lecturas del feed; los descartes se aplican enteros.
const route = (reads) => mockFetch.mockImplementation(async (url, options) => {
  if (url.includes('/dismissals')) {
    return { ok: true, json: async () => ({ applied: JSON.parse(options.body).vacancy_ids, skipped: [] }) }
  }
  return reads(new URL(url, 'http://x').searchParams.get('q'))
})

const mount = async () => {
  const hook = renderHook(() => ({ ...useAIJobMatch(), apply: useDismissals().apply }), { wrapper: DismissalsProvider })
  await act(() => vi.advanceTimersByTimeAsync(0))
  return hook.result
}
const type = async (result, text, wait = 400) => {
  act(() => result.current.setSearchText(text))
  await act(() => vi.advanceTimersByTimeAsync(wait))
}

beforeEach(() => { vi.useFakeTimers(); mockFetch.mockReset() })
afterEach(() => vi.useRealTimers())

describe('buscador', () => {
  it('espera a la pausa al teclear y pide una sola vez, con el texto codificado', async () => {
    route(async (q) => (q ? feed(2) : feed(1, 2)))
    const result = await mount()
    await type(result, 'c', 100)
    await type(result, 'c+', 100)
    await type(result, ' c++ & q ', 399)
    expect(resultCalls()).toBe(1)
    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(resultCalls()).toBe(2)
    expect(mockFetch.mock.calls.at(-1)[0]).toBe('/api/v1/ai-match/analyze/result?q=c%2B%2B+%26+q')
    expect(titles(result)).toEqual(['Job 2'])
  })

  it('una respuesta vieja que llega tarde no pisa a la nueva', async () => {
    const slow = deferred()
    route(async (q) => ({ old: slow.promise, new: feed(3) })[q] ?? feed(1))
    const result = await mount()
    await type(result, 'old')
    expect(result.current.searching).toBe(true)
    await type(result, 'new')
    expect(titles(result)).toEqual(['Job 3'])
    await act(async () => slow.resolve(feed(2)))
    expect(titles(result)).toEqual(['Job 3'])
    expect(result.current.searching).toBe(false)
  })

  it('el fallo tardío de una búsqueda vieja tampoco la pisa', async () => {
    const slow = deferred()
    route(async (q) => ({ old: slow.promise, new: feed(3) })[q] ?? feed(1))
    const result = await mount()
    await type(result, 'old')
    await type(result, 'new')
    await act(async () => slow.reject(new Error('HTTP 503')))
    expect(titles(result)).toEqual(['Job 3'])
    expect(result.current.error).toBeNull()
  })

  it('si la búsqueda falla no deja la lista anterior como si fuese suya', async () => {
    route(async (q) => { if (q) throw new Error('HTTP 429'); return feed(1) })
    const result = await mount()
    await type(result, 'x')
    expect(result.current.error).toBe('HTTP 429')
    expect(titles(result)).toEqual([])
    await type(result, '')
    expect(result.current.error).toBeNull()
    expect(titles(result)).toEqual(['Job 1'])
  })

  it('un resultado no disponible tampoco deja la lista anterior', async () => {
    route(async (q) => (q ? { ok: true, json: async () => ({ available: false, data: null }) } : feed(1)))
    const result = await mount()
    await type(result, 'x')
    expect(titles(result)).toEqual([])
  })
})

describe('descartes', () => {
  it('descartar oculta al momento y deshacer devuelve la oferta sin releer el feed', async () => {
    route(async () => feed(1, 2))
    const result = await mount()
    await act(() => result.current.apply([uuid(1)], 'dismiss'))
    expect(titles(result)).toEqual(['Job 2'])
    await act(() => result.current.apply([uuid(1)], 'restore'))
    expect(titles(result)).toEqual(['Job 1', 'Job 2'])
    await act(() => vi.advanceTimersByTimeAsync(120000))
    expect(resultCalls()).toBe(1)
    expect(result.current.restoredStatus).toBeNull()
  })

  it('vaciar la última página lleva a la anterior', async () => {
    const all = Array.from({ length: 11 }, (_, i) => i)
    route(async () => feed(...all))
    const result = await mount()
    const last = result.current.totalPages - 1
    for (let i = 0; i < last; i += 1) act(() => result.current.nextPage())
    expect(result.current.page).toBe(last)
    await act(() => result.current.apply(result.current.pagedResults.map(({ id }) => id), 'dismiss'))
    expect(result.current.page).toBe(last - 1)
    expect(result.current.pagedResults.length).toBeGreaterThan(0)
  })

  it('lo recuperado de la papelera se espera hasta que vuelve, y se deja de preguntar', async () => {
    let ready = false
    route(async () => (ready ? feed(1, 9) : feed(1)))
    const result = await mount()
    await act(() => result.current.apply([uuid(9)], 'restore'))
    expect(result.current.restoredStatus).toBe(RESTORE_WAITING)
    await act(() => vi.advanceTimersByTimeAsync(5000))
    expect(titles(result)).toEqual(['Job 1'])
    ready = true
    await act(() => vi.advanceTimersByTimeAsync(15000))
    expect(titles(result)).toEqual(['Job 1', 'Job 9'])
    expect(result.current.restoredStatus).toBeNull()
    await act(() => vi.advanceTimersByTimeAsync(600000))
    expect(resultCalls()).toBe(3)
  })

  it('si no vuelve, deja de insistir tras cuatro intentos y lo dice', async () => {
    route(async () => feed(1))
    const result = await mount()
    await act(() => result.current.apply([uuid(9)], 'restore'))
    await act(() => vi.advanceTimersByTimeAsync(600000))
    expect(resultCalls()).toBe(5)
    expect(result.current.restoredStatus).toBe(RESTORE_LATE)
  })
})
