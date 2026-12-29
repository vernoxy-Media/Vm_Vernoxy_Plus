/** What one day asks of one person: the shift, the hours and what has been excused. Pure. */
import type { AttendanceShiftDto } from '../ports/app-settings.repository.port';

const IST_MS = 330 * 60_000;

export interface PlanShift {
  shiftId: number | null;
  name: string;
  /** Minutes since midnight, Indian time */
  start: number;
  end: number;
  lateGrace: number;
  earlyGrace: number;
  breakMinutes: number;
}

export interface DayPlan {
  shift: PlanShift;
  isOff: boolean;
  /** The day was set in the shift roster */
  rostered: boolean;
  /** Hours for a full day once the approved partial day is taken off */
  fullDayMinutes: number;
  halfDayMinutes: number;
  graceMinutes: number;
  /** Full-day hours before anything is excused: overtime starts here */
  shiftFullMinutes: number;
  excusedLate: number;
  excusedEarly: number;
  excusedTotal: number;
}

export interface ExcusedPart {
  partial_kind: string;
  minutes: number;
}

export const clockMinutes = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
};
export const istMinutes = (d: Date) => {
  const t = new Date(d.getTime() + IST_MS);
  return t.getUTCHours() * 60 + t.getUTCMinutes();
};
export const atIst = (date: string, minutes: number) => new Date(Date.parse(`${date}T00:00:00+05:30`) + minutes * 60_000);
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export function eachDate(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export const hhmmOf = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** The shift of one day the way the web app shows it. */
export const viewShift = (p: DayPlan) => ({
  shift_id: p.shift.shiftId,
  shift_name: p.shift.name,
  start_time: hhmmOf(p.shift.start),
  end_time: hhmmOf(p.shift.end),
  late_arrival_grace_minutes: p.shift.lateGrace,
  early_exit_grace_minutes: p.shift.earlyGrace,
  break_minutes: p.shift.breakMinutes,
  full_day_hours: p.shiftFullMinutes / 60,
  half_day_hours: p.halfDayMinutes / 60,
});
export type ShiftView = ReturnType<typeof viewShift>;

export function toPlanShift(s: AttendanceShiftDto | null | undefined): PlanShift {
  return {
    shiftId: s?.shift_id ?? null,
    name: s?.shift_name ?? 'General Shift',
    start: clockMinutes(s?.start_time ?? '09:30'),
    end: clockMinutes(s?.end_time ?? '18:30'),
    lateGrace: s?.late_arrival_grace_minutes ?? 15,
    earlyGrace: s?.early_exit_grace_minutes ?? 15,
    breakMinutes: s?.break_duration_minutes ?? 60,
  };
}

export function buildPlan(i: {
  shift: PlanShift;
  hours: { full: number; half: number; grace: number };
  isOff: boolean;
  rostered: boolean;
  excused: ExcusedPart[];
}): DayPlan {
  const sum = (kind?: string) => i.excused.filter((e) => !kind || e.partial_kind === kind).reduce((n, e) => n + e.minutes, 0);
  const total = sum();
  return {
    shift: i.shift,
    isOff: i.isOff,
    rostered: i.rostered,
    // Never less than half a day: an excused hour or two must not turn an almost empty day into a full one
    fullDayMinutes: Math.max(Math.min(i.hours.half, i.hours.full), i.hours.full - total),
    halfDayMinutes: i.hours.half,
    graceMinutes: i.hours.grace,
    shiftFullMinutes: i.hours.full,
    excusedLate: sum('late_arrival'),
    excusedEarly: sum('early_leaving'),
    excusedTotal: total,
  };
}

/** Minutes after the (excused) start of the shift; 0 within the grace time. */
export function lateBy(checkInAt: Date, plan: DayPlan): number {
  const late = istMinutes(checkInAt) - (plan.shift.start + plan.excusedLate);
  return late > plan.shift.lateGrace ? late : 0;
}

/** Overtime of a finished day: everything on a day off, else what goes beyond the full-day hours. */
export function overtimeOf(workedMinutes: number, plan: DayPlan, isHoliday: boolean): number {
  return Math.max(0, workedMinutes - (plan.isOff || isHoliday ? 0 : plan.shiftFullMinutes));
}

export type DayPart = 'FULL_DAY' | 'FIRST_HALF' | 'SECOND_HALF';

/** The hours an on-duty day stands for. */
export function dutyWindow(date: string, plan: DayPlan, part: DayPart): { in: Date; out: Date } {
  const { start } = plan.shift;
  // A shift that ends after midnight is counted up to midnight: a day of attendance cannot cross into the next
  const end = plan.shift.end > start ? plan.shift.end : 1439;
  const mid = Math.round((start + end) / 2);
  return {
    in: atIst(date, part === 'SECOND_HALF' ? mid : start),
    out: atIst(date, part === 'FIRST_HALF' ? mid : end),
  };
}
