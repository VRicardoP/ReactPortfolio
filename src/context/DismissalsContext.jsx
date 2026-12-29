import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import { vacancyIdOf } from '../utils/vacancyId';

const DISMISSALS_URL = '/api/v1/dismissals';
const MAX_DISMISSAL_BATCH = 500;

const DismissalsContext = createContext(null);

// Descartes compartidos por todas las ventanas: lo que se descarta en una
// desaparece de las demás sin volver a pedir sus listas, y al deshacer reaparece.
export const DismissalsProvider = ({ children }) => {
    const { authenticatedFetch } = useAuth();
    const [dismissedIds, setDismissedIds] = useState(() => new Set());
    // Último lote recuperado; cada lote es un array nuevo, así que sirve de evento.
    const [lastRestored, setLastRestored] = useState([]);

    const applyBatch = useCallback(async (ids, action) => {
        const response = await authenticatedFetch(DISMISSALS_URL, {
            method: 'POST',
            body: JSON.stringify({ vacancy_ids: ids, action }),
        });
        const { applied, skipped } = await response.json();
        setDismissedIds((previous) => {
            const next = new Set(previous);
            applied.forEach(id => (action === 'dismiss' ? next.add(id) : next.delete(id)));
            return next;
        });
        if (action === 'restore' && applied.length > 0) setLastRestored(applied);
        return { applied, skipped };
    }, [authenticatedFetch]);

    // El servidor admite 500 por petición; una lista con muchos «cargar más» puede pasar.
    const apply = useCallback(async (ids, action) => {
        const result = { applied: [], skipped: [] };
        for (let start = 0; start < ids.length; start += MAX_DISMISSAL_BATCH) {
            const { applied, skipped } = await applyBatch(ids.slice(start, start + MAX_DISMISSAL_BATCH), action);
            result.applied.push(...applied);
            result.skipped.push(...skipped);
        }
        return result;
    }, [applyBatch]);

    const fetchTrash = useCallback(async () => {
        const response = await authenticatedFetch(DISMISSALS_URL);
        return response.json();
    }, [authenticatedFetch]);

    const value = useMemo(
        () => ({ dismissedIds, lastRestored, apply, fetchTrash }),
        [dismissedIds, lastRestored, apply, fetchTrash],
    );

    return <DismissalsContext.Provider value={value}>{children}</DismissalsContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useDismissals = () => {
    const context = useContext(DismissalsContext);
    if (!context) throw new Error('useDismissals must be used within DismissalsProvider');
    return context;
};

// Las ofertas de una lista sin las que se han descartado en esta sesión.
// eslint-disable-next-line react-refresh/only-export-components
export const useVisibleJobs = (jobs) => {
    const { dismissedIds } = useDismissals();
    return useMemo(
        () => (dismissedIds.size === 0 ? jobs : jobs.filter(job => !dismissedIds.has(vacancyIdOf(job)))),
        [jobs, dismissedIds],
    );
};
