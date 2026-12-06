import { X } from 'lucide-react';
import { useStore } from '../store';

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[max(12px,env(safe-area-inset-top))] z-[60] flex flex-col items-center gap-2 px-4 md:top-auto md:bottom-6" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`rise pointer-events-auto flex max-w-[520px] items-start gap-2 rounded-xl border px-4 py-2.5 text-[13px] shadow-xl backdrop-blur ${t.tone === 'error' ? 'border-coral/40 bg-[#2a1712]/95 text-coral' : 'border-line bg-raise/95 text-ink'}`}>
          <span className="flex-1 leading-relaxed">{t.text}</span>
          {t.action && (
            <button
              type="button"
              onClick={() => {
                t.action!.run();
                dismiss(t.id);
              }}
              className="shrink-0 font-bold text-lime hover:underline"
            >
              {t.action.label}
            </button>
          )}
          <button type="button" aria-label="닫기" onClick={() => dismiss(t.id)} className="text-faint hover:text-ink">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
