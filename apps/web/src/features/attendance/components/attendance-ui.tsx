import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { LoadingText, Spinner } from '@/shared/ui/Loader';

const FOCUS = 'focus:border-[color:var(--ac-main,#5B4CF8)] focus:outline-none focus:ring-2 focus:ring-[rgb(var(--ac-main-rgb,91_76_248)/0.15)]';
export const inputCls = `h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-[13px] text-slate-800 ${FOCUS}`;
export const areaCls = `w-full resize-none rounded-lg border border-slate-300 px-3 py-2.5 text-[13px] text-slate-800 ${FOCUS}`;
const btn = 'inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-[13px] font-semibold transition disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed';
export const primaryBtn = `${btn} bg-[color:var(--ac-main,#5B4CF8)] text-white hover:bg-[color:var(--ac-dark,#4338CA)]`;
export const plainBtn = `${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
export const dangerBtn = `${btn} border border-rose-200 bg-white text-rose-700 hover:bg-rose-50`;
export const linkBtn = 'font-semibold text-[color:var(--ac-main,#5B4CF8)] hover:underline cursor-pointer disabled:opacity-50 disabled:no-underline';
export const cardCls = 'overflow-hidden rounded-xl border border-[#E4E8EF] bg-white';
export const thCls = 'whitespace-nowrap px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 first:pl-5 last:pr-5';
export const tdCls = 'px-4 py-3 text-[13px] text-slate-700 first:pl-5 last:pr-5';

export const Field: React.FC<{ label: string; htmlFor: string; hint?: React.ReactNode; className?: string; children: React.ReactNode }> = ({ label, htmlFor, hint, className = '', children }) => (
  <div className={`min-w-0 ${className}`}>
    <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-medium text-slate-700">{label}</label>
    {children}
    {hint && <p className="mt-1.5 text-xs text-slate-500">{hint}</p>}
  </div>
);

export const ErrorNote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p role="alert" className="flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2.5 text-[13px] text-rose-700">
    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
    <span className="min-w-0">{children}</span>
  </p>
);

export const DoneNote: React.FC<{ children: React.ReactNode; onClose?: () => void }> = ({ children, onClose }) => (
  <div role="status" className="flex items-start gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-[13px] text-emerald-900">
    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
    <div className="min-w-0 flex-1">{children}</div>
    {onClose && (
      <button type="button" onClick={onClose} aria-label="Dismiss" className="-m-1.5 rounded p-1.5 hover:bg-black/5 cursor-pointer"><X className="h-4 w-4" /></button>
    )}
  </div>
);

export const Busy: React.FC<{ on: boolean }> = ({ on }) => (on ? <Spinner className="h-4 w-4" /> : null);

/** Loading, failed and empty share one place, so no list can stay silently blank */
export const ListState: React.FC<{ loading: boolean; error?: string | null; onRetry?: () => void; empty: React.ReactNode }> = ({ loading, error, onRetry, empty }) => (
  <div className="px-4 py-14 text-center text-[13px] text-slate-600">
    {loading ? <LoadingText>Loading…</LoadingText> : error ? (
      <>
        {error}{' '}
        {onRetry && <button type="button" onClick={onRetry} className={linkBtn}>Try again</button>}
      </>
    ) : empty}
  </div>
);

/** A row of choices that scrolls sideways on a phone */
export function Choices<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ id: T; label: string; count?: number }>; onChange: (v: T) => void }) {
  return (
    <div role="tablist" aria-label={label} className="flex max-w-full items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="tab"
          aria-selected={value === o.id}
          onClick={() => onChange(o.id)}
          className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition cursor-pointer ${
            value === o.id ? 'bg-[rgb(var(--ac-main-rgb,91_76_248)/0.1)] text-[color:var(--ac-main,#5B4CF8)]' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          {o.label}
          {o.count !== undefined && (
            <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${o.count > 0 ? 'bg-rose-500 text-white' : 'bg-slate-200 text-slate-600'}`}>{o.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/** A panel from the right; on a phone it fills the screen. */
export const SidePanel: React.FC<{ title: string; subtitle?: React.ReactNode; onClose: () => void; footer?: React.ReactNode; children: React.ReactNode }> = ({ title, subtitle, onClose, footer, children }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[100]">
      <div onClick={onClose} className="absolute inset-0 bg-slate-900/40 animate-in fade-in duration-200" />
      <div className="absolute inset-y-0 right-0 flex w-full flex-col bg-white shadow-2xl animate-in slide-in-from-right duration-200 sm:max-w-[480px]">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">{title}</h2>
            {subtitle && <div className="mt-0.5 text-xs text-slate-500">{subtitle}</div>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer && <div className="shrink-0 border-t border-slate-200 px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
};
