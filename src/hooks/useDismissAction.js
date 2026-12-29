import { useCallback, useRef, useState } from 'react';
import { useDismissals } from '../context/DismissalsContext';

// Descartar o recuperar desde una ventana, con el aviso del resultado:
// `{ action, applied, skipped }`, o `{ action, errorStatus }` si la petición falla.
const useDismissAction = () => {
    const { apply } = useDismissals();
    const [notice, setNotice] = useState(null);
    const [pending, setPending] = useState(false);
    const pendingRef = useRef(false);

    const run = useCallback(async (ids, action = 'dismiss') => {
        if (pendingRef.current || ids.length === 0) return;
        pendingRef.current = true;
        setPending(true);
        try {
            setNotice({ action, ...await apply(ids, action) });
        } catch (error) {
            setNotice({ action, errorStatus: error.status ?? 0 });
        } finally {
            pendingRef.current = false;
            setPending(false);
        }
    }, [apply]);

    const clearNotice = useCallback(() => setNotice(null), []);

    return { run, pending, notice, clearNotice };
};

export default useDismissAction;
