// 공통 UI 조각
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { ddayLabel } from '../lib/dates';

export function Button({ variant = 'quiet', size = 'md', className = '', children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'quiet' | 'ghost' | 'danger'; size?: 'sm' | 'md' }) {
  const styles = {
    primary: 'bg-lime text-on-lime hover:brightness-105 shadow-[0_0_0_1px_rgba(212,243,106,0.3),0_6px_20px_-8px_rgba(212,243,106,0.5)]',
    quiet: 'bg-raise text-ink hover:bg-line',
    ghost: 'text-mute hover:text-ink hover:bg-raise',
    danger: 'bg-raise text-coral hover:bg-line',
  }[variant];
  const sizes = size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-[14px]';
  return (
    <button type="button" className={`inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-semibold transition disabled:pointer-events-none disabled:opacity-40 ${sizes} ${styles} ${className}`} {...rest}>
      {children}
    </button>
  );
}

export function IconButton({ label, className = '', children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-mute transition hover:bg-raise hover:text-ink disabled:opacity-40 ${className}`} {...rest}>
      {children}
    </button>
  );
}

export const inputCls = 'h-10 w-full rounded-lg border border-line bg-bg px-3 text-[14px] text-ink placeholder:text-faint focus:border-lime focus:outline-none';
export const textareaCls = 'w-full rounded-lg border border-line bg-bg px-3 py-2 text-[14px] leading-relaxed text-ink placeholder:text-faint focus:border-lime focus:outline-none';

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-baseline justify-between gap-2 text-[12px] font-semibold text-mute">
        {label}
        {hint && <span className="font-normal text-faint">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

/** D-day 칩: 지남·오늘 코럴, 3일 이내 앰버, 그 밖은 회색 */
export function Dday({ d, className = '' }: { d: number | null; className?: string }) {
  const tone = d === null ? 'text-faint border-line' : d <= 0 ? 'text-coral border-coral/40 bg-coral/10' : d <= 3 ? 'text-amber border-amber/40 bg-amber/10' : d <= 7 ? 'text-ink border-line' : 'text-mute border-line';
  return <span className={`num inline-flex h-6 items-center rounded-md border px-1.5 text-[12px] font-bold ${tone} ${d === 0 ? 'pulse-dday' : ''} ${className}`}>{ddayLabel(d)}</span>;
}

export function Badge({ tone = 'mute', children }: { tone?: 'mute' | 'lime' | 'coral' | 'amber' | 'sky'; children: ReactNode }) {
  const t = {
    mute: 'bg-raise text-mute',
    lime: 'bg-lime/15 text-lime',
    coral: 'bg-coral/15 text-coral',
    amber: 'bg-amber/15 text-amber',
    sky: 'bg-sky/15 text-sky',
  }[tone];
  return <span className={`inline-flex h-5 items-center whitespace-nowrap rounded px-1.5 text-[11px] font-bold ${t}`}>{children}</span>;
}

/** 가운데 창 (좁은 화면에서는 아래에서 올라옴) */
export function Modal({ open, onClose, title, children, footer, width = 460 }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    const first = ref.current?.querySelector<HTMLElement>('[data-autofocus], input, textarea, select, button');
    first?.focus();
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-scrim backdrop-blur-sm sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" className="rise w-full rounded-t-2xl border border-line bg-panel shadow-2xl sm:rounded-2xl" style={{ maxWidth: width }}>
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="text-[16px] font-bold">{title}</h2>
          <IconButton label="닫기" onClick={onClose}>
            <X size={18} />
          </IconButton>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4 scroll-thin">{children}</div>
        {footer && <div className="safe-bottom flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-10 text-center">
      <p className="text-[15px] font-semibold text-ink">{title}</p>
      {children && <div className="mt-2 text-[13px] leading-relaxed text-mute">{children}</div>}
    </div>
  );
}
