import React, { useEffect, useState } from 'react';
import type { AttendanceDashboardResponse, DayShift, WeekShift } from '../types/attendance.types';
import { formatClock, resolveShift, type ShiftConfig } from '../utils/attendance-metrics';
import { sayMinutes } from '../utils/work-requests';
import { PanelCard } from './AttendanceMetricsOverview';
import { formatDay } from './regularization-ui';

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const hrs = (m: number) => `${Math.floor(m / 60)}:${String(Math.round(m) % 60).padStart(2, '0')} ${m >= 60 && m < 120 ? 'hr' : 'hrs'}`;

/** The shift of each day of this week. A day can be chosen; today is chosen first. */
export const AttendanceTimingsCard: React.FC<{
  today: string;
  workedSeconds: number;
  targetSeconds: number;
  shift?: ShiftConfig & { shift_name?: string; break_minutes?: number };
  week?: WeekShift[];
  next?: AttendanceDashboardResponse['next_shift'];
  isOnBreak?: boolean;
}> = ({ today, workedSeconds, targetSeconds, shift, week, next, isOnBreak = false }) => {
  const todayIdx = new Date(`${today}T00:00:00Z`).getUTCDay();
  const [picked, setPicked] = useState(todayIdx);
  useEffect(() => setPicked(todayIdx), [todayIdx]);

  const day = week?.[picked];
  const isToday = picked === todayIdx;
  const own: (Partial<DayShift> & ShiftConfig) | undefined = day?.shift ?? shift;
  const s = resolveShift(own);
  const length = Math.max(0, s.end > s.start ? s.end - s.start : s.end + 1440 - s.start);
  const pause = Math.min(own?.break_minutes ?? 0, length);
  const breakPct = length ? (pause / length) * 100 : 0;
  const pct = targetSeconds > 0 ? Math.min(100, Math.round((workedSeconds / targetSeconds) * 100)) : 0;
  const free = day?.holiday ?? (day?.is_off ? 'Weekly off' : null);

  return (
    <PanelCard id="attendance-timings-card" label="Timings">
      <div className="flex items-center gap-1.5 sm:gap-2" role="group" aria-label="Days of this week">
        {LETTERS.map((d, i) => {
          const off = week?.[i]?.is_off || Boolean(week?.[i]?.holiday);
          return (
            <button
              key={i}
              type="button"
              disabled={!week}
              aria-pressed={i === picked}
              aria-current={i === todayIdx ? 'date' : undefined}
              aria-label={`${NAMES[i]}${off ? ', day off' : ''}`}
              onClick={() => setPicked(i)}
              className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs font-medium transition enabled:cursor-pointer ${
                i === picked
                  ? 'border-transparent bg-[color:var(--ac-main,#5B4CF8)] text-white'
                  : i === todayIdx
                    ? 'border-[color:var(--ac-main,#5B4CF8)] text-[color:var(--ac-main,#5B4CF8)]'
                    : off
                      ? 'border-transparent bg-slate-100 text-slate-400'
                      : 'border-slate-300 text-slate-600 hover:border-slate-400'
              }`}
            >
              {d}
            </button>
          );
        })}
      </div>

      <div className="mt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] font-medium text-slate-800">
            {isToday ? 'Today' : NAMES[picked]} {free ? <span className="text-slate-500">({free})</span> : `(${formatClock(s.start)} – ${formatClock(s.end)})`}
          </p>
          {isToday && isOnBreak && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">On break</span>}
        </div>
        <div aria-hidden className={`mt-2.5 flex h-2.5 gap-0.5 overflow-hidden rounded-full ${free ? 'opacity-30' : ''}`}>
          <span className="flex-1 bg-sky-500" />
          {breakPct > 0 && <span className="bg-sky-200" style={{ width: `${breakPct}%` }} />}
          <span className="flex-1 bg-sky-500" />
        </div>
        <div className="mt-2 flex items-center justify-between gap-3 text-xs text-slate-600">
          <span>Duration: {free ? '—' : hrs(length)}</span>
          {pause > 0 && !free && <span>Break: {hrs(pause)}</span>}
        </div>
      </div>

      {isToday && (
        <div className="mt-4">
          <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Worked today" className="h-1 overflow-hidden rounded-full bg-slate-100">
            <div className={`h-full rounded-full transition-all duration-500 ${pct >= 100 ? 'bg-emerald-500' : 'bg-[color:var(--ac-main,#5B4CF8)]'}`} style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-slate-600">Worked {sayMinutes(Math.floor(workedSeconds / 60))} of {sayMinutes(Math.round(targetSeconds / 60))}</p>
        </div>
      )}

      {next && (
        <p className="mt-auto pt-4 text-xs text-slate-700">
          Shift change on {formatDay(next.date).weekday}, {formatDay(next.date).date}: {formatClock(resolveShift(next.shift).start)} – {formatClock(resolveShift(next.shift).end)}
        </p>
      )}
    </PanelCard>
  );
};
