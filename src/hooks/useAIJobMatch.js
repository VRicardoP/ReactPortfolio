import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '../context/AuthContext';
import useAnalysisRun from './useAnalysisRun';
import useRestoredOffers from './useRestoredOffers';
import useAuthenticatedQuery from './useAuthenticatedQuery';
import useMatchResultsView, { ALL_MATCH_SOURCES } from './useMatchResultsView';

export const TAB_RESULTS = 'results';
export const TAB_SKILLS_GAP = 'skills-gap';
export { ALL_MATCH_SOURCES };

// Una petición por pausa al teclear: el servidor admite 60 por minuto.
const SEARCH_DEBOUNCE_MS = 400;

// Compone el ciclo del análisis, la vista de resultados y las acciones de
// traducción/pestañas que consume AIJobMatchWindow.
const useAIJobMatch = () => {
    const { authenticatedFetch } = useAuth();
    const { refetch: refetchResult } = useAuthenticatedQuery(
        `/api/v1/ai-match/analyze/result`,
        { enabled: false, throwOnError: true },
    );
    const [searchText, setSearchText] = useState('');
    const [query, setQuery] = useState('');
    useEffect(() => {
        const timer = setTimeout(() => setQuery(searchText.trim()), SEARCH_DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [searchText]);

    const { feedKey, reloadFor, ...analysis } = useAnalysisRun(authenticatedFetch, refetchResult, query);
    const view = useMatchResultsView(analysis.results, feedKey);
    const restoredStatus = useRestoredOffers(analysis.results, query, reloadFor);

    const [translatedTitles, setTranslatedTitles] = useState({});
    const [translating, setTranslating] = useState(false);
    const [activeTab, setActiveTab] = useState(TAB_RESULTS);

    const llmUnavailable = view.results.length > 0
        && view.results.some(job => job.llm_unavailable);

    useEffect(() => {
        if (llmUnavailable && activeTab === TAB_SKILLS_GAP) {
            setActiveTab(TAB_RESULTS);
        }
    }, [llmUnavailable, activeTab]);

    const translateTitles = useCallback(async () => {
        const titlesToTranslate = view.pagedResults
            .map(job => job.title)
            .filter(title => !translatedTitles[title]);
        if (titlesToTranslate.length === 0) return;

        setTranslating(true);
        try {
            const response = await authenticatedFetch(
                `/api/v1/ai-match/translate-titles`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ titles: titlesToTranslate }),
                }
            );
            const data = await response.json();
            setTranslatedTitles(current => ({ ...current, ...data.translations }));
        } catch (err) {
            console.warn('Translation failed:', err.message);
        } finally {
            setTranslating(false);
        }
    }, [authenticatedFetch, translatedTitles, view.pagedResults]);

    const selectTab = useCallback((tab) => {
        if (tab === TAB_SKILLS_GAP && llmUnavailable) return;
        setActiveTab(tab);
    }, [llmUnavailable]);

    return {
        ...analysis,
        ...view,
        searchText,
        setSearchText,
        query,
        restoredStatus,
        translatedTitles,
        translating,
        translateTitles,
        activeTab,
        selectTab,
        llmUnavailable,
    };
};

export default useAIJobMatch;
