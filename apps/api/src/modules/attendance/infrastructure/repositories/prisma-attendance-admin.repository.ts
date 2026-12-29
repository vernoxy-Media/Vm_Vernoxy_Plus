import { createHash, randomBytes } from 'crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { AttendanceDomainError, AttendanceNotFoundError } from '../../domain/errors/attendance.errors';
import type {
  AttendanceAdminRepository, DayEditInput, DevicePunchInput, DeviceRow, ImportResult, OfficeInput, OfficeRow, PenaltyRow, RosterRow,
} from '../../domain/ports/attendance-admin.repository.port';
import { penaltyDays, type AttendanceRules, type LateDay } from '../../domain/services/attendance-rules';
import { addDays, atIst, eachDate, lateBy } from '../../domain/services/day-plan';
import { dayFromPunches } from '../../domain/services/device-punches';
import { istDate } from '../../domain/services/regularization-rules';
import { TX, closedPayrollMonth, fullLeaveDays, lockDay, logEdit, readDay, snapshot, writeDay, type DayBreakInput } from './day-writer';
import { PrismaDayPlanRepository } from './prisma-day-plan.repository';

const fail = (code: string, message: string, status = 422): never => {
  throw new AttendanceDomainError(code, message, status);
};
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const hashKey = (key: string) => createHash('sha256').update(key).digest('hex');
const DEVICE_GAP = 'Biometric device';
const lastDay = (month: string) => addDays(`${addDays(`${month}-01`, 31).slice(0, 7)}-01`, -1);

@Injectable()
export class PrismaAttendanceAdminRepository implements AttendanceAdminRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PrismaDayPlanRepository,
  ) {}

  // ------------------------------------------------------------- roster

  async roster(q: { from: string; to: string; managerId?: number; departmentId?: number; search?: string }): Promise<RosterRow[]> {
    const w = [Prisma.sql`e.deleted_at IS NULL AND e.status = 'Active'`];
    if (q.managerId) w.push(Prisma.sql`e.reporting_manager = ${q.managerId} AND e.emp_id <> ${q.managerId}`);
    if (q.departmentId) w.push(Prisma.sql`e.dep_id = ${q.departmentId}`);
    if (q.search?.trim()) {
      const like = `%${q.search.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      w.push(Prisma.sql`(e.name ILIKE ${like} OR e.employee_code ILIKE ${like})`);
    }
    const people = await this.prisma.$queryRaw<Array<{ emp_id: number; name: string; employee_code: string | null; department: string | null }>>`
      SELECT e.emp_id, e.name, e.employee_code, d.name AS department FROM employees e LEFT JOIN departments d ON d.dep_id = e.dep_id
      WHERE ${Prisma.join(w, ' AND ')} ORDER BY e.name`;
    if (!people.length) return [];
    const ids = people.map((p) => p.emp_id);
    const [look, leaves] = await Promise.all([
      this.plans.load(ids, q.from, q.to),
      this.prisma.$queryRaw<Array<{ emp_id: number; d: string; name: string }>>`
        SELECT d.emp_id, to_char(d.leave_date, 'YYYY-MM-DD') AS d, t.name FROM leave_request_days d
        JOIN leave_requests r ON r.request_id = d.request_id AND r.status IN ('APPROVED', 'CANCELLATION_REQUESTED')
        JOIN leave_types t ON t.leave_type_id = r.leave_type_id
        WHERE d.leave_date BETWEEN ${q.from}::date AND ${q.to}::date AND d.day_part = 'FULL_DAY' AND d.emp_id IN (${Prisma.join(ids)})`,
    ]);
    const leaveOf = new Map(leaves.map((l) => [`${l.emp_id}|${l.d}`, l.name]));
    const dates = eachDate(q.from, q.to);
    return people.map((p) => ({
      ...p,
      days: dates.map((date) => {
        const plan = look.plan(p.emp_id, date);
        return {
          date,
          shift_id: plan.isOff ? null : plan.shift.shiftId,
          shift_name: plan.isOff ? 'Week off' : plan.shift.name,
          start: plan.isOff ? null : hhmm(plan.shift.start),
          end: plan.isOff ? null : hhmm(plan.shift.end),
          is_off: plan.isOff,
          rostered: plan.rostered,
          holiday: look.holiday(date),
          leave: leaveOf.get(`${p.emp_id}|${date}`) ?? null,
        };
      }),
    }));
  }

  async reportsTo(managerId: number, empIds: number[]): Promise<boolean> {
    const n = await this.prisma.employees.count({ where: { emp_id: { in: empIds, not: managerId }, reporting_manager: managerId, deleted_at: null } });
    return n === new Set(empIds).size;
  }

  async saveRoster(empIds: number[], dates: string[], shiftId: number | 'off' | 'usual', by: number): Promise<number> {
    const today = istDate(new Date());
    if (dates.some((d) => d < today)) fail('PAST_DAY', 'The roster can be changed from today onwards. Past days stay as they were worked.');
    if (typeof shiftId === 'number' && !(await this.prisma.attendance_shifts.count({ where: { shift_id: shiftId, deleted_at: null, is_active: true } }))) {
      fail('UNKNOWN_SHIFT', 'This shift no longer exists. Please reload the page.');
    }
    const active = await this.prisma.employees.count({ where: { emp_id: { in: empIds }, deleted_at: null, status: 'Active' } });
    if (active !== new Set(empIds).size) fail('UNKNOWN_EMPLOYEE', 'One of these employees is no longer active. Please reload the page.');
    const days = dates.map((d) => new Date(d));
    if (shiftId === 'usual') {
      return this.prisma.$executeRaw`DELETE FROM attendance_shift_roster WHERE emp_id IN (${Prisma.join(empIds)}) AND work_date IN (${Prisma.join(days.map((d) => Prisma.sql`${d}::date`))})`;
    }
    const shift = shiftId === 'off' ? null : shiftId;
    const rows = [...new Set(empIds)].flatMap((e) => dates.map((d) => Prisma.sql`(${e}::int, ${d}::date, ${shift}::int, ${by}::int)`));
    return this.prisma.$executeRaw`
      INSERT INTO attendance_shift_roster (emp_id, work_date, shift_id, updated_by) VALUES ${Prisma.join(rows)}
      ON CONFLICT (emp_id, work_date) DO UPDATE SET shift_id = EXCLUDED.shift_id, updated_by = EXCLUDED.updated_by, updated_at = clock_timestamp()`;
  }

  // ------------------------------------------------------------- one day

  async dayForEdit(empId: number, date: string) {
    const [day, look, closed, leave, edits] = await Promise.all([
      readDay(this.prisma, empId, date),
      this.plans.load([empId], date, date),
      closedPayrollMonth(this.prisma, date, date),
      fullLeaveDays(this.prisma, empId, date, date),
      this.prisma.$queryRaw<any[]>`
        SELECT x.edit_id, x.reason, x.before_day, x.after_day, x.created_at, e.name AS edited_by FROM attendance_day_edits x
        LEFT JOIN employees e ON e.emp_id = x.edited_by WHERE x.emp_id = ${empId} AND x.work_date = ${date}::date ORDER BY x.edit_id DESC LIMIT 20`,
    ]);
    const plan = look.plan(empId, date);
    return {
      day: snapshot(day),
      shift: { name: plan.shift.name, start: hhmm(plan.shift.start), end: hhmm(plan.shift.end) },
      full_day_minutes: plan.fullDayMinutes,
      half_day_minutes: plan.halfDayMinutes,
      grace_minutes: plan.graceMinutes,
      is_off: plan.isOff,
      holiday: look.holiday(date),
      /** Why the day cannot be changed, or null */
      blocked: closed ? `Payroll for ${closed} is locked. Unlock it to change this day.` : leave.size ? `Approved leave (${leave.get(date)}). Cancel the leave to change this day.` : null,
      edits,
    };
  }

  async editDay(i: DayEditInput): Promise<void> {
    const today = istDate(new Date());
    if (i.date > today) fail('FUTURE_DAY', 'A day that has not come yet cannot be edited.');
    const nowMin = (Date.now() - atIst(today, 0).getTime()) / 60_000;
    if (i.checkIn === null) {
      if (i.checkOut !== null || i.breaks.length) fail('CHECK_IN_REQUIRED', 'Enter the check-in time.');
    } else {
      if (i.checkOut !== null && i.checkOut <= i.checkIn) fail('OUT_BEFORE_IN', 'The check-out must be later than the check-in.');
      if (i.checkOut === null && i.date < today) fail('CHECK_OUT_REQUIRED', 'Enter the check-out time: this day is over.');
      if (i.date === today && Math.max(i.checkIn, i.checkOut ?? 0) > nowMin) fail('FUTURE_TIME', 'This time has not come yet.');
      const list = [...i.breaks].sort((a, b) => a.start - b.start);
      list.forEach((b, n) => {
        if (b.end <= b.start) fail('BREAK_RANGE', 'A break must end after it starts.');
        if (b.start < i.checkIn! || b.end > (i.checkOut ?? nowMin)) fail('BREAK_OUTSIDE', 'Every break must be between the check-in and the check-out.');
        if (n && b.start < list[n - 1].end) fail('BREAK_OVERLAP', 'Two breaks overlap.');
      });
    }
    const look = await this.plans.load([i.empId], i.date, i.date);
    await this.prisma.$transaction(async (tx) => {
      const emp = await tx.employees.count({ where: { emp_id: i.empId, deleted_at: null } });
      if (!emp) throw new AttendanceNotFoundError('Employee not found');
      await lockDay(tx, i.empId, i.date);
      const closed = await closedPayrollMonth(tx, i.date, i.date);
      if (closed) fail('PAYROLL_LOCKED', `Payroll for ${closed} is locked, so this day can no longer change. Unlock it first.`, 409);
      const leave = await fullLeaveDays(tx, i.empId, i.date, i.date);
      if (leave.size) fail('ON_LEAVE', `This day is approved leave (${leave.get(i.date)}). Cancel the leave first.`, 409);
      const day = await readDay(tx, i.empId, i.date);
      const before = snapshot(day);
      if (i.checkIn === null) {
        if (!day) fail('NOTHING_TO_CLEAR', 'There are no punches on this day.');
        await tx.attendance_days.update({ where: { attendance_id: day!.attendance_id }, data: { deleted_at: new Date(), deleted_by: i.by } });
      } else {
        await writeDay(tx, {
          empId: i.empId, date: i.date, existing: day, plan: look.plan(i.empId, i.date), source: 'admin', by: i.by, note: i.reason.slice(0, 500),
          checkIn: atIst(i.date, i.checkIn), checkOut: i.checkOut === null ? null : atIst(i.date, i.checkOut),
          breaks: i.breaks.map((b) => ({ start: atIst(i.date, b.start), end: atIst(i.date, b.end), type: b.type || 'Other Break' })),
          mode: i.mode ?? undefined,
        });
      }
      await logEdit(tx, i.empId, i.date, i.by, i.reason, before);
    }, TX);
  }

  // ------------------------------------------------------------- penalties

  async penalties(month: string, empId?: number): Promise<PenaltyRow[]> {
    return this.prisma.$queryRaw<PenaltyRow[]>`
      SELECT p.penalty_id, p.emp_id, e.name, e.employee_code, d.name AS department, to_char(p.work_date, 'YYYY-MM-DD') AS work_date, p.late_minutes,
             p.days::float8 AS days, p.affects_pay, p.status, p.waive_reason, w.name AS waived_by_name
      FROM attendance_penalties p JOIN employees e ON e.emp_id = p.emp_id
      LEFT JOIN departments d ON d.dep_id = e.dep_id LEFT JOIN employees w ON w.emp_id = p.waived_by
      WHERE p.work_date BETWEEN ${`${month}-01`}::date AND ${lastDay(month)}::date AND (${empId ?? null}::int IS NULL OR p.emp_id = ${empId ?? null}::int)
      ORDER BY p.work_date DESC, e.name`;
  }

  /** Works the month out again from the punches: a corrected day loses its penalty, a waived one stays waived. */
  async runPenalties(month: string, rules: AttendanceRules) {
    const from = `${month}-01`;
    const yesterday = addDays(istDate(new Date()), -1);
    const to = lastDay(month) < yesterday ? lastDay(month) : yesterday;
    const none = { added: [], removed: 0 };
    if (from > to || (await closedPayrollMonth(this.prisma, from, to))) return none;
    const days = await this.prisma.$queryRaw<Array<{ emp_id: number; d: string; check_in_at: Date }>>`
      SELECT a.emp_id, to_char(a.work_date, 'YYYY-MM-DD') AS d, a.check_in_at FROM attendance_days a
      JOIN employees e ON e.emp_id = a.emp_id AND e.deleted_at IS NULL AND e.status = 'Active'
      WHERE a.deleted_at IS NULL AND a.day_status <> 'leave' AND a.check_in_mode <> 'On Duty' AND a.work_date BETWEEN ${from}::date AND ${to}::date
        AND NOT EXISTS (SELECT 1 FROM leave_request_days l JOIN leave_requests r ON r.request_id = l.request_id AND r.status IN ('APPROVED', 'CANCELLATION_REQUESTED')
                        WHERE l.emp_id = a.emp_id AND l.leave_date = a.work_date AND l.day_part IN ('FULL_DAY', 'FIRST_HALF'))`;
    const look = await this.plans.load([...new Set(days.map((x) => x.emp_id))], from, to);
    const lates = new Map<number, LateDay[]>();
    for (const x of days) {
      const plan = look.plan(x.emp_id, x.d);
      if (plan.isOff || look.holiday(x.d)) continue;
      const late = lateBy(x.check_in_at, plan);
      if (late > 0) lates.set(x.emp_id, [...(lates.get(x.emp_id) ?? []), { date: x.d, lateMinutes: late }]);
    }
    const due = [...lates].flatMap(([emp_id, list]) => penaltyDays(list, rules.penalty).map((l) => ({ emp_id, ...l })));

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(7303, ${Number(month.replace('-', ''))}::int)`;
      const have = await tx.$queryRaw<Array<{ penalty_id: number; emp_id: number; d: string; status: string }>>`
        SELECT penalty_id, emp_id, to_char(work_date, 'YYYY-MM-DD') AS d, status FROM attendance_penalties WHERE work_date BETWEEN ${from}::date AND ${lastDay(month)}::date`;
      const key = (e: number, d: string) => `${e}|${d}`;
      const wanted = new Set(due.map((x) => key(x.emp_id, x.date)));
      const known = new Set(have.map((h) => key(h.emp_id, h.d)));
      const gone = have.filter((h) => h.status === 'active' && !wanted.has(key(h.emp_id, h.d))).map((h) => h.penalty_id);
      if (gone.length) await tx.$executeRaw`DELETE FROM attendance_penalties WHERE penalty_id IN (${Prisma.join(gone)})`;
      const fresh = due.filter((x) => !known.has(key(x.emp_id, x.date)));
      if (due.length) {
        await tx.$executeRaw`
          INSERT INTO attendance_penalties (emp_id, work_date, late_minutes, days, affects_pay)
          SELECT u.emp_id, u.d, u.late, ${rules.penalty.days}, ${rules.penalty.affects_pay}
          FROM unnest(${due.map((x) => x.emp_id)}::int[], ${due.map((x) => x.date)}::date[], ${due.map((x) => x.lateMinutes)}::int[]) AS u(emp_id, d, late)
          ON CONFLICT (emp_id, work_date) DO UPDATE SET late_minutes = EXCLUDED.late_minutes, days = EXCLUDED.days, affects_pay = EXCLUDED.affects_pay
          WHERE attendance_penalties.status = 'active'`;
      }
      return { added: fresh.map((x) => ({ emp_id: x.emp_id, work_date: x.date, days: rules.penalty.days as number })), removed: gone.length };
    }, { timeout: 60_000, maxWait: 10_000 });
  }

  async waivePenalty(id: number, by: number, reason: string): Promise<PenaltyRow> {
    const [p] = await this.prisma.$queryRaw<Array<{ emp_id: number; d: string; status: string }>>`
      SELECT emp_id, to_char(work_date, 'YYYY-MM-DD') AS d, status FROM attendance_penalties WHERE penalty_id = ${id}`;
    if (!p) throw new AttendanceNotFoundError('This penalty was not found. It may have been taken back after a correction.');
    if (p.status === 'waived') fail('INVALID_STATE', 'This penalty is already waived.', 409);
    if (p.emp_id === by) fail('SELF_APPROVAL_FORBIDDEN', 'You cannot waive your own penalty.', 400);
    const closed = await closedPayrollMonth(this.prisma, p.d, p.d);
    if (closed) fail('PAYROLL_LOCKED', `Payroll for ${closed} is locked. Unlock it first.`, 409);
    await this.prisma.$executeRaw`
      UPDATE attendance_penalties SET status = 'waived', waived_by = ${by}, waived_at = clock_timestamp(), waive_reason = ${reason} WHERE penalty_id = ${id} AND status = 'active'`;
    return (await this.penalties(p.d.slice(0, 7), p.emp_id)).find((x) => x.penalty_id === id)!;
  }

  // ------------------------------------------------------------- offices

  offices(): Promise<OfficeRow[]> {
    return this.prisma.$queryRaw<OfficeRow[]>`
      SELECT location_id, name, address, latitude, longitude, radius_m, is_active FROM attendance_locations WHERE deleted_at IS NULL ORDER BY name`;
  }

  async saveOffice(id: number | null, o: OfficeInput, by: number): Promise<OfficeRow> {
    const [row] = id
      ? await this.prisma.$queryRaw<OfficeRow[]>`
          UPDATE attendance_locations SET name = ${o.name}, address = ${o.address}, latitude = ${o.latitude}, longitude = ${o.longitude}, radius_m = ${o.radius_m},
                 is_active = ${o.is_active}, updated_at = clock_timestamp()
          WHERE location_id = ${id} AND deleted_at IS NULL RETURNING location_id, name, address, latitude, longitude, radius_m, is_active`
      : await this.prisma.$queryRaw<OfficeRow[]>`
          INSERT INTO attendance_locations (name, address, latitude, longitude, radius_m, is_active, created_by)
          VALUES (${o.name}, ${o.address}, ${o.latitude}, ${o.longitude}, ${o.radius_m}, ${o.is_active}, ${by})
          RETURNING location_id, name, address, latitude, longitude, radius_m, is_active`;
    if (!row) throw new AttendanceNotFoundError('This office was not found.');
    return row;
  }

  async removeOffice(id: number): Promise<void> {
    await this.prisma.$executeRaw`UPDATE attendance_locations SET deleted_at = clock_timestamp(), is_active = false WHERE location_id = ${id}`;
  }

  // ------------------------------------------------------------- biometric devices

  async devices(): Promise<DeviceRow[]> {
    const rows = await this.prisma.$queryRaw<any[]>`
      SELECT d.device_id, d.name, d.location_id, l.name AS location_name, d.key_hint, d.is_active, d.last_seen_at,
             (SELECT count(*)::int FROM attendance_device_punches p WHERE p.device_id = d.device_id AND p.work_date = (now() AT TIME ZONE 'Asia/Kolkata')::date) AS punches_today
      FROM attendance_devices d LEFT JOIN attendance_locations l ON l.location_id = d.location_id WHERE d.deleted_at IS NULL ORDER BY d.name`;
    return rows.map((r) => ({ ...r, last_seen_at: r.last_seen_at?.toISOString() ?? null }));
  }

  private makeKey() {
    const key = `att_${randomBytes(24).toString('hex')}`;
    return { key, hash: hashKey(key), hint: key.slice(-4) };
  }

  async addDevice(name: string, locationId: number | null, by: number) {
    const k = this.makeKey();
    const [row] = await this.prisma.$queryRaw<Array<{ device_id: number }>>`
      INSERT INTO attendance_devices (name, location_id, key_hash, key_hint, created_by) VALUES (${name}, ${locationId}, ${k.hash}, ${k.hint}, ${by}) RETURNING device_id`;
    return { device_id: row.device_id, key: k.key };
  }

  async newDeviceKey(id: number) {
    const k = this.makeKey();
    const n = await this.prisma.$executeRaw`UPDATE attendance_devices SET key_hash = ${k.hash}, key_hint = ${k.hint} WHERE device_id = ${id} AND deleted_at IS NULL`;
    if (!n) throw new AttendanceNotFoundError('This device was not found.');
    return { device_id: id, key: k.key };
  }

  async updateDevice(id: number, d: { name?: string; location_id?: number | null; is_active?: boolean }): Promise<void> {
    const n = await this.prisma.$executeRaw`
      UPDATE attendance_devices SET name = COALESCE(${d.name ?? null}, name), is_active = COALESCE(${d.is_active ?? null}::boolean, is_active),
             location_id = CASE WHEN ${d.location_id !== undefined} THEN ${d.location_id ?? null}::int ELSE location_id END
      WHERE device_id = ${id} AND deleted_at IS NULL`;
    if (!n) throw new AttendanceNotFoundError('This device was not found.');
  }

  async removeDevice(id: number): Promise<void> {
    await this.prisma.$executeRaw`UPDATE attendance_devices SET deleted_at = clock_timestamp(), is_active = false WHERE device_id = ${id}`;
  }

  async deviceByKey(key: string): Promise<number | null> {
    const [row] = await this.prisma.$queryRaw<Array<{ device_id: number }>>`
      UPDATE attendance_devices SET last_seen_at = clock_timestamp() WHERE key_hash = ${hashKey(key)} AND is_active AND deleted_at IS NULL RETURNING device_id`;
    return row?.device_id ?? null;
  }

  async importPunches(deviceId: number | null, list: DevicePunchInput[]): Promise<ImportResult> {
    const result: ImportResult = { received: list.length, duplicates: 0, applied: 0, kept: 0, unmatched: [] };
    if (!list.length) return result;
    const codes = [...new Set(list.map((p) => p.code))];
    const people = await this.prisma.$queryRaw<Array<{ code: string; emp_id: number }>>`
      SELECT c.device_code AS code, c.emp_id FROM attendance_device_codes c WHERE c.device_code IN (${Prisma.join(codes)})
      UNION ALL
      SELECT e.employee_code, e.emp_id FROM employees e WHERE e.employee_code IN (${Prisma.join(codes)}) AND e.deleted_at IS NULL`;
    // A code given on purpose wins over an equal employee code (it comes first in the list)
    const empOf = new Map<string, number>();
    for (const p of people) if (!empOf.has(p.code)) empOf.set(p.code, p.emp_id);

    const touched = new Map<string, { empId: number; date: string; n: number }>();
    for (let i = 0; i < list.length; i += 500) {
      const part = list.slice(i, i + 500);
      const rows = part.map((p) => Prisma.sql`(${deviceId}::int, ${p.code}, ${p.at}, ${istDate(p.at)}::date, ${empOf.get(p.code) ?? null}::int)`);
      const saved = await this.prisma.$queryRaw<Array<{ emp_id: number | null; d: string; device_code: string }>>`
        INSERT INTO attendance_device_punches (device_id, device_code, punched_at, work_date, emp_id) VALUES ${Prisma.join(rows)}
        ON CONFLICT (device_code, punched_at) DO NOTHING RETURNING emp_id, to_char(work_date, 'YYYY-MM-DD') AS d, device_code`;
      result.duplicates += part.length - saved.length;
      for (const s of saved) {
        if (!s.emp_id) {
          if (!result.unmatched.includes(s.device_code)) result.unmatched.push(s.device_code);
          continue;
        }
        const k = `${s.emp_id}|${s.d}`;
        touched.set(k, { empId: s.emp_id, date: s.d, n: (touched.get(k)?.n ?? 0) + 1 });
      }
    }
    for (const t of touched.values()) {
      if (await this.applyDevicePunches(t.empId, t.date)) result.applied += t.n;
      else result.kept += t.n;
    }
    return result;
  }

  /** Builds the day from every punch the devices sent for it. False when the day has to stay as it is. */
  private async applyDevicePunches(empId: number, date: string): Promise<boolean> {
    const look = await this.plans.load([empId], date, date);
    return this.prisma.$transaction(async (tx) => {
      await lockDay(tx, empId, date);
      const day = await readDay(tx, empId, date);
      const active = await tx.employees.count({ where: { emp_id: empId, status: 'Active', deleted_at: null } });
      const why = !active
        ? 'The employee is not active'
        : day?.source === 'admin' || day?.source === 'correction' || day?.is_regularized
          ? 'The day was corrected by hand'
          : (await closedPayrollMonth(tx, date, date))
            ? 'Payroll is locked'
            : (await fullLeaveDays(tx, empId, date, date)).size
              ? 'Approved leave'
              : null;
      if (why) {
        await tx.$executeRaw`UPDATE attendance_device_punches SET status = 'kept', note = ${why} WHERE emp_id = ${empId} AND work_date = ${date}::date AND status = 'unmatched'`;
        return false;
      }
      const punches = await tx.$queryRaw<Array<{ punched_at: Date }>>`
        SELECT punched_at FROM attendance_device_punches WHERE emp_id = ${empId} AND work_date = ${date}::date ORDER BY punched_at`;
      const seen = dayFromPunches(punches.map((p) => p.punched_at))!;
      const last = punches[punches.length - 1].punched_at;

      // The web and the device can both be used: the earliest in and the latest out count
      const webOut = day?.check_out_at && day.check_out_at > last ? day.check_out_at : null;
      const checkIn = day && day.check_in_at < seen.checkIn ? day.check_in_at : seen.checkIn;
      const checkOut = webOut ?? (seen.checkOut && seen.checkOut > checkIn ? seen.checkOut : null);
      const own: DayBreakInput[] = (day?.attendance_breaks ?? [])
        .filter((b) => b.reason !== DEVICE_GAP && (b.ended_at || checkOut))
        .map((b) => ({ start: b.started_at, end: b.ended_at ?? checkOut!, type: b.break_type, reason: b.reason }));
      const gaps = seen.gaps.filter((g) => !own.some((b) => b.start < g.end && b.end > g.start)).map((g) => ({ ...g, type: 'Clocked out', reason: DEVICE_GAP }));
      await writeDay(tx, {
        empId, date, existing: day, plan: look.plan(empId, date), source: 'biometric', by: null, note: day?.note ?? null, checkIn, checkOut, breaks: [...own, ...gaps],
      });
      await tx.$executeRaw`UPDATE attendance_device_punches SET status = 'applied', note = NULL WHERE emp_id = ${empId} AND work_date = ${date}::date`;
      return true;
    }, TX);
  }

  async recentPunches() {
    return this.prisma.$queryRaw<unknown[]>`
      SELECT p.punch_id::int AS punch_id, p.device_code, p.punched_at, p.status, p.note, e.name AS employee_name, d.name AS device_name
      FROM attendance_device_punches p LEFT JOIN employees e ON e.emp_id = p.emp_id LEFT JOIN attendance_devices d ON d.device_id = p.device_id
      ORDER BY p.punch_id DESC LIMIT 100`;
  }

  async deviceCodes() {
    return this.prisma.$queryRaw<Array<{ emp_id: number; name: string; employee_code: string | null; device_code: string | null }>>`
      SELECT e.emp_id, e.name, e.employee_code, c.device_code FROM employees e LEFT JOIN attendance_device_codes c ON c.emp_id = e.emp_id
      WHERE e.deleted_at IS NULL AND e.status = 'Active' ORDER BY e.name`;
  }

  /** Links a device code to a person and applies the punches that were waiting for it; returns how many. */
  async setDeviceCode(empId: number, code: string | null): Promise<number> {
    if (!code) {
      await this.prisma.$executeRaw`DELETE FROM attendance_device_codes WHERE emp_id = ${empId}`;
      return 0;
    }
    const [taken] = await this.prisma.$queryRaw<Array<{ name: string }>>`
      SELECT e.name FROM employees e LEFT JOIN attendance_device_codes c ON c.emp_id = e.emp_id
      WHERE e.emp_id <> ${empId} AND e.deleted_at IS NULL AND (c.device_code = ${code} OR e.employee_code = ${code}) LIMIT 1`;
    if (taken) fail('CODE_TAKEN', `This code already belongs to ${taken.name}.`, 409);
    await this.prisma.$executeRaw`
      INSERT INTO attendance_device_codes (emp_id, device_code) VALUES (${empId}, ${code}) ON CONFLICT (emp_id) DO UPDATE SET device_code = EXCLUDED.device_code`;
    const waiting = await this.prisma.$queryRaw<Array<{ d: string }>>`
      UPDATE attendance_device_punches SET emp_id = ${empId} WHERE device_code = ${code} AND emp_id IS NULL RETURNING to_char(work_date, 'YYYY-MM-DD') AS d`;
    for (const d of new Set(waiting.map((w) => w.d))) await this.applyDevicePunches(empId, d);
    return waiting.length;
  }
}
