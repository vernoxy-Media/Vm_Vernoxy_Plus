import React, { useMemo, useState } from 'react';
import { ChevronRight, User, Users } from 'lucide-react';
import type { MonthSummary, DayRecord, AttendanceStatistics, StatsPeriod, TeamStats } from '../types/attendance.types';
import { periodRange, summarize, type ShiftConfig } from '../utils/attendance-metrics';
import { localToday } from '@/shared/utils/schedule.utils';

/** "1h 38m", "45m", "0m" */
export const hm = (sec: number) => {
  if (!sec || sec <= 0) return '0m';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h === 0 ? `${m}m` : `${h}h ${String(m).padStart(2, '0')}m`;
};

/** Dashboard card with its title above it, as on every card of the attendance page */
export const PanelCard: React.FC<{ id?: string; label: string; className?: string; children: React.ReactNode }> = ({ id, label, className = '', children }) => (
  <section id={id} aria-label={label} className={`flex min-w-0 flex-col ${className}`}>
    <h3 className="mb-2 text-[15px] font-semibold text-slate-800">{label}</h3>
    <div className="flex flex-1 flex-col rounded-xl border border-[#E4E8EF] bg-white p-4 sm:p-5">{children}</div>
  </section>
);

/** One "label …… value" line, as used in Monthly attendance / Exceptions / Hours summary */
const ValueRow: React.FC<{ label: string; value: React.ReactNode; tone?: string; title?: string }> = ({ label, value, tone = 'text-slate-900', title }) => (
  <div className="flex items-center justify-between gap-3 py-1" title={title}>
    <span className="text-xs text-slate-500">{label}</span>
    <span className={`text-xs font-semibold tabular-nums ${tone}`}>{value}</span>
  </div>
);

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

const PERIODS: Array<{ id: StatsPeriod; label: string }> = [
  { id: 'week', label: 'This week' },
  { id: 'last_week', label: 'Last week' },
  { id: 'month', label: 'This month' },
  { id: 'last_30', label: 'Last 30 days' },
];

/** "5:46 hrs", as the timesheet writes hours */
const hrs = (minutes: number) => `${Math.floor(minutes / 60)}:${String(Math.round(minutes) % 60).padStart(2, '0')} hrs`;

export const AttendanceStatsSummaryCard: React.FC<{
  records: DayRecord[];
  shift?: ShiftConfig;
  /** Averages of the people who report to me; left out when nobody does */
  team?: Partial<Record<StatsPeriod, TeamStats>> | null;
  onOpenTeam?: () => void;
  /** Whose days these are: "Me", or the employee being looked at */
  name?: string;
}> = ({ records, shift, team, onOpenTeam, name = 'Me' }) => {
  const [period, setPeriod] = useState<StatsPeriod>('week');
  const mine = useMemo(() => {
    const { from, to } = periodRange(period, localToday());
    return summarize(records.filter((r) => r.date >= from && r.date <= to), shift);
  }, [records, shift, period]);

  const rows = [
    { key: 'me', label: name, icon: User, tile: 'bg-amber-400', avg: mine.avgWorkedSeconds / 60, pct: mine.punchedDays ? mine.onTimePct : null, open: undefined as (() => void) | undefined },
    ...(team ? [{ key: 'team', label: 'My team', icon: Users, tile: 'bg-sky-500', avg: team[period]?.avg_minutes ?? 0, pct: team[period]?.on_time_pct ?? null, open: onOpenTeam }] : []),
  ];

  return (
    <PanelCard id="attendance-stats-summary-card" label="Attendance Stats">
      <select
        aria-label="Period of the averages"
        value={period}
        onChange={(e) => setPeriod(e.target.value as StatsPeriod)}
        className="-ml-1 h-9 self-start rounded border-0 bg-transparent pl-1 pr-6 text-[13px] font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[rgb(var(--ac-main-rgb,91_76_248)/0.25)] cursor-pointer"
      >
        {PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
      </select>
      <table className="mt-2 w-full">
        <thead>
          <tr className="text-[11px] uppercase tracking-wide text-slate-500">
            <th className="sr-only">Who</th>
            <th className="pb-1 text-right font-medium">Avg hrs / day</th>
            <th className="pb-1 text-right font-medium">On time</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, label, icon: Icon, tile, avg, pct, open }) => (
            <tr key={key}>
              <td className="py-2.5 pr-2">
                <span className="flex items-center gap-3">
                  <span aria-hidden className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white ${tile}`}><Icon className="h-[18px] w-[18px]" /></span>
                  {open ? (
                    <button type="button" onClick={open} className="inline-flex items-center gap-0.5 text-left text-sm font-medium text-slate-800 hover:underline cursor-pointer">{label}<ChevronRight className="h-3.5 w-3.5 text-slate-400" /></button>
                  ) : (
                    <span className="line-clamp-2 text-sm font-medium text-slate-800">{label}</span>
                  )}
                </span>
              </td>
              <td className="whitespace-nowrap py-2.5 text-right text-[15px] font-semibold tabular-nums text-slate-900">{avg ? hrs(avg) : '—'}</td>
              <td className="whitespace-nowrap py-2.5 text-right text-[15px] font-semibold tabular-nums text-slate-900">{pct === null ? '—' : `${pct}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-auto pt-2 text-xs text-slate-500">Finished days only. Today is added after the clock-out.</p>
    </PanelCard>
  );
};

export const AttendanceBreakdownRow: React.FC<{
  monthSummary: MonthSummary;
  records: DayRecord[];
  statistics?: AttendanceStatistics;
  shift?: ShiftConfig;
}> = ({ monthSummary, records, shift }) => {
  const s = useMemo(() => summarize(records, shift), [records, shift]);

  const productiveSec = monthSummary.total_working_seconds || records.reduce((a, r) => a + (r.production_seconds || 0), 0);
  const breakSec = monthSummary.total_break_seconds || records.reduce((a, r) => a + (r.break_seconds || 0), 0);
  // Time clocked out before "Resume work": not worked and not a break, but it must not vanish from the summary
  const awaySec = records.reduce((sum, r) => {
    for (const b of r.breaks ?? []) {
      if (b.break_type !== 'Clocked out' || !b.ended_at) continue;
      sum += Math.max(0, Math.floor((new Date(b.ended_at).getTime() - new Date(b.started_at).getTime()) / 1000));
    }
    return sum;
  }, 0);

  const total = monthSummary.scheduled_days ?? 0;
  const present = monthSummary.present_days ?? 0;
  const absent = monthSummary.absent_days ?? 0;
  const leave = monthSummary.leave_days ?? 0;
  const holidays = monthSummary.holidays ?? 0;
  const weeklyOffs = monthSummary.weekly_offs ?? 0;

  return (
    <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2 xl:grid-cols-3">
      <PanelCard label="Monthly Attendance">
        <ValueRow label="Total Working Days" value={days(total)} />
        <ValueRow label="Present" value={days(present)} />
        <ValueRow label="Absent" value={days(absent)} tone={absent ? 'text-rose-500' : 'text-slate-900'} />
        <ValueRow label="On Leave" value={days(leave)} tone="text-amber-500" />
        {weeklyOffs > 0 && <ValueRow label="Weekly Off" value={days(weeklyOffs)} />}
        {holidays > 0 && <ValueRow label="Holidays" value={days(holidays)} />}
      </PanelCard>

      <PanelCard label="Exceptions">
        <ValueRow label="Late Arrivals" value={s.lateDays} />
        <ValueRow label="Early Exits" value={s.earlyExits} />
        {s.earlyDays > 0 && <ValueRow label="Early Arrivals" value={s.earlyDays} />}
        {s.missingClockOuts > 0 && (
          <ValueRow label="Missing Clock-outs" value={s.missingClockOuts} tone="text-rose-500" title="Needs regularisation" />
        )}
      </PanelCard>

      <PanelCard label="Hours Summary" className="md:col-span-2 xl:col-span-1">
        <ValueRow label="Productive Hours" value={hm(productiveSec)} />
        <ValueRow label="Break Hours" value={hm(breakSec)} />
        {s.overtimeMinutes > 0 && <ValueRow label="Overtime" value={hm(s.overtimeMinutes * 60)} tone="text-[color:var(--ac-main,#5B4CF8)]" />}
        {awaySec >= 60 && (
          <ValueRow label="Clocked out & resumed" value={hm(awaySec)} tone="text-slate-500" title="Not counted as work or break" />
        )}
      </PanelCard>
    </div>
  );
};
