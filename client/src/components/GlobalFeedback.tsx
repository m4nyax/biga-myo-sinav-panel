import { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useUiStore } from '../store/uiStore';

export function GlobalFeedback() {
  const toasts = useUiStore((s) => s.toasts);
  const dismissToast = useUiStore((s) => s.dismissToast);
  const confirmState = useUiStore((s) => s.confirmState);
  const resolveConfirm = useUiStore((s) => s.resolveConfirm);

  useEffect(() => {
    if (!confirmState) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') resolveConfirm(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmState, resolveConfirm]);

  return (
    <>
      {/* Glass Confirm Dialog */}
      {confirmState && (
        <div
          className="no-print fixed inset-0 z-[70] bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => resolveConfirm(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-popover w-full max-w-md rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-start gap-3">
              <span
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  confirmState.danger
                    ? 'bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]'
                    : 'bg-[#CCFF00] text-black'
                }`}
              >
                <AlertTriangle className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h3 className="text-[15px] font-bold text-[var(--text-primary)]">{confirmState.title}</h3>
                <p className="text-[12.5px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                  {confirmState.message}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => resolveConfirm(false)}
                className="h-9 px-4 rounded-xl border border-[var(--border-hairline)] text-[12.5px] font-medium hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                {confirmState.cancelLabel || 'Vazgeç'}
              </button>
              <button
                type="button"
                onClick={() => resolveConfirm(true)}
                className={`h-9 px-4 rounded-xl text-[12.5px] font-semibold cursor-pointer ${
                  confirmState.danger
                    ? 'bg-[var(--semantic-danger)] text-white hover:opacity-90'
                    : 'btn-lime'
                }`}
              >
                {confirmState.confirmLabel || 'Onayla'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Bottom-Right Glass Toast Stack */}
      {toasts.length > 0 && (
        <div className="no-print fixed bottom-5 right-5 z-[65] flex flex-col gap-2 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="glass-popover pointer-events-auto rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-[12.5px]"
            >
              <div className="flex items-center gap-2 min-w-0">
                {t.kind === 'success' && (
                  <CheckCircle2 className="w-4 h-4 text-[var(--semantic-success)] shrink-0" />
                )}
                {t.kind === 'error' && (
                  <AlertTriangle className="w-4 h-4 text-[var(--semantic-danger)] shrink-0" />
                )}
                {t.kind === 'info' && (
                  <Info className="w-4 h-4 text-[var(--semantic-info)] shrink-0" />
                )}
                <span className="text-[var(--text-primary)] font-medium leading-snug">{t.message}</span>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="p-1 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
