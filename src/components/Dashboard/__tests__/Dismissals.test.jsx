import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../i18n/index';
import i18n from 'i18next';
import { DismissalsProvider, useVisibleJobs } from '../../../context/DismissalsContext';
import useDismissAction from '../../../hooks/useDismissAction';
import DismissableJobList from '../dismissals/DismissableJobList';
import SavedSearchesPanel from '../JobSearchWindow/SavedSearchesPanel';
import TrashPanel from '../dismissals/TrashPanel';

// Selección, descarte en lote, deshacer y papelera, con los textos reales.

const mockFetch = vi.fn();
vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ authenticatedFetch: mockFetch }) }));

vi.mock('../../../context/ThemeContext', () => ({ useTheme: () => ({ theme: { text: '#ddd', primary: '#0f0' } }) }));

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const job = (n) => ({ id: `jobicy-${uuid(n)}`, vacancyId: uuid(n), source: 'jobicy', title: `Job ${n}` });
const JOBS = [job(1), job(2), { id: 'x-3', vacancyId: null, source: 'x', title: 'Job 3' }];

const List = ({ jobs = JOBS, view = 'a', trash = false }) => {
    const dismissal = useDismissAction();
    return (
        <>
            {trash && <TrashPanel id="trash" dismissal={dismissal} />}
            <DismissableJobList
                jobs={useVisibleJobs(jobs)}
                total={40}
                view={view}
                dismissal={dismissal}
                renderJob={(item, _, button) => <article>{item.title}{button}</article>}
            />
        </>
    );
};
const show = (props) => render(<List {...props} />, { wrapper: DismissalsProvider });
const reply = (body) => ({ ok: true, json: async () => body });
const applyAll = async (_, { body }) => reply({ applied: JSON.parse(body).vacancy_ids, skipped: [] });
const posts = () => mockFetch.mock.calls.filter(([, options]) => options).map(([, { body }]) => JSON.parse(body));
const button = (name) => screen.getByRole('button', { name });
const check = (name) => screen.getByRole('checkbox', { name });

beforeEach(async () => {
    mockFetch.mockReset().mockImplementation(applyAll);
    await i18n.changeLanguage('en');
});

describe('lista con selección', () => {
    it('sólo las ofertas con id de vacante llevan casilla y botón', () => {
        show();
        expect(screen.getAllByRole('checkbox', { name: /^Select: / })).toHaveLength(2);
        expect(screen.getByText('Job 3')).toBeTruthy();
        expect(screen.queryByRole('checkbox', { name: 'Select: Job 3' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Dismiss: Job 3' })).toBeNull();
    });

    it('marca lo mostrado, descarta el lote y lo deshace', async () => {
        show();
        expect(button('Dismiss selected').disabled).toBe(true);
        fireEvent.click(check(/Select the 2 shown/));
        expect(screen.getByText('2 selected')).toBeTruthy();
        fireEvent.click(button('Dismiss selected'));
        expect(await screen.findByText('2 offers dismissed.')).toBeTruthy();
        expect(screen.queryByText('Job 1')).toBeNull();
        expect(screen.getByText('Job 3')).toBeTruthy();
        expect(document.activeElement.className).toContain('dismissal-notice');

        fireEvent.click(button('Undo'));
        expect(await screen.findByText('2 offers restored.')).toBeTruthy();
        expect(screen.getByText('Job 1')).toBeTruthy();
        const ids = [uuid(1), uuid(2)];
        expect(posts()).toEqual([
            { vacancy_ids: ids, action: 'dismiss' }, { vacancy_ids: ids, action: 'restore' },
        ]);
    });

    it('al cambiar de vista no queda nada marcado', () => {
        const { rerender } = show();
        fireEvent.click(check('Select: Job 1'));
        rerender(<List view="b" />);
        expect(check('Select: Job 1').checked).toBe(false);
        expect(button('Dismiss selected').disabled).toBe(true);
    });

    it('no descarta una oferta marcada que ya no está en pantalla', async () => {
        const { rerender } = show();
        fireEvent.click(check(/Select the 2 shown/));
        rerender(<List jobs={[job(2)]} />);
        fireEvent.click(button('Dismiss selected'));
        await screen.findByText('1 offer dismissed.');
        expect(posts()[0].vacancy_ids).toEqual([uuid(2)]);
    });

    it('dice cuáles no se pudieron descartar y las deja en la lista', async () => {
        mockFetch.mockResolvedValue(reply({ applied: [uuid(1)], skipped: [uuid(2)] }));
        show();
        fireEvent.click(check(/Select the 2 shown/));
        fireEvent.click(button('Dismiss selected'));
        expect(await screen.findByText(/1 offer dismissed\. 1 offer could not be dismissed/)).toBeTruthy();
        expect(screen.getByText('Job 2')).toBeTruthy();
        mockFetch.mockImplementation(applyAll);
        fireEvent.click(button('Undo'));
        await screen.findByText('1 offer restored.');
        expect(posts().at(-1).vacancy_ids).toEqual([uuid(1)]);
    });

    it.each([[429, /Too many requests/], [503, /not available right now/], [500, /could not be updated/]])(
        'con un %i avisa y no quita nada', async (status, text) => {
            mockFetch.mockRejectedValue(Object.assign(new Error('x'), { status }));
            show();
            fireEvent.click(button('Dismiss: Job 1'));
            expect(await screen.findByText(text)).toBeTruthy();
            expect(screen.getByText('Job 1')).toBeTruthy();
            expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
        });

    it('una segunda pulsación con la petición en vuelo no se envía', async () => {
        let finish;
        mockFetch.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
        show();
        fireEvent.click(button('Dismiss: Job 1'));
        expect(button('Dismiss: Job 2').disabled).toBe(true);
        await act(async () => finish(reply({ applied: [uuid(1)], skipped: [] })));
        expect(posts()).toHaveLength(1);
    });

    it('parte en tandas de 500 lo que pasa del tope del servidor', async () => {
        show({ jobs: Array.from({ length: 501 }, (_, n) => job(n)) });
        // Por texto: buscar por rol entre 501 filas tarda segundos en jsdom.
        fireEvent.click(screen.getByText(/Select the 501 shown/));
        fireEvent.click(screen.getByText('Dismiss selected'));
        await screen.findByText('501 offers dismissed.');
        expect(posts().map(({ vacancy_ids }) => vacancy_ids.length)).toEqual([500, 1]);
    });
});

describe('papelera', () => {
    const item = { vacancy_id: uuid(9), title: '', company: '', source: null, dismissed_at: '2026-01-01T10:00:00Z' };

    it('lista lo descartado, tolera datos vacíos y lo recupera', async () => {
        let items = [item];
        mockFetch.mockImplementation(async (url, options) => {
            if (!options) return reply({ undo_hours: 24, items });
            items = [];
            return applyAll(url, options);
        });
        show({ trash: true });
        const panel = await screen.findByRole('region', { name: 'Recently dismissed' });
        expect(await within(panel).findByText(/last 24 hours/)).toBeTruthy();
        fireEvent.click(await screen.findByRole('button', { name: 'Restore: Untitled offer' }));
        expect(await screen.findByText('1 offer restored.')).toBeTruthy();
        expect(await screen.findByText('Nothing dismissed recently.')).toBeTruthy();
        expect(posts()).toEqual([{ vacancy_ids: [uuid(9)], action: 'restore' }]);
    });

    it('si falla la carga lo dice y se puede reintentar', async () => {
        mockFetch.mockRejectedValueOnce(new Error('x')).mockResolvedValue(reply({ undo_hours: 24, items: [] }));
        show({ trash: true });
        await screen.findByRole('alert');
        fireEvent.click(button('Retry'));
        expect(await screen.findByText('Nothing dismissed recently.')).toBeTruthy();
        await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    });
});

describe('búsquedas guardadas', () => {
    it('descartar un resultado lo quita y descuenta del total', async () => {
        const saved = {
            searches: [{ id: 7, name: 'Mine', filters: {} }], loading: false, showForm: false, formData: {},
            expandedId: 7, searchResults: JOBS, searchLoading: false, resultsTotal: 40,
        };
        const jobApp = { handleOpenOffer: vi.fn(), openedIds: new Set() };
        render(<SavedSearchesPanel saved={saved} jobApp={jobApp} />, { wrapper: DismissalsProvider });
        expect(screen.getByText(/^40 /)).toBeTruthy();
        fireEvent.click(button('Dismiss: Job 1'));
        expect(await screen.findByText(/^39 /)).toBeTruthy();
        expect(screen.queryByText('Job 1')).toBeNull();
    });
});
