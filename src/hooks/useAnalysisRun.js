import { useCallback, useEffect, useRef, useState } from 'react';

const RESULT_URL = '/api/v1/ai-match/analyze/result';

const resultUrl = (query) => (query ? `${RESULT_URL}?${new URLSearchParams({ q: query })}` : RESULT_URL);

// Gestiona la lectura del feed que calcula el núcleo (entero, o lo que case con
// `query`) y su relectura a petición.
const useAnalysisRun = (authenticatedFetch, refetchResult, query = '') => {
    const [results, setResults] = useState([]);
    const [metadata, setMetadata] = useState(null);
    const [dataSource, setDataSource] = useState(null);
    const [feedKey, setFeedKey] = useState(0);
    const [loading, setLoading] = useState(false);
    const [searching, setSearching] = useState(false);
    const [error, setError] = useState(null);
    const mountedRef = useRef(true);
    // Avanza al cambiar la búsqueda (lo que siga en vuelo es de otra) y al instalar
    // una relectura: la carga inicial que llegue después es más vieja. No avanza al
    // lanzar la relectura, para que una fallida no descarte además la carga inicial.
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

    const loadResult = useCallback(async () => {
        const generation = (feedGenerationRef.current += 1);
        const isCurrent = () => mountedRef.current && generation === feedGenerationRef.current;
        setError(null);
        setSearching(query !== '');
        try {
            const payload = await refetchResult(resultUrl(query));
            if (!isCurrent()) return;
            const found = payload?.available && payload.data;
            installResult(found || {}, found ? payload.source : null);
            setFeedKey(key => key + 1);
        } catch (err) {
            if (!isCurrent()) return;
            // Lo que hay en pantalla es de otra búsqueda: no puede pasar por esta.
            setResults([]);
            setMetadata(null);
            setError(err.message || 'Analysis unavailable');
        } finally {
            if (isCurrent()) setSearching(false);
        }
    }, [installResult, query, refetchResult]);

    const runAnalysis = useCallback(async () => {
        if (query) {
            await loadResult();
            return;
        }
        const generation = feedGenerationRef.current;
        const isCurrent = () => mountedRef.current && generation === feedGenerationRef.current;
        setLoading(true);
        setError(null);
        try {
            const response = await authenticatedFetch(
                `/api/v1/ai-match/analyze/start`,
                { method: 'POST' }
            );
            const payload = await response.json();
            // El núcleo devuelve el feed ya calculado: no hay análisis que seguir.
            if (payload.data && isCurrent()) {
                feedGenerationRef.current += 1;
                setError(null);
                installResult(payload.data, payload.source);
                setFeedKey(key => key + 1);
            }
        } catch (err) {
            if (isCurrent()) setError(err.message || 'Analysis failed');
        } finally {
            if (mountedRef.current) setLoading(false);
        }
    }, [authenticatedFetch, installResult, loadResult, query]);

    // Relee en silencio hasta dar con ciertas ofertas, sin mover la página ni borrar
    // nada si falla. Sólo se instala si ya las trae, o con `force`.
    const reloadFor = useCallback(async (ids, { force = false } = {}) => {
        const generation = feedGenerationRef.current;
        try {
            const payload = await (await authenticatedFetch(resultUrl(query))).json();
            const rows = payload.data?.results;
            if (!rows || !mountedRef.current || generation !== feedGenerationRef.current) return false;
            const back = ids.every(id => rows.some(job => job.id === id));
            if (back || force) installResult(payload.data, payload.source);
            return back;
        } catch {
            return false;
        }
    }, [authenticatedFetch, installResult, query]);

    useEffect(() => {
        void loadResult();
    }, [loadResult]);

    return { results, metadata, dataSource, feedKey, loading, searching, error, runAnalysis, reloadFor };
};

export default useAnalysisRun;
