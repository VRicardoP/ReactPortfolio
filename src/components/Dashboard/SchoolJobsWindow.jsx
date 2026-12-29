// Ventana del panel que lista las ofertas de empleo detectadas en los
// colegios suizos vigilados: su urgencia, su relevancia para informática,
// y botones para verla, abrir el portal, escribir por correo o descartarla.

import { memo, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import FloatingWindow from '../Windows/FloatingWindow';
import { WINDOW_SIZES } from '../../config/windowSizes';
import { hrefSeguro } from '../../utils/safeUrl';
import '../../styles/dashboard-schools.css';
import '../../styles/dashboard-forms.css';

const PUSH_THRESHOLD = 70;
const DIGEST_THRESHOLD = 40;

// role_score viene como string Decimal del backend (-1.00 .. 1.00).
const ROLE_MATCH = 1.0;
const ROLE_PARTIAL = 0.5;
const ROLE_IRRELEVANT = 0.0;
const ROLE_EXCLUDED = -1.0;

// Da el color del distintivo de urgencia según la puntuación.
const urgencyClass = (score) => {
    if (score >= PUSH_THRESHOLD) return 'school-badge--push';
    if (score >= DIGEST_THRESHOLD) return 'school-badge--digest';
    return 'school-badge--silent';
};

// Da el texto del distintivo de urgencia según la puntuación.
const urgencyLabel = (t, score) => {
    if (score >= PUSH_THRESHOLD) return t('dashboard.schoolJobs.urgency.push');
    if (score >= DIGEST_THRESHOLD) return t('dashboard.schoolJobs.urgency.digest');
    return t('dashboard.schoolJobs.urgency.silent');
};

// Convierte la puntuación de relevancia (puede venir como texto) a número.
const roleScoreNum = (v) => (v == null ? 0 : Number(v));
// Da el color del distintivo de relevancia para informática.
const roleClass = (score) => {
    if (score >= ROLE_MATCH) return 'school-badge--match';
    if (score >= ROLE_PARTIAL) return 'school-badge--partial';
    if (score <= ROLE_EXCLUDED) return 'school-badge--excluded';
    return 'school-badge--irrelevant';
};
// Da el texto del distintivo de relevancia para informática.
const roleLabel = (t, score) => {
    if (score >= ROLE_MATCH) return t('dashboard.schoolJobs.relevance.match');
    if (score >= ROLE_PARTIAL) return t('dashboard.schoolJobs.relevance.partial');
    if (score <= ROLE_EXCLUDED) return t('dashboard.schoolJobs.relevance.excluded');
    return t('dashboard.schoolJobs.relevance.irrelevant');
};

// Construye un enlace "mailto:" con el asunto ya rellenado, o nada si no
// hay correo de contacto.
const buildEmailLink = (email, subject) => email
    ? `mailto:${email}?subject=${encodeURIComponent(subject)}`
    : null;

// Da la URL de la página de ofertas de un colegio (o de su portal general).
// DT-219: las URL de colegios también las trae el núcleo de fuera; solo http(s).
const getJobsPage = (school) =>
    hrefSeguro(school?.jobs_page_url) || hrefSeguro(school?.portal_url) || null;

// Sin mayúsculas ni acentos: «zurich» encuentra «Zürich».
const foldText = (text) => (text || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const SchoolJobsWindow = memo(({ initialPosition, schoolData, defaultExpanded }) => {
    const { t } = useTranslation();
    const {
        schools,
        jobs,
        loading,
        error,
        dismissError,
        refreshing,
        triggerScrape,
        refresh,
        dismissJob,
        dismissingJobIds,
    } = schoolData;

    // Indexa los colegios por su id, para buscarlos rápido al dibujar cada oferta.
    const schoolsById = useMemo(() => {
        const map = {};
        for (const s of schools) map[s.id] = s;
        return map;
    }, [schools]);

    const [search, setSearch] = useState('');
    const query = foldText(search.trim());
    const visibleJobs = query
        ? jobs.filter(job => [job.title, schoolsById[job.school_id]?.name || job.school_id]
            .some(text => foldText(text).includes(query)))
        : jobs;

    return (
        <FloatingWindow
            id="school-jobs-window"
            title={t('dashboard.schoolJobs.title')}
            initialPosition={initialPosition}
            initialSize={WINDOW_SIZES.schoolJobs}
            defaultExpanded={defaultExpanded}
        >
            <div className="school-jobs">
                <div className="school-jobs-toolbar">
                    <button
                        className="dash-btn"
                        onClick={triggerScrape}
                        disabled={refreshing || loading}
                    >
                        {refreshing ? t('dashboard.schoolJobs.scraping') : t('dashboard.schoolJobs.scrapeNow')}
                    </button>
                    <button
                        className="dash-btn"
                        onClick={refresh}
                        disabled={loading}
                    >
                        {t('dashboard.schoolJobs.reload')}
                    </button>
                    <input
                        type="search"
                        className="dash-input"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder={t('dashboard.schoolJobs.search')}
                        aria-label={t('dashboard.schoolJobs.search')}
                    />
                    <span role="status" className="school-jobs-count">
                        {query
                            ? t('dashboard.aiMatch.searchMatches', { count: visibleJobs.length })
                            : t('dashboard.schoolJobs.count', { count: jobs.length })}
                    </span>
                </div>

                <div className="school-jobs-scroll">
                    {error && (
                        <div className="school-error">
                            {t('dashboard.schoolJobs.error', { message: error })}
                        </div>
                    )}

                    {dismissError && (
                        <div className="school-error">
                            {t('dashboard.schoolJobs.error', { message: dismissError })}
                        </div>
                    )}

                    {!error && loading && (
                        <div className="school-msg">
                            {t('dashboard.schoolJobs.loading')}
                        </div>
                    )}

                    {!error && !loading && jobs.length === 0 && (
                        <div className="school-msg">
                            {t('dashboard.schoolJobs.noJobs')}
                        </div>
                    )}

                    {!error && !loading && jobs.length > 0 && visibleJobs.length === 0 && (
                        <div className="school-msg">
                            {t('dashboard.jobBoard.noMatch')}
                        </div>
                    )}

                    {!error && !loading && visibleJobs.length > 0 && (
                        <table className="visitors-table school-table">
                            <thead>
                                <tr>
                                    <th>{t('dashboard.schoolJobs.cols.relevance')}</th>
                                    <th>{t('dashboard.schoolJobs.cols.urgency')}</th>
                                    <th>{t('dashboard.schoolJobs.cols.school')}</th>
                                    <th>{t('dashboard.schoolJobs.cols.title')}</th>
                                    <th>{t('dashboard.schoolJobs.cols.detected')}</th>
                                    <th>{t('dashboard.schoolJobs.cols.actions')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {visibleJobs.map((job) => {
                                    const school = schoolsById[job.school_id];
                                    const rscore = roleScoreNum(job.role_score);
                                    const enlaceOferta = hrefSeguro(job.url);
                                    const jobsPage = enlaceOferta ? null : getJobsPage(school);
                                    const emailLink = buildEmailLink(school?.contact_email, t('dashboard.schoolJobs.emailSubject'));
                                    return (
                                        <tr
                                            key={job.id}
                                            className={rscore < ROLE_PARTIAL ? 'school-job-row--dimmed' : undefined}
                                        >
                                            <td>
                                                <span
                                                    className={`school-badge school-badge--relevance ${roleClass(rscore)}`}
                                                >
                                                    {roleLabel(t, rscore)}
                                                </span>
                                            </td>
                                            <td>
                                                <span
                                                    className={`school-badge school-badge--urgency ${urgencyClass(job.urgency_score)}`}
                                                >
                                                    {job.urgency_score}
                                                </span>
                                                <div className="school-cell-sub">
                                                    {urgencyLabel(t, job.urgency_score)}
                                                </div>
                                            </td>
                                            <td>
                                                {school?.name || job.school_id}
                                                <div className="school-cell-sub">
                                                    {school?.policy}
                                                </div>
                                            </td>
                                            <td>
                                                {job.title}
                                                {job.description_snippet && (
                                                    <div className="school-job-description">{job.description_snippet}</div>
                                                )}
                                            </td>
                                            <td>{new Date(job.date_detected).toLocaleString()}</td>
                                            <td>
                                                {enlaceOferta && (
                                                    <a href={enlaceOferta} target="_blank" rel="noopener noreferrer" className="school-action-link">
                                                        {t('dashboard.schoolJobs.viewOffer')}
                                                    </a>
                                                )}
                                                {jobsPage && (
                                                    <a href={jobsPage} target="_blank" rel="noopener noreferrer" className="school-action-link">
                                                        {t('dashboard.schoolJobs.openPortal')}
                                                    </a>
                                                )}
                                                {emailLink && (
                                                    <a href={emailLink}>
                                                        {t('dashboard.schoolJobs.emailContact')}
                                                    </a>
                                                )}
                                                <button
                                                    type="button"
                                                    className="school-discard-btn"
                                                    onClick={() => dismissJob(job.id)}
                                                    disabled={dismissingJobIds.has(job.id)}
                                                >
                                                    {/* DT-142: la clave anterior no existe; i18next mostraba el literal. */}
                                                    {/* {t('dashboard.jobBoard.discard')} */}
                                                    {t('dashboard.schoolJobs.discard')}
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>
        </FloatingWindow>
    );
});

SchoolJobsWindow.displayName = 'SchoolJobsWindow';

export default SchoolJobsWindow;
