import React, { useEffect, useState } from 'react';
import { u } from '@/shared/utils/ui-scale';

/** False on the first paint, true right after: lets bars and rings animate in from zero. */
function useMounted() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return ready;
}
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Info } from 'lucide-react';
import { ALL_PROJECT_STATUSES } from '@/features/projects/components/dashboard/project-dashboard.types';
import { STAGE_COLORS, normalizeStage } from '@/features/recruitment/components/dashboard/dashboard.utils';
import type { CountByKey } from '../types';
import { CARD, CATEGORICAL, EmptyLine, TASK_STAGE_LABEL, titleCase } from './dashboard-ui';

/**
 * Charts of the Main User Dashboard, built on the same pattern as the Project, Employee, Recruitment and Sales
 * dashboards: an icon-chip header with an info tooltip, one fixed colour per status (the colours those dashboards
 * already use), a dark floating tooltip on hover, and a footer with the total and an "All View" link.
 */

// ---------------------------------------------------------------------------
// Colours: the same per-status colours the module dashboards use
// ---------------------------------------------------------------------------

export const PROJECT_STATUS_COLOR: Record<string, string> = Object.fromEntries(ALL_PROJECT_STATUSES.map((s) => [s.key, s.color]));
export const TASK_STAGE_COLOR: Record<string, string> = {
  assigned: '#38bdf8',
  in_progress: '#2563eb',
  in_qa: '#eab308',
  hold: '#f97316',
  requested: '#a855f7',
  completed: '#22c55e',
};
export const LEAD_STAGE_COLOR: Record<string, string> = {
  New: '#3b82f6',
  Contacted: '#06b6d4',
  Qualified: '#a855f7',
  'On Hold': '#f59e0b',
  Converted: '#10b981',
  Lost: '#ef4444',
};
export const PRIORITY_COLOR: Record<string, string> = { critical: '#dc2626', high: '#f97316', medium: '#f59e0b', low: '#22c55e' };
export const PRIORITY_ORDER = ['critical', 'high', 'medium', 'low'];

// ---------------------------------------------------------------------------
// Data helpers
// ---------------------------------------------------------------------------

export interface ChartDatum {
  key: string;
  label: string;
  value: number;
  color?: string;
  /** Listing to open when the segment or bar is clicked. */
  to?: string;
}

/** Every project status in the Project dashboard's order, zeros included, so the legend never changes shape. */
export function projectStatusData(rows: CountByKey[], to = '/projects'): ChartDatum[] {
  return ALL_PROJECT_STATUSES.map((s) => ({ key: s.key, label: s.label, value: rows.find((r) => r.key === s.key)?.count ?? 0, color: s.color, to }));
}

export function taskStageData(rows: CountByKey[], to: string): ChartDatum[] {
  return Object.keys(TASK_STAGE_LABEL).map((k) => ({ key: k, label: TASK_STAGE_LABEL[k], value: rows.find((r) => r.key === k)?.count ?? 0, color: TASK_STAGE_COLOR[k], to }));
}

export function leadStageData(rows: CountByKey[], to: string): ChartDatum[] {
  return Object.keys(LEAD_STAGE_COLOR).map((k) => ({ key: k, label: k, value: rows.find((r) => r.key === k)?.count ?? 0, color: LEAD_STAGE_COLOR[k], to }));
}

export function priorityData(rows: CountByKey[], to: string): ChartDatum[] {
  return PRIORITY_ORDER.map((k) => ({ key: k, label: titleCase(k), value: rows.find((r) => r.key === k)?.count ?? 0, color: PRIORITY_COLOR[k], to }));
}

/** Same thresholds as the Project dashboard's progress chart: under 40% red, 40 to 69% amber, 70% and over green. */
export const progressColor = (pct: number) => (pct < 40 ? '#ef4444' : pct < 70 ? '#f59e0b' : '#22c55e');

/** "V09 · VM-048": the key tells two projects with the same name apart. */
export const projectLabel = (p: { project_key?: string | null; project_name: string | null }): string =>
  p.project_name ? (p.project_key ? `${p.project_key} · ${p.project_name}` : p.project_name) : '—';

export function projectProgressData(rows: Array<{ project_id: number; project_key?: string | null; project_name: string; progress: number }>): ChartDatum[] {
  return rows.map((r) => ({ key: String(r.project_id), label: projectLabel(r), value: r.progress, color: progressColor(r.progress), to: `/projects/${r.project_id}` }));
}

/** Candidate stages come in lower case ("on hold", "did_not_join"): normalise and merge like the Recruitment dashboard. */
export function recruitmentStageData(rows: CountByKey[], to: string): ChartDatum[] {
  const merged = new Map<string, number>();
  for (const r of rows) {
    const name = normalizeStage(r.key);
    merged.set(name, (merged.get(name) ?? 0) + r.count);
  }
  return [...merged.entries()].map(([name, value]) => ({
    key: name,
    label: name,
    value,
    color: STAGE_COLORS[name as keyof typeof STAGE_COLORS]?.hex,
    to,
  }));
}

// ---------------------------------------------------------------------------
// Card frame
// ---------------------------------------------------------------------------

const ICON_TONE = {
  blue: 'from-blue-500 to-indigo-600 shadow-blue-500/25',
  indigo: 'from-indigo-500 to-violet-600 shadow-indigo-500/25',
  emerald: 'from-emerald-400 to-teal-600 shadow-emerald-500/25',
  amber: 'from-amber-400 to-orange-500 shadow-amber-500/25',
  rose: 'from-rose-400 to-pink-600 shadow-rose-500/25',
  purple: 'from-purple-500 to-fuchsia-600 shadow-purple-500/25',
} as const;

/** The frame every chart on this page uses: icon chip, title, info tooltip, the chart, then a footer with a link. */
export const ChartCard: React.FC<{
  title: string;
  subtitle?: string;
  icon: React.ElementType;
  tone?: keyof typeof ICON_TONE;
  /** What the chart counts and how: shown in the info tooltip. */
  info?: string;
  footer?: React.ReactNode;
  to?: string;
  className?: string;
  children: React.ReactNode;
}> = ({ title, subtitle, icon: Icon, tone = 'blue', info, footer, to, className = '', children }) => {
  const navigate = useNavigate();
  const [showInfo, setShowInfo] = useState(false);
  return (
    <section aria-label={title} className={`${CARD} group relative flex h-full min-w-0 flex-col p-4 transition duration-300 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-slate-200/80 motion-safe:animate-fade-up sm:p-5 ${className}`}>
      <div className="mb-5 flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md transition-transform duration-300 group-hover:scale-110 ${ICON_TONE[tone]}`}>
            <Icon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-[15px] font-semibold leading-5 tracking-tight text-slate-900">{title}</h3>
            {subtitle && <p className="truncate text-xs text-slate-500">{subtitle}</p>}
          </div>
        </div>
        {info && (
          <div className="relative shrink-0">
            <button
              type="button"
              onMouseEnter={() => setShowInfo(true)}
              onMouseLeave={() => setShowInfo(false)}
              onClick={() => setShowInfo((v) => !v)}
              aria-label={`About ${title}`}
              aria-expanded={showInfo}
              className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            >
              <Info className="h-4 w-4" />
            </button>
            {showInfo && (
              <div role="tooltip" className="absolute right-0 top-9 z-30 w-64 rounded-xl bg-slate-900 p-3 text-xs text-white shadow-xl">
                <p className="mb-1 font-semibold text-white">{title}</p>
                <p className="text-[11px] leading-relaxed text-slate-300">{info}</p>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">{children}</div>
      {(footer || to) && (
        <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <span className="min-w-0 truncate text-xs text-slate-500">{footer}</span>
          {to && (
            <button
              type="button"
              onClick={() => navigate(to)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-blue-600 transition hover:bg-blue-50 hover:text-blue-700"
            >
              <span>View all</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </section>
  );
};

// ---------------------------------------------------------------------------
// Donut
// ---------------------------------------------------------------------------

/**
 * Donut with a legend that lists every category (zero included, muted) with its count and share, so identity is never
 * colour-alone. Hover or focus a segment or legend row: the centre shows that category and a tooltip floats above.
 */
export const Donut: React.FC<{ data: ChartDatum[]; centerLabel: string; unit?: string }> = ({ data, centerLabel, unit = 'items' }) => {
  const navigate = useNavigate();
  const [hover, setHover] = useState<string | null>(null);
  const ready = useMounted();
  const items = data.map((d, i) => ({ ...d, color: d.color ?? CATEGORICAL[i % CATEGORICAL.length] }));
  const total = items.reduce((s, d) => s + d.value, 0);
  const size = 156;
  const stroke = 18;
  // Room for the hovered segment to thicken without clipping
  const r = (size - stroke) / 2 - 3;
  const c = 2 * Math.PI * r;
  const visible = items.filter((d) => d.value > 0);
  // A 2px surface gap between segments
  const gap = visible.length > 1 ? 2 : 0;
  const active = items.find((d) => d.key === hover);
  const pct = (v: number) => (total ? Math.round((v / total) * 100) : 0);
  let acc = 0;

  if (total === 0) return <EmptyLine />;

  return (
    <div className="flex flex-col items-center">
      <div className="relative flex shrink-0 items-center justify-center" style={{ width: u(size), height: u(size) }}>
        {active && (
          <div className="pointer-events-none absolute -top-9 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] text-white shadow-xl">
            <span className="font-semibold">{active.label}</span> · {active.value} {unit} <span className="text-slate-400">({pct(active.value)}%)</span>
          </div>
        )}
        <svg viewBox={`0 0 ${size} ${size}`} style={{ width: u(size), height: u(size) }} className="-rotate-90" role="img" aria-label={`${centerLabel}: ${total}`}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f1f5f9" strokeWidth={stroke} />
          {visible.map((d) => {
            const len = (d.value / total) * c;
            const seg = (
              <circle
                key={d.key}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={d.color}
                strokeWidth={hover === d.key ? stroke + 5 : stroke}
                strokeDasharray={`${ready ? Math.max(len - gap, 0.5) : 0} ${c}`}
                strokeDashoffset={-acc}
                opacity={hover && hover !== d.key ? 0.35 : 1}
                className={`transition-all duration-700 ease-out ${d.to ? 'cursor-pointer' : ''}`}
                onMouseEnter={() => setHover(d.key)}
                onMouseLeave={() => setHover(null)}
                onClick={() => d.to && navigate(d.to)}
              />
            );
            acc += len;
            return seg;
          })}
        </svg>
        <div className="pointer-events-none absolute flex flex-col items-center justify-center text-center">
          <span className="text-3xl font-bold tracking-tight tabular-nums text-slate-900">{active ? active.value : total}</span>
          <span className="max-w-[96px] truncate text-[11px] font-medium text-slate-500">{active ? active.label : centerLabel}</span>
        </div>
      </div>

      <ul className="mt-5 w-full min-w-0 space-y-0.5 text-[13px]">
        {items.map((d) => {
          const body = (
            <>
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.color }} aria-hidden />
              <span className="min-w-0 flex-1 truncate text-slate-600">{d.label}</span>
              <span className="font-semibold tabular-nums text-slate-900">{d.value}</span>
              <span className="w-10 text-right text-xs tabular-nums text-slate-400">{pct(d.value)}%</span>
            </>
          );
          const cls = `flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition ${d.value === 0 ? 'opacity-50' : ''} ${hover && hover !== d.key ? 'opacity-40' : ''}`;
          return (
            <li key={d.key} onMouseEnter={() => setHover(d.key)} onMouseLeave={() => setHover(null)}>
              {d.to && d.value > 0 ? (
                <Link
                  to={d.to}
                  onFocus={() => setHover(d.key)}
                  onBlur={() => setHover(null)}
                  className={`${cls} hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}
                >
                  {body}
                </Link>
              ) : (
                <div className={cls}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Horizontal bars
// ---------------------------------------------------------------------------

/**
 * Horizontal bars with the name and value on a line above a thin bar, so long names (departments, projects) are never
 * squeezed. A row with a destination is a link; hover lifts the row.
 */
export const BarChartList: React.FC<{ data: ChartDatum[]; unit?: string; max?: number; scaleMax?: number; suffix?: string; showShare?: boolean }> = ({
  data,
  unit = 'items',
  max = 8,
  scaleMax,
  suffix = '',
  showShare = true,
}) => {
  const ready = useMounted();
  const items = data.slice(0, max);
  const peak = scaleMax ?? Math.max(1, ...items.map((d) => d.value));
  const total = data.reduce((s, d) => s + d.value, 0);
  if (items.length === 0 || (total === 0 && !scaleMax)) return <EmptyLine />;

  return (
    <ul className="space-y-1">
      {items.map((d) => {
        const share = total ? Math.round((d.value / total) * 100) : 0;
        const width = d.value > 0 ? Math.max(2, (d.value / peak) * 100) : 0;
        const row = (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-[13px] font-medium text-slate-700 transition-colors group-hover:text-slate-900">{d.label}</span>
              <span className="shrink-0 text-[13px] font-semibold tabular-nums text-slate-900">
                {d.value}
                {suffix}
                {showShare && <span className="ml-1.5 text-xs font-normal text-slate-400">{share}%</span>}
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-[width] duration-1000 ease-out ${d.color ? '' : 'bg-gradient-to-r from-blue-500 to-indigo-500'}`}
                style={{ width: `${ready ? width : 0}%`, ...(d.color ? { backgroundColor: d.color } : {}) }}
              />
            </div>
          </>
        );
        const tip = `${d.label}: ${d.value}${suffix} ${unit}${showShare ? ` (${share}%)` : ''}`;
        return (
          <li key={d.key}>
            {d.to ? (
              <Link
                to={d.to}
                title={tip}
                className="group -mx-2 block rounded-lg px-2 py-1.5 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                {row}
              </Link>
            ) : (
              <div title={tip} className="group -mx-2 px-2 py-1.5">
                {row}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};

// ---------------------------------------------------------------------------
// Monthly columns
// ---------------------------------------------------------------------------

export interface MonthlyDatum {
  month: string; // YYYY-MM
  a: number;
  b: number;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Two columns per month (for example candidates added and candidates who joined) on a light grid with a y scale.
 * Hover or tap a month: it is highlighted, its values are labelled and the readout beside the legend names them.
 */
export const MonthlyColumns: React.FC<{ data: MonthlyDatum[]; aLabel: string; bLabel?: string; aColor?: string; bColor?: string }> = ({
  data,
  aLabel,
  bLabel,
  aColor = '#2563eb',
  bColor = '#22c55e',
}) => {
  const [hover, setHover] = useState<string | null>(null);
  if (data.length === 0 || data.every((d) => d.a === 0 && d.b === 0)) return <EmptyLine text="No movement in the last six months" />;

  const peak = Math.max(1, ...data.flatMap((d) => [d.a, d.b]));
  const step = Math.max(1, Math.ceil(peak / 3));
  const top = step * 3;
  const ticks = [0, step, step * 2, top];
  const W = 360;
  const H = 180;
  const padL = 24;
  const padTop = 14;
  const padBottom = 24;
  const innerH = H - padTop - padBottom;
  const base = padTop + innerH;
  const slot = (W - padL) / data.length;
  const barW = Math.min(16, slot / (bLabel ? 3 : 2));
  const y = (v: number) => base - (v / top) * innerH;
  const monthName = (m: string) => MONTH_SHORT[Number(m.slice(5, 7)) - 1] ?? m;
  const active = data.find((d) => d.month === hover);

  /** A column with a 4px rounded top, square on the baseline. */
  const column = (x: number, v: number) => {
    const t = y(v);
    const r = Math.min(4, barW / 2, base - t);
    return `M${x},${base} V${t + r} Q${x},${t} ${x + r},${t} H${x + barW - r} Q${x + barW},${t} ${x + barW},${t + r} V${base} Z`;
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
        <div className="flex items-center gap-4 font-medium text-slate-600">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: aColor }} /> {aLabel}
          </span>
          {bLabel && (
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: bColor }} /> {bLabel}
            </span>
          )}
        </div>
        <span className="tabular-nums text-slate-500" aria-live="polite">
          {active ? (
            <>
              <span className="font-semibold text-slate-800">
                {monthName(active.month)} {active.month.slice(0, 4)}
              </span>{' '}
              · {active.a} {aLabel.toLowerCase()}
              {bLabel && (
                <>
                  {' '}
                  · {active.b} {bLabel.toLowerCase()}
                </>
              )}
            </>
          ) : (
            <span className="text-slate-400">Hover a month for details</span>
          )}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={bLabel ? `${aLabel} and ${bLabel} per month` : `${aLabel} per month`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke={t === 0 ? '#cbd5e1' : '#eef2f6'} strokeDasharray={t === 0 ? undefined : '3 4'} />
            <text x={padL - 6} y={y(t) + 3} textAnchor="end" fontSize={9} fill="#94a3b8">
              {t}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x0 = padL + slot * i;
          const cx = x0 + slot / 2;
          const isActive = hover === d.month;
          // 2px surface gap between the pair
          const bars = bLabel
            ? [
                { v: d.a, c: aColor, x: cx - barW - 1 },
                { v: d.b, c: bColor, x: cx + 1 },
              ]
            : [{ v: d.a, c: aColor, x: cx - barW / 2 }];
          return (
            <g
              key={d.month}
              onMouseEnter={() => setHover(d.month)}
              onMouseLeave={() => setHover(null)}
              onClick={() => setHover((h) => (h === d.month ? null : d.month))}
              className="cursor-pointer"
            >
              <title>
                {bLabel
                  ? `${monthName(d.month)} ${d.month.slice(0, 4)}: ${d.a} ${aLabel.toLowerCase()}, ${d.b} ${bLabel.toLowerCase()}`
                  : `${monthName(d.month)} ${d.month.slice(0, 4)}: ${d.a} ${aLabel.toLowerCase()}`}
              </title>
              <rect x={x0 + 2} y={padTop - 6} width={slot - 4} height={innerH + 6} rx={6} fill={isActive ? '#f1f5f9' : 'transparent'} />
              {bars.map((bar, k) => (
                <g key={k} opacity={hover && !isActive ? 0.4 : 1}>
                  {bar.v > 0 && (
                    <path d={column(bar.x, bar.v)} fill={bar.c} className="motion-safe:animate-grow-y" style={{ transformBox: 'view-box', transformOrigin: `0 ${base}px`, animationDelay: `${i * 70}ms` }} />
                  )}
                  {isActive && (
                    <text x={bar.x + barW / 2} y={y(bar.v) - 4} textAnchor="middle" fontSize={10} fontWeight={700} fill="#0f172a">
                      {bar.v}
                    </text>
                  )}
                </g>
              ))}
              <text x={cx} y={H - 7} textAnchor="middle" fontSize={10} fontWeight={isActive ? 700 : 500} fill={isActive ? '#0f172a' : '#64748b'}>
                {monthName(d.month)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
