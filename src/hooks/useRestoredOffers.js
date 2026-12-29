import { useEffect, useState } from 'react';
import { useDismissals } from '../context/DismissalsContext';

// La copia del feed se rehace en segundo plano tras recuperar una oferta y tarda
// decenas de segundos: se relee estas veces y después se deja de insistir.
const COPY_RETRY_MS = [5000, 15000, 30000, 30000];
// Con texto de búsqueda se lee del núcleo, donde lo recuperado ya está.
const SEARCH_RETRY_MS = [0];

export const RESTORE_WAITING = 'waiting';
export const RESTORE_LATE = 'late';

const NONE = [];

/**
 * Trae de vuelta a AI Match lo recuperado que no esté ya en la lista cargada (lo
 * descartado en esta misma sesión sigue en ella y reaparece solo).
 *
 * @param {Array} results - feed cargado, con lo descartado incluido
 * @param {string} query - búsqueda vigente
 * @param {Function} reloadFor - relee el feed; true si ya trae esas ofertas
 * @returns {string|null} RESTORE_WAITING, RESTORE_LATE o null
 */
const useRestoredOffers = (results, query, reloadFor) => {
    const { lastRestored } = useDismissals();
    const [handled, setHandled] = useState(lastRestored);
    const [awaiting, setAwaiting] = useState(NONE);
    const [late, setLate] = useState(false);

    // Ajuste durante el render (y no en un efecto): sólo cuando llega otro lote.
    if (handled !== lastRestored) {
        setHandled(lastRestored);
        setLate(false);
        const missing = lastRestored.filter(id => !results.some(job => job.id === id));
        if (missing.length > 0) setAwaiting([...new Set([...awaiting, ...missing])]);
    }

    useEffect(() => {
        if (awaiting.length === 0) return undefined;
        const delays = query ? SEARCH_RETRY_MS : COPY_RETRY_MS;
        let timer;
        let cancelled = false;
        const attempt = (index) => {
            timer = setTimeout(async () => {
                const isLast = index === delays.length - 1;
                const back = await reloadFor(awaiting, { force: isLast });
                if (cancelled) return;
                if (!back && !isLast) {
                    attempt(index + 1);
                } else if (!query) {
                    // Con búsqueda se sigue esperando: al borrarla toca releer la copia.
                    setAwaiting(NONE);
                    setLate(!back);
                }
            }, delays[index]);
        };
        attempt(0);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [awaiting, query, reloadFor]);

    if (late) return RESTORE_LATE;
    return awaiting.length > 0 && !query ? RESTORE_WAITING : null;
};

export default useRestoredOffers;
