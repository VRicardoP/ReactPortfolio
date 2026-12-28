import { useCallback, useEffect, useRef, useState } from 'react';

// Gestiona la lectura del feed que calcula el núcleo y su relectura a petición.
const useAnalysisRun = (authenticatedFetch, refetchResult) => {
    const [results, setResults] = useState([]);
    const [metadata, setMetadata] = useState(null);
    const [dataSource, setDataSource] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const mountedRef = useRef(true);
    // Avanza al instalar una relectura: la carga inicial que llegue después es
    // más vieja y no confirma ni datos ni error. No avanza al lanzarla, para que
    // una relectura fallida no descarte además la carga inicial.
    const feedGenerationRef = useRef(0);

    useEffect(() => {
        mountedRef.current = true;
        return () => { mountedRef.current = false; };
    }, []);

    const installResult = useCallback((data, source = null) => {
        if (!mountedRef.current) return;
        setResults(data.results || []);
        setMetadata(data.metadata || null);
        setDataSource(source);
    }, []);

    const fetchResult = useCallback(async () => {
        const generation = feedGenerationRef.current;
        const payload = await refetchResult();
        if (generation !== feedGenerationRef.current) return false;
        if (!payload?.available || !payload.data || !mountedRef.current) return false;
        installResult(payload.data, payload.source);
        return true;
    }, [installResult, refetchResult]);

    const runAnalysis = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const response = await authenticatedFetch(
                `/api/v1/ai-match/analyze/start`,
                { method: 'POST' }
            );
            const payload = await response.json();
            // El núcleo devuelve el feed ya calculado: no hay análisis que seguir.
            if (payload.data) {
                feedGenerationRef.current += 1;
                setError(null);
                installResult(payload.data, payload.source);
            }
        } catch (err) {
            if (mountedRef.current) setError(err.message || 'Analysis failed');
        } finally {
            if (mountedRef.current) setLoading(false);
        }
    }, [authenticatedFetch, installResult]);

    useEffect(() => {
        let cancelled = false;
        const generation = feedGenerationRef.current;
        fetchResult().catch((err) => {
            if (!cancelled && mountedRef.current && generation === feedGenerationRef.current) {
                setError(err.message || 'Analysis unavailable');
            }
        });
        return () => { cancelled = true; };
        // La carga inicial debe ejecutarse una sola vez por montaje.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return { results, metadata, dataSource, loading, error, runAnalysis };
};

export default useAnalysisRun;
