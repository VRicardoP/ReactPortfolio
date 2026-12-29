import { memo, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

const errorText = (t, status) => {
    if (status === 429) return t('dashboard.dismissals.errorRateLimit');
    if (status === 503) return t('dashboard.dismissals.errorUnavailable');
    return t('dashboard.dismissals.error');
};

const resultText = (t, { action, applied, skipped }) => {
    const dismissing = action === 'dismiss';
    const parts = [];
    if (applied.length > 0) {
        parts.push(dismissing
            ? t('dashboard.dismissals.dismissed', { count: applied.length })
            : t('dashboard.dismissals.restored', { count: applied.length }));
    }
    if (skipped.length > 0) {
        parts.push(dismissing
            ? t('dashboard.dismissals.notDismissed', { count: skipped.length })
            : t('dashboard.dismissals.notRestored', { count: skipped.length }));
    }
    return parts.join(' ');
};

// Resultado del último descarte o recuperación, con «deshacer» y cierre.
const DismissalNotice = memo(({ dismissal }) => {
    const { t } = useTranslation();
    const { notice, pending, run, clearNotice } = dismissal;
    const noticeRef = useRef(null);

    // El botón que se pulsó suele irse con su tarjeta: sin esto, quien usa el
    // teclado vuelve al principio de la página. Si el foco sigue vivo, no se toca.
    // Antes de pintar, para que un tabulador pulsado al ver el aviso parta ya de él.
    useLayoutEffect(() => {
        const focused = document.activeElement;
        if (notice && (!focused || focused === document.body || focused.disabled)) {
            noticeRef.current?.focus({ preventScroll: true });
        }
    }, [notice]);

    const failed = notice?.errorStatus !== undefined;

    return (
        // La región existe siempre: un lector de pantalla no anuncia la que aparece ya con texto.
        <div role="status" className="dismissal-notice-region">
            {notice && (
                <div
                    ref={noticeRef}
                    tabIndex={-1}
                    className={`dismissal-notice${failed ? ' dismissal-notice--error' : ''}`}
                >
                    <span className="dismissal-notice-text">
                        {failed ? errorText(t, notice.errorStatus) : resultText(t, notice)}
                    </span>
                    {notice.action === 'dismiss' && notice.applied?.length > 0 && (
                        <button
                            type="button"
                            className="dismissal-btn"
                            disabled={pending}
                            onClick={() => run(notice.applied, 'restore')}
                        >
                            {t('dashboard.dismissals.undo')}
                        </button>
                    )}
                    <button type="button" className="dismissal-btn" onClick={clearNotice}>
                        {t('dashboard.dismissals.close')}
                    </button>
                </div>
            )}
        </div>
    );
});

DismissalNotice.displayName = 'DismissalNotice';

export default DismissalNotice;
