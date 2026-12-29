import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { vacancyIdOf } from '../../../utils/vacancyId';
import DismissalNotice from './DismissalNotice';
import '../../../styles/dismissals.css';

const jobTitle = (job) => job.title_en || job.title;

/**
 * Lista de ofertas con selección múltiple y descarte en lote. La casilla y el
 * botón de descartar sólo salen en las ofertas que traen id de vacante.
 *
 * @param {Array} jobs - ofertas en pantalla, ya sin las descartadas
 * @param {number|null} total - cuántas hay en todo el resultado, si se sabe
 * @param {string} view - búsqueda, filtro y página: al cambiar, la selección se vacía
 * @param {object} dismissal - lo que devuelve `useDismissAction`
 * @param {Function} renderJob - (job, index, dismissButton) => tarjeta
 * @param {ReactNode} children - lo que va al final de la lista (vacío, «cargar más»)
 */
const DismissableJobList = ({ jobs, total = null, view, dismissal, renderJob, className, style, children }) => {
    const { t } = useTranslation();
    const { run, pending } = dismissal;
    const [selection, setSelection] = useState({ view, ids: new Set() });

    const shownIds = useMemo(() => [...new Set(jobs.map(vacancyIdOf).filter(Boolean))], [jobs]);
    // Sólo cuenta lo que se ve en esta vista: nunca se descarta algo fuera de pantalla.
    const selectedIds = selection.view === view ? shownIds.filter(id => selection.ids.has(id)) : [];
    const selected = new Set(selectedIds);
    const allSelected = shownIds.length > 0 && selectedIds.length === shownIds.length;

    const select = (ids) => setSelection({ view, ids: new Set(ids) });
    const toggle = (id) => select(selected.has(id) ? selectedIds.filter(other => other !== id) : [...selectedIds, id]);

    const renderRow = (job, index) => {
        const id = vacancyIdOf(job);
        const key = `${job.source}-${job.id}`;
        if (!id) return <div key={key}>{renderJob(job, index, null)}</div>;
        const title = jobTitle(job);
        return (
            <div key={key} className="dismissable-row">
                <label className="dismissable-check">
                    <input
                        type="checkbox"
                        checked={selected.has(id)}
                        onChange={() => toggle(id)}
                        aria-label={t('dashboard.dismissals.selectOffer', { title })}
                    />
                </label>
                <div className="dismissable-card">
                    {renderJob(job, index, (
                        <button
                            type="button"
                            className="dismissal-btn"
                            disabled={pending}
                            onClick={() => run([id])}
                            aria-label={t('dashboard.dismissals.dismissOffer', { title })}
                        >
                            {t('dashboard.dismissals.dismiss')}
                        </button>
                    ))}
                </div>
            </div>
        );
    };

    return (
        <>
            <DismissalNotice dismissal={dismissal} />
            {shownIds.length > 0 && (
                <div role="group" aria-label={t('dashboard.dismissals.selection')} className="dismissal-toolbar">
                    <label className="dismissal-select-all">
                        <input
                            type="checkbox"
                            checked={allSelected}
                            ref={(input) => {
                                if (input) input.indeterminate = selectedIds.length > 0 && !allSelected;
                            }}
                            onChange={() => select(allSelected ? [] : shownIds)}
                        />
                        <span>
                            {t('dashboard.dismissals.selectShown', { count: shownIds.length })}
                            {total > shownIds.length && (
                                <> {t('dashboard.dismissals.shownOfTotal', { shown: shownIds.length, total })}</>
                            )}
                        </span>
                    </label>
                    <span aria-live="polite" className="dismissal-count">
                        {selectedIds.length > 0 && t('dashboard.dismissals.selected', { count: selectedIds.length })}
                    </span>
                    <button
                        type="button"
                        className="dismissal-btn dismissal-btn--bulk"
                        disabled={selectedIds.length === 0 || pending}
                        onClick={() => run(selectedIds)}
                    >
                        {t('dashboard.dismissals.dismissSelected')}
                    </button>
                </div>
            )}
            <div className={className} style={style}>
                {jobs.map(renderRow)}
                {children}
            </div>
        </>
    );
};

export default DismissableJobList;
