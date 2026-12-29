// R-38: buscador de AI Match, selección múltiple, descarte en lote con deshacer
// y papelera, contra una API simulada que recuerda lo descartado.
import { test, expect, injectAuth } from '../fixtures/base.js';

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const job = (n, extra = {}) => ({
  id: uuid(n), job_ref: uuid(n), source: 'jobicy', title: `Offer ${n}`, company: `Company ${n}`,
  url: `https://example.com/${n}`, summary: 'Summary', tags: [], ai_score: 90 - n, fit: 'high', ...extra,
});
const JOBS = [1, 2, 3, 4].map((n) => job(n));
const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

async function mockDismissals(page) {
  const dismissed = new Set([uuid(9)]);
  const visible = (jobs) => jobs.filter(({ id }) => !dismissed.has(id));
  await page.route('**/api/v1/dismissals', (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill(json({
        undo_hours: 24,
        items: [...dismissed].map((id) => ({
          vacancy_id: id, title: `Offer ${Number(id.slice(-4))}`, company: '', source: null,
          dismissed_at: '2026-12-29T10:00:00Z',
        })),
      }));
    }
    const { vacancy_ids: ids, action } = route.request().postDataJSON();
    ids.forEach((id) => (action === 'dismiss' ? dismissed.add(id) : dismissed.delete(id)));
    return route.fulfill(json({ applied: ids, skipped: [] }));
  });
  await page.route('**/api/v1/ai-match/analyze/result*', (route) => {
    const q = new URL(route.request().url()).searchParams.get('q')?.toLowerCase() ?? '';
    const results = visible([...JOBS, job(9)]).filter(({ title }) => title.toLowerCase().includes(q));
    return route.fulfill(json({ available: true, source: 'core', data: { results, metadata: { computed_at: 't' } } }));
  });
  await page.route('**/api/v1/dashboard/job-sources', (route) => route.fulfill(json({
    warnings: [],
    // La segunda oferta es de un portal que sólo manda su propio identificador.
    sources: { jobicy: { jobs: [job(1), { id: '77', source: 'jobicy', title: 'Portal offer', url: 'https://example.com/77' }] } },
  })));
  await page.route('**/api/v1/jobs/search?*', (route) => route.fulfill(json({
    data: visible(JOBS), metadata: { total: null, has_more: false, next_cursor: null },
  })));
}

const isCompact = () => test.info().project.metadata.expectedLayout === 'compact';

// En escritorio las ventanas se recogen solas al cargar y hay que abrirlas.
async function openWindow(page, id) {
  const win = page.locator(`[aria-labelledby="${id}-title"]`);
  await expect(win).toHaveClass(/window-collapsed/, { timeout: 15_000 });
  await win.getByRole('button', { name: 'Minimize' }).click();
  await expect(win).not.toHaveClass(/window-collapsed/);
  // Se abre donde estaba recogida, a veces en parte fuera de la pantalla: se
  // arrastra por la cabecera, como haría una persona.
  const title = await win.locator(`#${id}-title`).boundingBox();
  await page.mouse.move(title.x + 5, title.y + 5);
  await page.mouse.down();
  await page.mouse.move(350, 60, { steps: 5 });
  await page.mouse.up();
  return win;
}

const offers = (scope) => scope.getByRole('checkbox', { name: /^Select: / });

test.beforeEach(async ({ page }) => {
  await mockDismissals(page);
  await injectAuth(page);
  await page.goto('/dashboard');
});

test.describe('ventanas de escritorio', () => {
  test.skip(() => test.info().project.name !== 'chromium');

  test('AI Match: buscar, descartar un lote y deshacer', async ({ page }) => {
    const win = await openWindow(page, 'ai-match-window');
    await expect(offers(win)).toHaveCount(4);

    await win.getByRole('searchbox').fill('offer 2');
    await expect(win.getByText('1 match', { exact: true })).toBeVisible();
    await expect(offers(win)).toHaveCount(1);
    await win.getByRole('searchbox').fill('');
    await expect(offers(win)).toHaveCount(4);

    await win.getByRole('checkbox', { name: 'Select: Offer 1' }).check();
    await win.getByRole('checkbox', { name: 'Select: Offer 3' }).check();
    await win.getByRole('button', { name: 'Dismiss selected' }).click();
    await expect(win.getByText('2 offers dismissed.')).toBeVisible();
    await expect(offers(win)).toHaveCount(2);
    await win.getByRole('button', { name: 'Undo' }).click();
    await expect(offers(win)).toHaveCount(4);
  });

  test('AI Match: sólo con el teclado', async ({ page }) => {
    const win = await openWindow(page, 'ai-match-window');
    await win.getByRole('checkbox', { name: /^Select the 4 shown/ }).focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('Tab');
    await expect(win.getByRole('button', { name: 'Dismiss selected' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(win.getByText('4 offers dismissed.')).toBeVisible();
    // El foco pasa al aviso: «deshacer» queda a un tabulador.
    await page.keyboard.press('Tab');
    await expect(win.getByRole('button', { name: 'Undo' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(offers(win)).toHaveCount(4);
  });

  test('AI Match: recuperar de la papelera una oferta que no estaba cargada', async ({ page }) => {
    const win = await openWindow(page, 'ai-match-window');
    await win.getByRole('button', { name: 'Recently dismissed' }).click();
    await win.getByRole('button', { name: 'Restore: Offer 9' }).click();
    await expect(win.getByText('Nothing dismissed recently.')).toBeVisible();
    await expect(win.getByText(/Bringing the restored offers back/)).toBeVisible();
    await expect(win.getByRole('checkbox', { name: 'Select: Offer 9' })).toBeVisible({ timeout: 10_000 });
  });

  test('bolsas: casilla sólo con id de vacante, y el descarte llega a AI Match', async ({ page }) => {
    const board = await openWindow(page, 'job-board-window');
    await expect(board.getByText('Portal offer')).toBeVisible();
    await expect(offers(board)).toHaveCount(1);
    await board.getByRole('button', { name: 'Dismiss: Offer 1' }).click();
    await expect(board.getByText('1 offer dismissed.')).toBeVisible();
    await expect(offers(board)).toHaveCount(0);
    // Recogida, para que no tape a la otra.
    await board.getByRole('button', { name: 'Minimize' }).click();
    const match = await openWindow(page, 'ai-match-window');
    await expect(offers(match)).toHaveCount(3);
  });

  test('búsqueda avanzada: descartar un lote y deshacer', async ({ page }) => {
    const win = await openWindow(page, 'job-search-window');
    await win.locator('#jobsearch-tab-filter').click();
    await win.getByRole('textbox').first().fill('offer');
    await win.getByRole('textbox').first().press('Enter');
    await expect(offers(win)).toHaveCount(4);
    await win.getByRole('checkbox', { name: /^Select the 4 shown/ }).check();
    await win.getByRole('button', { name: 'Dismiss selected' }).click();
    await expect(offers(win)).toHaveCount(0);
    await win.getByRole('button', { name: 'Undo' }).click();
    await expect(offers(win)).toHaveCount(4);
  });
});

test('compacto: la barra cabe y sus objetivos miden 44 px', async ({ page }) => {
  test.skip(!isCompact());
  await page.locator('#dashboard-tab-jobs').click();
  const board = page.locator('#dashboard-panel-jobs');
  await board.getByRole('checkbox', { name: 'Select: Offer 1' }).check();
  for (const target of await board.locator('.dismissal-btn, .dismissable-check, .dismissal-select-all').all()) {
    expect((await target.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await board.getByRole('button', { name: 'Dismiss selected' }).click();
  await expect(board.getByText('1 offer dismissed.')).toBeVisible();
});
