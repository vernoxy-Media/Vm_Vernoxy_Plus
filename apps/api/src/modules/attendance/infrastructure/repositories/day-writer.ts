import { Prisma } from '@prisma/client';
import { calculateCompletedDayMinutes, determineDayStatus } from '../../domain/services/attendance-calculations';
import type { DayPlan } from '../../domain/services/day-plan';

export type Tx = Prisma.TransactionClient;
/** The database is remote: several steps in a row can take longer than Prisma's default 5 seconds */
export const TX = { timeout: 20_000, maxWait: 10_000 };

export interface DayBreakInput {
  start: Date;
  end: Date;
  type: string | null;
  reason?: string | null;
}

export interface DaySnapshot {
  check_in: string | null;
  check_out: string | null;
  mode: string | null;
  status: string;
  worked_minutes: number;
  break_minutes: number;
  breaks: Array<{ start: string; end: string | null; type: string | null; reason: string | null }>;
}

export async function readDay(tx: Tx, empId: number, date: string) {
  return tx.attendance_days.findFirst({
    where: { emp_id: empId, work_date: new Date(date), deleted_at: null },
    include: { attendance_breaks: { where: { deleted_at: null }, orderBy: { started_at: 'asc' } } },
  });
}
export type DayRow = NonNullable<Awaited<ReturnType<typeof readDay>>>;

export const snapshot = (d: DayRow | null): DaySnapshot | null =>
  d && {
    check_in: d.check_in_at?.toISOString() ?? null,
    check_out: d.check_out_at?.toISOString() ?? null,
    mode: d.check_in_mode,
    status: d.day_status,
    worked_minutes: d.production_minutes,
    break_minutes: d.break_minutes,
    breaks: d.attendance_breaks.map((b) => ({ start: b.started_at.toISOString(), end: b.ended_at?.toISOString() ?? null, type: b.break_type, reason: b.reason })),
  };

/** One writer at a time for a person's day, whoever it is (a device, an administrator or an approval) */
export const lockDay = (tx: Tx, empId: number, date: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(${empId}::int, (${date}::date - '2000-01-01'::date)::int)`;

/** Replaces the punches and breaks of a day and works out its hours the way a clock-out does. */
export async function writeDay(
  tx: Tx,
  i: {
    empId: number;
    date: string;
    existing: DayRow | null;
    checkIn: Date;
    checkOut: Date | null;
    breaks: DayBreakInput[];
    plan: DayPlan;
    source: 'admin' | 'correction' | 'biometric' | 'web';
    by: number | null;
    note: string | null;
    mode?: string;
    /** An on-duty day counts at least this much */
    atLeastMinutes?: number;
  },
): Promise<void> {
  const inside = i.breaks
    .map((b) => ({ ...b, start: b.start < i.checkIn ? i.checkIn : b.start, end: i.checkOut && b.end > i.checkOut ? i.checkOut : b.end }))
    .filter((b) => b.end > b.start);
  const sums = i.checkOut
    ? calculateCompletedDayMinutes(i.checkIn, i.checkOut, inside.map((b) => ({ startedAt: b.start, endedAt: b.end, breakType: b.type })))
    : { productionMinutes: 0, breakMinutes: 0 };
  const worked = i.checkOut ? Math.max(sums.productionMinutes, i.atLeastMinutes ?? 0) : 0;
  const base = {
    check_in_at: i.checkIn,
    source: i.source,
    note: i.note,
    worked_on_non_working_day: i.plan.isOff,
    ...(i.mode ? { check_in_mode: i.mode } : {}),
  };

  // Opened first: the database accepts no break on a closed day
  const open = { ...base, check_out_at: null, break_minutes: 0, production_minutes: 0, day_status: 'incomplete' };
  let id = i.existing?.attendance_id;
  if (id) {
    await tx.attendance_days.update({ where: { attendance_id: id }, data: { ...open, updated_at: new Date(), updated_by: i.by } });
    await tx.attendance_breaks.updateMany({ where: { attendance_id: id, deleted_at: null }, data: { deleted_at: new Date(), deleted_by: i.by } });
  } else {
    id = (await tx.attendance_days.create({ data: { ...open, emp_id: i.empId, work_date: new Date(i.date), created_by: i.by } })).attendance_id;
  }
  for (const b of inside) {
    await tx.attendance_breaks.create({ data: { attendance_id: id, started_at: b.start, ended_at: b.end, break_type: b.type, reason: b.reason ?? null } });
  }
  if (i.checkOut) {
    await tx.attendance_days.update({
      where: { attendance_id: id },
      data: {
        check_out_at: i.checkOut,
        break_minutes: sums.breakMinutes,
        production_minutes: worked,
        day_status: determineDayStatus(i.checkOut, worked, i.plan.fullDayMinutes, i.plan.halfDayMinutes, i.plan.graceMinutes),
      },
    });
  }
}

export async function logEdit(tx: Tx, empId: number, date: string, by: number | null, reason: string, before: DaySnapshot | null): Promise<void> {
  const after = snapshot(await readDay(tx, empId, date));
  await tx.$executeRaw`
    INSERT INTO attendance_day_edits (emp_id, work_date, edited_by, reason, before_day, after_day)
    VALUES (${empId}, ${date}::date, ${by}, ${reason.slice(0, 300)}, ${JSON.stringify(before)}::jsonb, ${JSON.stringify(after)}::jsonb)`;
}

export async function closedPayrollMonth(tx: Tx, from: string, to: string): Promise<string | null> {
  const [row] = await tx.$queryRaw<Array<{ label: string }>>`
    SELECT TO_CHAR(start_date, 'FMMonth YYYY') AS label FROM payroll_runs
    WHERE status::text IN ('LOCKED', 'PAID') AND start_date <= ${to}::date AND end_date >= ${from}::date ORDER BY start_date LIMIT 1`;
  return row?.label ?? null;
}

/** Days of approved full-day leave in the range */
export async function fullLeaveDays(tx: Tx, empId: number, from: string, to: string): Promise<Map<string, string>> {
  const rows = await tx.$queryRaw<Array<{ d: string; name: string }>>`
    SELECT to_char(d.leave_date, 'YYYY-MM-DD') AS d, t.name FROM leave_request_days d
    JOIN leave_requests r ON r.request_id = d.request_id AND r.status IN ('APPROVED', 'CANCELLATION_REQUESTED')
    JOIN leave_types t ON t.leave_type_id = r.leave_type_id
    WHERE d.emp_id = ${empId} AND d.day_part = 'FULL_DAY' AND d.leave_date BETWEEN ${from}::date AND ${to}::date ORDER BY 1`;
  return new Map(rows.map((r) => [r.d, r.name]));
}
