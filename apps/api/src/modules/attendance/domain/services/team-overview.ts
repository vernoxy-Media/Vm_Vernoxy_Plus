/** Who is in, late, away or off today in a manager's team. Pure, so it can be tested. */
import type { TeamFinishedDay, TeamMemberDay } from '../ports/team-attendance.repository.port';
import { istDate } from './regularization-rules';

const IST_OFFSET_MIN = 330;

export type TeamState = 'working' | 'on_break' | 'done' | 'not_in' | 'on_leave' | 'weekly_off' | 'holiday';

export interface TeamShift {
  startMinutes: number;
  graceMinutes: number;
}

export interface TeamMemberView {
  emp_id: number;
  name: string;
  employee_code: string | null;
  designation: string | null;
  state: TeamState;
  check_in_at: string | null;
  check_out_at: string | null;
  check_in_mode: string | null;
  late_minutes: number;
  worked_minutes: number;
  leave_type: string | null;
  leave_part: string | null;
}

/** Minutes after the shift start, or 0 when the arrival is within the grace time. */
export function lateMinutes(checkInAt: Date, shift: TeamShift): number {
  const ist = new Date(checkInAt.getTime() + IST_OFFSET_MIN * 60000);
  const late = ist.getUTCHours() * 60 + ist.getUTCMinutes() - shift.startMinutes;
  return late > shift.graceMinutes ? late : 0;
}

/** Minutes since the check-in without the breaks, for somebody who is still in. */
export function workedSoFar(m: Pick<TeamMemberDay, 'checkInAt' | 'breakMinutes'>, now: Date): number {
  if (!m.checkInAt) return 0;
  return Math.max(0, Math.floor((now.getTime() - m.checkInAt.getTime()) / 60000) - m.breakMinutes);
}

export function viewMember(
  m: TeamMemberDay,
  shift: TeamShift,
  day: { isWeeklyOff: boolean; isHoliday: boolean },
  now: Date,
): TeamMemberView {
  const fullLeave = m.leavePart === 'FULL_DAY';
  let state: TeamState;
  if (fullLeave) state = 'on_leave';
  else if (m.checkInAt) state = m.checkOutAt ? 'done' : m.onBreak ? 'on_break' : 'working';
  else if (day.isHoliday) state = 'holiday';
  else if (day.isWeeklyOff) state = 'weekly_off';
  else state = 'not_in';

  // Someone on leave for the first half, or in on a day off, cannot be late
  const canBeLate = m.checkInMode !== 'On Duty' && !fullLeave && m.leavePart !== 'FIRST_HALF' && !day.isHoliday && !day.isWeeklyOff;
  return {
    emp_id: m.empId,
    name: m.name,
    employee_code: m.employeeCode,
    designation: m.designation,
    state,
    check_in_at: m.checkInAt?.toISOString() ?? null,
    check_out_at: m.checkOutAt?.toISOString() ?? null,
    check_in_mode: m.checkInAt ? m.checkInMode : null,
    late_minutes: m.checkInAt && canBeLate ? lateMinutes(m.checkInAt, shift) : 0,
    worked_minutes: m.checkOutAt ? m.productionMinutes : workedSoFar(m, now),
    leave_type: m.leaveType,
    leave_part: m.leavePart,
  };
}

export function teamAverages(days: TeamFinishedDay[], shiftOf: (empId: number, date: string) => TeamShift): { avg_minutes: number; on_time_pct: number | null } {
  if (days.length === 0) return { avg_minutes: 0, on_time_pct: null };
  const total = days.reduce((a, d) => a + d.productionMinutes, 0);
  const onTime = days.filter((d) => lateMinutes(d.checkInAt, shiftOf(d.empId, istDate(d.checkInAt))) === 0).length;
  return { avg_minutes: Math.round(total / days.length), on_time_pct: Math.round((onTime / days.length) * 100) };
}

export type StatsPeriod = 'week' | 'last_week' | 'month' | 'last_30';

/** Sunday starts the week. Today is not finished, so a period that starts today is still empty. */
export function statsPeriods(now: Date): Record<StatsPeriod, { from: string; to: string }> {
  const today = istDate(now);
  const back = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  return {
    week: { from: back(dow), to: back(1) },
    last_week: { from: back(dow + 7), to: back(dow + 1) },
    month: { from: `${today.slice(0, 7)}-01`, to: back(1) },
    last_30: last30Days(now),
  };
}

/** The 30 days that end yesterday: today is not finished yet. */
export function last30Days(now: Date): { from: string; to: string } {
  const day = 24 * 60 * 60 * 1000;
  return { from: istDate(new Date(now.getTime() - 30 * day)), to: istDate(new Date(now.getTime() - day)) };
}
