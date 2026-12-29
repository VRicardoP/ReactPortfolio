import { useCallback, useEffect, useMemo, useState } from 'react';

import { AI_MATCH_PAGE_SIZE } from '../components/Dashboard/dashboardConstants';
import { useVisibleJobs } from '../context/DismissalsContext';

export const ALL_MATCH_SOURCES = 'all';

// Mantiene filtros, paginación y expansión de las tarjetas de resultados.
// `feedKey` cambia con cada resultado nuevo, no al descartar ni al recuperar ofertas.
const useMatchResultsView = (allResults, feedKey) => {
    const results = useVisibleJobs(allResults);
    const [requestedPage, setPage] = useState(0);
    const [expandedId, setExpandedId] = useState(null);
    const [requestedSource, setSourceFilter] = useState(ALL_MATCH_SOURCES);
    const [remoteOnly, setRemoteOnly] = useState(false);

    // Un resultado nuevo siempre empieza en la primera página, igual que en el
    // contrato anterior del hook compuesto.
    useEffect(() => setPage(0), [feedKey]);
    // La tarjeta desplegada se guarda por posición, y otra lista es otra tarjeta.
    useEffect(() => setExpandedId(null), [results]);

    const availableSources = useMemo(() => (
        [...new Set(results.map(job => job.source).filter(Boolean))].sort()
    ), [results]);
    // El portal elegido puede quedarse sin ofertas (otra búsqueda, un descarte) y su
    // pestaña desaparece: sin esto la lista quedaría vacía sin explicación.
    const sourceFilter = availableSources.includes(requestedSource) ? requestedSource : ALL_MATCH_SOURCES;

    const remoteResults = useMemo(() => (
        remoteOnly ? results.filter(job => job.remote === true) : results
    ), [results, remoteOnly]);

    const sourceCounts = useMemo(() => {
        const counts = { [ALL_MATCH_SOURCES]: remoteResults.length };
        for (const source of availableSources) counts[source] = 0;
        for (const job of remoteResults) {
            if (job.source) counts[job.source] = (counts[job.source] || 0) + 1;
        }
        return counts;
    }, [availableSources, remoteResults]);

    const filteredResults = useMemo(() => (
        sourceFilter === ALL_MATCH_SOURCES
            ? remoteResults
            : remoteResults.filter(job => job.source === sourceFilter)
    ), [remoteResults, sourceFilter]);

    const totalPages = Math.max(1, Math.ceil(filteredResults.length / AI_MATCH_PAGE_SIZE));
    const page = Math.min(requestedPage, totalPages - 1);
    const pagedResults = filteredResults.slice(
        page * AI_MATCH_PAGE_SIZE,
        (page + 1) * AI_MATCH_PAGE_SIZE
    );

    const selectSource = useCallback((source) => {
        setSourceFilter(source);
        setPage(0);
        setExpandedId(null);
    }, []);

    const toggleRemoteOnly = useCallback(() => {
        setRemoteOnly(value => !value);
        setPage(0);
        setExpandedId(null);
    }, []);

    const prevPage = useCallback(() => setPage(page - 1), [page]);
    const nextPage = useCallback(() => setPage(page + 1), [page]);
    const toggleExpanded = useCallback((globalIdx) => {
        setExpandedId(value => (value === globalIdx ? null : globalIdx));
    }, []);

    return {
        results,
        page,
        totalPages,
        pagedResults,
        filteredResults,
        availableSources,
        sourceCounts,
        sourceFilter,
        selectSource,
        remoteOnly,
        toggleRemoteOnly,
        prevPage,
        nextPage,
        expandedId,
        toggleExpanded,
    };
};

export default useMatchResultsView;
