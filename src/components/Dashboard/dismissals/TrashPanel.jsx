import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDismissals } from '../../../context/DismissalsContext';

// Papelera: lo descartado que aún se puede recuperar. Se relee al abrirla y tras
// cada descarte o recuperación hechos en cualquier ventana.
const TrashPanel = ({ id, dismissal }) => {
    const { t } = useTranslation();
    const { fetchTrash, dismissedIds, lastRestored } = useDismissals();
    const { run, pending } = dismissal;
    const [trash, setTrash] = useState(null);
    const [failed, setFailed] = useState(false);
    const generationRef = useRef(0);

    const load = useCallback(async () => {
        const generation = (generationRef.current += 1);
        const isCurrent = () => generation === generationRef.current;
        setFailed(false);
        try {
            const data = await fetchTrash();
            if (isCurrent()) setTrash(data);
        } catch {
            if (isCurrent()) setFailed(true);
        }
    }, [fetchTrash]);

    useEffect(() => {
        void load();
        return () => { generationRef.current += 1; };
    }, [load, dismissedIds, lastRestored]);

    return (
        <section id={id} aria-label={t('dashboard.dismissals.trash')} className="dismissal-trash">
            {trash && (
                <p className="dismissal-trash-desc">
                    {t('dashboard.dismissals.trashDesc', { count: trash.undo_hours })}
                </p>
            )}
            {failed && (
                <p role="alert" className="dismissal-trash-desc">
                    {t('dashboard.dismissals.trashError')}{' '}
                    <button type="button" className="dismissal-btn" onClick={load}>
                        {t('dashboard.dismissals.retry')}
                    </button>
                </p>
            )}
            {!trash && !failed && <p role="status">{t('dashboard.dismissals.trashLoading')}</p>}
            {trash?.items.length === 0 && <p>{t('dashboard.dismissals.trashEmpty')}</p>}
            {trash?.items.length > 0 && (
                <ul className="dismissal-trash-list">
                    {trash.items.map((item) => {
                        const title = item.title || t('dashboard.dismissals.untitled');
                        return (
                            <li key={item.vacancy_id} className="dismissal-trash-item">
                                <div className="dismissal-trash-text">
                                    <div className="dismissal-trash-title">{title}</div>
                                    <div className="dismissal-trash-meta">
                                        {[item.company, item.source, new Date(item.dismissed_at).toLocaleString()]
                                            .filter(Boolean).join(' · ')}
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    className="dismissal-btn"
                                    disabled={pending}
                                    onClick={() => run([item.vacancy_id], 'restore')}
                                    aria-label={t('dashboard.dismissals.restoreOffer', { title })}
                                >
                                    {t('dashboard.dismissals.restore')}
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
};

export default TrashPanel;
