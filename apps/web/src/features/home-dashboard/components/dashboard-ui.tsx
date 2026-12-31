import React from 'react';
import { u } from '@/shared/utils/ui-scale';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import type { KpiTone } from '@/shared/ui/dashboard/DashboardShell';

/** The card surface of this page: white, a hairline ring and a soft shadow that lifts on hover. */
export const CARD =
  'rounded-2xl bg-white ring-1 ring-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_1px_3px_rgba(15,23,42,0.03)]';

/**
 * Small building blocks of the Main User Dashboard. KPI cards reuse the shared KpiStat so this page looks like the
 * other dashboards; charts are plain SVG like the Project and Employee dashboards (no chart library).
 */

/** Categorical hues in fixed order (validated: CVD and normal-vision separation pass; low-contrast hues always
 *  come with a legend that names the segment and its count). */
export const CATEGORICAL = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];
/** One hue for magnitude bars. */
export const BAR_BLUE = '#2a78d6';

// ---------------------------------------------------------------------------
// Labels and formatting
// ---------------------------------------------------------------------------

export const TASK_STAGE_LABEL: Record<string, string> = {
  assigned: 'To Do',
  in_progress: 'In Progress',
  in_qa: 'In QA',
  hold: 'On Hold',
  requested: 'In Review',
  completed: 'Done',
};

export const PROJECT_STATUS_LABEL: Record<string, string> = {
  new: 'New',
  planning: 'Planning',
  in_progress: 'In Progress',
  pending: 'Pending',
  review: 'Review',
  delivered: 'Delivered',
  on_hold: 'On Hold',
  cancelled: 'Cancelled',
};

export const titleCase = (s: string | null | undefined) =>
  (s ?? '').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-11-19" or an ISO instant → "19 Nov" (plus the year when it is not this year). */
export function fmtDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${sameYear ? '' : ` ${d.getFullYear()}`}`;
}

export function fmtTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

/** "Today" / "Tomorrow" / "19 Nov" for a date-only value. */
export function fmtDay(value: string): string {
  const today = new Date();
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day - t) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return fmtDate(value);
}

export function relTime(value: string): string {
  const ms = Date.now() - new Date(value).getTime();
  if (Number.isNaN(ms)) return '';
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} day${d === 1 ? '' : 's'} ago`;
  return fmtDate(value);
}

export const fmtMinutes = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')} Hrs`;
export const fmtMoney = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

// ---------------------------------------------------------------------------
// Pills
// ---------------------------------------------------------------------------

const PILL = {
  slate: 'bg-slate-100 text-slate-700',
  blue: 'bg-blue-50 text-blue-700',
  indigo: 'bg-indigo-50 text-indigo-700',
  amber: 'bg-amber-50 text-amber-800',
  rose: 'bg-rose-50 text-rose-700',
  emerald: 'bg-emerald-50 text-emerald-700',
  purple: 'bg-purple-50 text-purple-700',
} as const;
export type PillTone = keyof typeof PILL;

export const Pill: React.FC<{ tone?: PillTone; children: React.ReactNode; className?: string }> = ({ tone = 'slate', children, className = '' }) => (
  <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-bold ${PILL[tone]} ${className}`}>
    {children}
  </span>
);

export const priorityTone = (p: string | null | undefined): PillTone => {
  const v = (p ?? '').toLowerCase();
  if (v === 'critical' || v === 'high' || v === 'urgent') return 'rose';
  if (v === 'medium') return 'amber';
  if (v === 'low') return 'emerald';
  return 'slate';
};

export const stageTone = (stage: string): PillTone =>
  ({ assigned: 'slate', in_progress: 'blue', in_qa: 'amber', hold: 'amber', requested: 'purple', completed: 'emerald' } as Record<string, PillTone>)[stage] ?? 'slate';

// ---------------------------------------------------------------------------
// Panel, KPI and empty state
// ---------------------------------------------------------------------------

export const Panel: React.FC<{
  title: string;
  icon?: React.ElementType;
  subtitle?: string;
  to?: string;
  linkLabel?: string;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}> = ({ title, icon: Icon, subtitle, to, linkLabel = 'View all', className = '', bodyClassName = '', children }) => (
  <section className={`${CARD} flex min-w-0 flex-col p-4 transition-shadow hover:shadow-md sm:p-5 ${className}`} aria-label={title}>
    <header className="mb-4 flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {Icon && (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-inset ring-blue-100">
            <Icon className="h-4 w-4" />
          </span>
        )}
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-semibold leading-5 tracking-tight text-slate-900">{title}</h3>
          {subtitle && <p className="truncate text-xs text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {to && (
        <Link
          to={to}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-blue-600 transition hover:bg-blue-50 hover:text-blue-700"
        >
          {linkLabel} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </header>
    <div className={`min-w-0 flex-1 ${bodyClassName}`}>{children}</div>
  </section>
);

const KPI_TONE: Record<KpiTone, { chip: string; tint: string; bar: string }> = {
  blue: { chip: 'from-blue-500 to-indigo-600 shadow-blue-500/30', tint: 'to-blue-50/70', bar: 'from-blue-500 to-indigo-500' },
  emerald: { chip: 'from-emerald-400 to-teal-600 shadow-emerald-500/30', tint: 'to-emerald-50/70', bar: 'from-emerald-400 to-teal-500' },
  rose: { chip: 'from-rose-400 to-pink-600 shadow-rose-500/30', tint: 'to-rose-50/70', bar: 'from-rose-400 to-pink-500' },
  amber: { chip: 'from-amber-400 to-orange-500 shadow-amber-500/30', tint: 'to-amber-50/70', bar: 'from-amber-400 to-orange-400' },
  purple: { chip: 'from-purple-500 to-fuchsia-600 shadow-purple-500/30', tint: 'to-purple-50/70', bar: 'from-purple-500 to-fuchsia-500' },
  slate: { chip: 'from-slate-500 to-slate-700 shadow-slate-500/30', tint: 'to-slate-100/70', bar: 'from-slate-400 to-slate-600' },
};

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Counts up from 0 to the value with an ease-out (shows the value at once when the person prefers reduced motion). */
export const AnimatedNumber: React.FC<{ value: number; ms?: number }> = ({ value, ms = 900 }) => {
  const [n, setN] = React.useState(() => (reducedMotion() ? value : 0));
  React.useEffect(() => {
    if (reducedMotion()) return setN(value);
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      setN(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return <>{n.toLocaleString('en-IN')}</>;
};

/**
 * A KPI card that opens the matching listing (VM-004 rule 5): gradient icon badge, label, a value that counts up and a
 * two-line hint pinned to the bottom, so every card in a row lines up. A colour bar slides in under it on hover.
 */
export const KpiLink: React.FC<{
  to: string;
  label: string;
  value: React.ReactNode;
  icon: React.ElementType;
  tone?: KpiTone;
  hint?: string;
}> = ({ to, label, value, icon: Icon, tone = 'blue', hint }) => {
  const t = KPI_TONE[tone];
  return (
    <Link
      to={to}
      aria-label={`${label}: ${typeof value === 'number' || typeof value === 'string' ? value : ''}. Open listing`}
      className={`${CARD} group relative flex h-full min-w-0 flex-col overflow-hidden bg-gradient-to-br from-white via-white ${t.tint} p-4 transition duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-slate-200/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 max-sm:p-3.5 sm:p-5`}
    >
      {/* On a phone the label drops below the icon, so long names are not cut short */}
      <div className="relative flex items-center gap-2.5 max-sm:flex-wrap max-sm:justify-between sm:gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-lg transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3 sm:h-11 sm:w-11 ${t.chip}`}>
          <Icon className="h-5 w-5" />
        </span>
        <p className="line-clamp-2 min-w-0 flex-1 text-xs font-semibold leading-4 text-slate-500 max-sm:order-last max-sm:basis-full sm:text-[13px] sm:leading-5">{label}</p>
        <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center self-start rounded-full bg-white/80 text-slate-400 ring-1 ring-slate-200 transition group-hover:bg-slate-900 group-hover:text-white group-hover:ring-slate-900">
          <ArrowUpRight className="h-3.5 w-3.5" />
        </span>
      </div>
      <div className="relative mt-3 truncate text-[26px] font-bold leading-8 tracking-tight tabular-nums text-slate-900 sm:mt-4 sm:text-[32px] sm:leading-10">
        {typeof value === 'number' ? <AnimatedNumber value={value} /> : value}
      </div>
      {/* Pinned to the bottom, so the hints of a row line up whatever the label length */}
      <p className="relative mt-auto line-clamp-2 min-h-[2.25rem] pt-1.5 text-xs leading-[18px] text-slate-500" title={hint}>
        {hint}
      </p>
      <span aria-hidden className={`absolute inset-x-0 bottom-0 h-1 origin-left scale-x-0 bg-gradient-to-r transition-transform duration-500 group-hover:scale-x-100 ${t.bar}`} />
    </Link>
  );
};

/**
 * KPI rows that always come out even: one card per row on a narrow phone, two from 420px, then a column count that
 * divides the number of cards (9 → 3 × 3, 8 → 4 × 2, 6 → 3 × 2), so no row is left with a lone card.
 * Classes are written out in full so Tailwind keeps them.
 */
const KPI_COLUMNS: Record<number, string> = {
  3: 'md:grid-cols-3',
  4: 'lg:grid-cols-4',
  5: 'md:grid-cols-3 xl:grid-cols-5',
  6: 'md:grid-cols-3 min-[1600px]:grid-cols-6',
  7: 'md:grid-cols-3 xl:grid-cols-4 min-[1600px]:grid-cols-7',
  8: 'md:grid-cols-2 lg:grid-cols-4',
  9: 'md:grid-cols-3',
};
export const kpiGrid = (count?: number) =>
  // Below md (two per row) an odd last card takes the full row instead of sitting alone at half width
  `grid grid-cols-2 gap-3 sm:gap-4 max-md:[&>*:last-child:nth-child(odd)]:col-span-2 motion-safe:[&>*]:animate-fade-up [&>*:nth-child(2)]:[animation-delay:60ms] [&>*:nth-child(3)]:[animation-delay:120ms] [&>*:nth-child(4)]:[animation-delay:180ms] [&>*:nth-child(5)]:[animation-delay:240ms] [&>*:nth-child(6)]:[animation-delay:300ms] [&>*:nth-child(7)]:[animation-delay:360ms] [&>*:nth-child(8)]:[animation-delay:420ms] [&>*:nth-child(9)]:[animation-delay:480ms] ${
    (count && KPI_COLUMNS[count]) || 'md:grid-cols-[repeat(auto-fit,minmax(210px,1fr))]'
  }`;

/** The heading above each group of cards: a clear title with its scope on the right. */
export const SectionHeading: React.FC<{ title: string; hint?: string }> = ({ title, hint }) => (
  <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 pt-2">
    <h2 className="text-base font-semibold tracking-tight text-slate-900 sm:text-lg">{title}</h2>
    {hint && <p className="text-xs font-medium text-slate-500">{hint}</p>}
  </div>
);

export const EmptyLine: React.FC<{ text?: string }> = ({ text = 'No records available' }) => (
  <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-3 py-8 text-center text-xs font-medium text-slate-500">{text}</p>
);

// ---------------------------------------------------------------------------
// Charts
// ---------------------------------------------------------------------------

export const ProgressBar: React.FC<{ value: number }> = ({ value }) => (
  <div className="flex items-center gap-2">
    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-blue-600" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
    <span className="w-8 text-right text-[11px] font-bold tabular-nums text-slate-700">{value}%</span>
  </div>
);

// ---------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------

export interface Column<T> {
  header: string;
  render: (row: T) => React.ReactNode;
  className?: string;
}

/** A compact table that scrolls inside its card on small screens; a row opens its detail screen. */
export function DataTable<T>({ columns, rows, rowKey, rowTo, minWidth = 520 }: { columns: Column<T>[]; rows: T[]; rowKey: (r: T) => string | number; rowTo?: (r: T) => string | null; minWidth?: number }) {
  const navigate = useNavigate();
  if (rows.length === 0) return <EmptyLine />;
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
      <table className="w-full text-left text-xs" style={{ minWidth: u(minWidth) }}>
        <thead>
          <tr className="border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {columns.map((c) => (
              <th key={c.header} scope="col" className={`py-2 pr-3 font-bold ${c.className ?? ''}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const to = rowTo?.(r) ?? null;
            return (
              <tr
                key={rowKey(r)}
                onClick={to ? () => navigate(to) : undefined}
                onKeyDown={to ? (e) => e.key === 'Enter' && navigate(to) : undefined}
                tabIndex={to ? 0 : undefined}
                className={`border-b border-slate-50 last:border-0 ${to ? 'cursor-pointer hover:bg-slate-50 focus:bg-slate-50 focus:outline-none' : ''}`}
              >
                {columns.map((c) => (
                  <td key={c.header} className={`whitespace-nowrap py-2.5 pr-3 align-middle text-slate-700 ${c.className ?? ''}`}>
                    {c.render(r)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
