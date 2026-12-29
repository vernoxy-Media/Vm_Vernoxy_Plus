import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { AttendanceDomainError, AttendanceNotFoundError } from '../../domain/errors/attendance.errors';
import type { OvertimeDay, WorkRequest, WorkRequestFilter, WorkRequestRepository } from '../../domain/ports/work-request.repository.port';
import { ATTENDANCE_RULES_KEY, parseRules, type AttendanceRules, type OfficePoint, type RequestKind } from '../../domain/services/attendance-rules';
import { addDays, dutyWindow, eachDate, overtimeOf, type DayPart } from '../../domain/services/day-plan';
import { planApprovalLevels } from '../../domain/services/regularization-policy';
import { istDate } from '../../domain/services/regularization-rules';
import {
  KIND_LABEL, MODE_OF_KIND, PLACE_KINDS, checkMonthlyLimit, checkRequest, findClash, sayMinutes, type NewWorkRequest, type OpenRequest,
} from '../../domain/services/work-request-rules';
import { TX, closedPayrollMonth, fullLeaveDays, lockDay, logEdit, readDay, snapshot, writeDay, type Tx } from './day-writer';
import { PrismaAppSettingsRepository } from './prisma-app-settings.repository';
import { PrismaDayPlanRepository } from './prisma-day-plan.repository';

const fail = (p: { code: string; message: string }, status = 422): never => {
  throw new AttendanceDomainError(p.code, p.message, status);
};

@Injectable()
export class PrismaWorkRequestRepository implements WorkRequestRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: PrismaAppSettingsRepository,
    private readonly plans: PrismaDayPlanRepository,
  ) {}

  async getRules(): Promise<AttendanceRules> {
    return parseRules(await this.settings.getSetting(ATTENDANCE_RULES_KEY));
  }

  saveRules(rules: AttendanceRules, by: number): Promise<void> {
    return this.settings.setSetting(ATTENDANCE_RULES_KEY, JSON.stringify(rules), by);
  }

  // -------------------------------------------------------------- reading

  private async query(where: Prisma.Sql, limit = 500): Promise<WorkRequest[]> {
    const rows = await this.prisma.$queryRaw<any[]>`
      SELECT q.request_id, q.request_no, q.emp_id, e.name AS employee_name, e.employee_code, d.name AS department, q.kind,
             to_char(q.from_date, 'YYYY-MM-DD') AS from_date, to_char(q.to_date, 'YYYY-MM-DD') AS to_date, q.day_part, q.partial_kind,
             to_char(q.start_time, 'HH24:MI') AS start_time, q.minutes, q.place, q.reason, q.status, q.decision_note, q.created_at,
             (SELECT json_agg(json_build_object('level', a.level, 'level_name', a.level_name, 'approver_id', a.approver_id, 'approver_name', m.name,
                       'action', a.action, 'comment', a.comment, 'action_at', a.action_at) ORDER BY a.level)
                FROM attendance_request_approvals a LEFT JOIN employees m ON m.emp_id = a.approver_id WHERE a.request_id = q.request_id) AS steps
      FROM attendance_requests q
      JOIN employees e ON e.emp_id = q.emp_id
      LEFT JOIN departments d ON d.dep_id = e.dep_id
      WHERE ${where}
      ORDER BY q.request_id DESC LIMIT ${limit}`;
    return rows.map((r) => {
      const steps = r.steps ?? [];
      const next = r.status === 'pending' ? steps.find((s: any) => s.action === 'pending') : null;
      return { ...r, created_at: r.created_at.toISOString(), steps, pending_with: next ? next.approver_name ?? next.level_name : null };
    });
  }

  list(f: WorkRequestFilter): Promise<WorkRequest[]> {
    const w: Prisma.Sql[] = [Prisma.sql`true`];
    if (f.empId) w.push(Prisma.sql`q.emp_id = ${f.empId}`);
    if (f.approverId && !f.isAdmin) {
      w.push(Prisma.sql`(e.reporting_manager = ${f.approverId} OR EXISTS (SELECT 1 FROM attendance_request_approvals x WHERE x.request_id = q.request_id AND x.approver_id = ${f.approverId}))`);
    }
    if (f.status) w.push(Prisma.sql`q.status = ${f.status}`);
    if (f.kind) w.push(Prisma.sql`q.kind = ${f.kind}`);
    if (f.from) w.push(Prisma.sql`q.to_date >= ${f.from}::date`);
    if (f.to) w.push(Prisma.sql`q.from_date <= ${f.to}::date`);
    if (f.search?.trim()) {
      const like = `%${f.search.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      w.push(Prisma.sql`(e.name ILIKE ${like} OR e.employee_code ILIKE ${like} OR q.request_no ILIKE ${like})`);
    }
    return this.query(Prisma.join(w, ' AND '));
  }

  async find(id: number): Promise<WorkRequest | null> {
    return (await this.query(Prisma.sql`q.request_id = ${id}`, 1))[0] ?? null;
  }

  async approvedPlace(empId: number, date: string): Promise<RequestKind | null> {
    const [row] = await this.prisma.$queryRaw<Array<{ kind: RequestKind }>>`
      SELECT kind FROM attendance_requests
      WHERE emp_id = ${empId} AND status = 'approved' AND kind IN ('wfh', 'remote', 'on_duty') AND ${date}::date BETWEEN from_date AND to_date
      ORDER BY (day_part = 'FULL_DAY') DESC, (day_part = 'FIRST_HALF') DESC LIMIT 1`;
    return row?.kind ?? null;
  }

  async countWaiting(empId: number, isAdmin: boolean): Promise<number> {
    const [row] = await this.prisma.$queryRaw<Array<{ n: number }>>`
      SELECT count(*)::int AS n FROM attendance_requests q
      LEFT JOIN LATERAL (SELECT a.approver_id FROM attendance_request_approvals a WHERE a.request_id = q.request_id AND a.action = 'pending' ORDER BY a.level LIMIT 1) cur ON true
      WHERE q.status = 'pending' AND q.emp_id <> ${empId} AND (${isAdmin} OR cur.approver_id = ${empId})`;
    return row?.n ?? 0;
  }

  /** Working days a request takes in one month; a half day is half, a partial day is one time */
  private async daysIn(empId: number, list: Array<{ kind: RequestKind; from_date: string; to_date: string; day_part: DayPart }>, month: string): Promise<Record<RequestKind, number>> {
    const from = `${month}-01`;
    const to = addDays(`${addDays(from, 31).slice(0, 7)}-01`, -1);
    const look = await this.plans.load([empId], from, to);
    const used: Record<RequestKind, number> = { wfh: 0, remote: 0, on_duty: 0, partial_day: 0, overtime: 0 };
    for (const r of list) {
      if (r.to_date < from || r.from_date > to) continue;
      const days = eachDate(r.from_date < from ? from : r.from_date, r.to_date > to ? to : r.to_date);
      const n = PLACE_KINDS.includes(r.kind) ? days.filter((d) => !look.plan(empId, d).isOff && !look.holiday(d)).length : days.length;
      used[r.kind] += r.day_part === 'FULL_DAY' ? n : n / 2;
    }
    return used;
  }

  private openOf(db: Tx, empId: number, from: string, to: string): Promise<OpenRequest[]> {
    return db.$queryRaw<OpenRequest[]>`
      SELECT request_no, kind, to_char(from_date, 'YYYY-MM-DD') AS from_date, to_char(to_date, 'YYYY-MM-DD') AS to_date, day_part, status
      FROM attendance_requests WHERE emp_id = ${empId} AND status IN ('pending', 'approved') AND from_date <= ${to}::date AND to_date >= ${from}::date`;
  }

  async usage(empId: number, date: string): Promise<Record<RequestKind, number>> {
    const month = date.slice(0, 7);
    return this.daysIn(empId, await this.openOf(this.prisma, empId, `${month}-01`, `${addDays(`${month}-01`, 30)}`), month);
  }

  async overtimeDays(empId: number, from: string, to: string): Promise<OvertimeDay[]> {
    const [rows, look] = await Promise.all([
      this.prisma.$queryRaw<Array<{ d: string; worked: number; request_status: string | null }>>`
        SELECT to_char(a.work_date, 'YYYY-MM-DD') AS d, a.production_minutes AS worked,
               (SELECT q.status FROM attendance_requests q WHERE q.emp_id = a.emp_id AND q.kind = 'overtime' AND q.from_date = a.work_date AND q.status IN ('pending', 'approved') LIMIT 1) AS request_status
        FROM attendance_days a
        WHERE a.emp_id = ${empId} AND a.deleted_at IS NULL AND a.check_out_at IS NOT NULL AND a.work_date BETWEEN ${from}::date AND ${to}::date ORDER BY a.work_date DESC`,
      this.plans.load([empId], from, to),
    ]);
    return rows
      .map((r) => ({ date: r.d, worked_minutes: r.worked, overtime_minutes: overtimeOf(r.worked, look.plan(empId, r.d), Boolean(look.holiday(r.d))), request_status: r.request_status }))
      .filter((r) => r.overtime_minutes > 0);
  }

  // -------------------------------------------------------------- writing

  async create(empId: number, by: number, r: NewWorkRequest): Promise<WorkRequest> {
    const today = istDate(new Date());
    const forSelf = empId === by;
    const rules = await this.getRules();
    const wrong = checkRequest(r, rules, today, forSelf);
    if (wrong) fail(wrong);
    if (r.kind === 'overtime') {
      const [day] = await this.overtimeDays(empId, r.from, r.from);
      if (!day) fail({ code: 'NO_OVERTIME', message: 'There is no overtime on this day. Correct the punches first if they are wrong.' });
      if (r.minutes! > day.overtime_minutes) fail({ code: 'TOO_MUCH_OVERTIME', message: `You worked ${sayMinutes(day.overtime_minutes)} of overtime on this day, so you cannot ask for more.` });
    }
    const [manager] = await this.prisma.$queryRaw<Array<{ emp_id: number }>>`
      SELECT m.emp_id FROM employees e JOIN employees m ON m.emp_id = e.reporting_manager AND m.status = 'Active' AND m.deleted_at IS NULL
      WHERE e.emp_id = ${empId} AND m.emp_id <> e.emp_id`;
    const levels = planApprovalLevels(rules.approval_flow, manager?.emp_id ?? null);

    const id = await this.prisma.$transaction(async (tx) => {
      // One at a time per person, so two quick clicks cannot make two requests
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(7302, ${empId}::int)`;
      const open = await this.openOf(tx, empId, `${r.from.slice(0, 7)}-01`, `${addDays(`${r.to.slice(0, 7)}-01`, 30)}`);
      const clash = findClash(r, open);
      if (clash) {
        fail({ code: 'DUPLICATE_REQUEST', message: `${clash.request_no} (${KIND_LABEL[clash.kind]}) already covers this time and is ${clash.status === 'pending' ? 'waiting for approval' : 'approved'}.` }, 409);
      }
      if (r.from < today || r.kind === 'overtime') {
        const closed = await closedPayrollMonth(tx, r.from, r.to < today ? r.to : today);
        if (closed) fail({ code: 'PAYROLL_LOCKED', message: `Payroll for ${closed} is locked, so this day can no longer change.` }, 409);
      }
      const leave = [...(await fullLeaveDays(tx, empId, r.from, r.to))][0];
      if (leave) fail({ code: 'ON_LEAVE', message: `${leave[0].split('-').reverse().join('-')} is approved leave (${leave[1]}). Cancel the leave first, or choose other days.` }, 409);
      if (forSelf) {
        for (const month of new Set([r.from.slice(0, 7), r.to.slice(0, 7)])) {
          const [used, wanted] = [await this.daysIn(empId, open, month), await this.daysIn(empId, [{ kind: r.kind, from_date: r.from, to_date: r.to, day_part: r.dayPart }], month)];
          const over = checkMonthlyLimit(r.kind, wanted[r.kind], used[r.kind], rules);
          if (over) fail(over);
        }
      }
      const [row] = await tx.$queryRaw<Array<{ request_id: number }>>`
        INSERT INTO attendance_requests (emp_id, kind, from_date, to_date, day_part, partial_kind, start_time, minutes, place, reason, created_by)
        VALUES (${empId}, ${r.kind}, ${r.from}::date, ${r.to}::date, ${r.dayPart}, ${r.partialKind}, ${r.startTime}::time, ${r.minutes}, ${r.place}, ${r.reason.trim()}, ${by})
        RETURNING request_id`;
      for (const l of levels) {
        await tx.$executeRaw`INSERT INTO attendance_request_approvals (request_id, level, level_name, approver_id) VALUES (${row.request_id}, ${l.level}, ${l.levelName}, ${l.approverId})`;
      }
      return row.request_id;
    }, TX);
    return (await this.find(id))!;
  }

  /** Locks the request and returns the steps still waiting, or refuses. */
  private async lock(tx: Tx, id: number, by: number, isAdmin: boolean, verb: string) {
    const [row] = await tx.$queryRaw<Array<{ emp_id: number; status: string }>>`SELECT emp_id, status FROM attendance_requests WHERE request_id = ${id} FOR UPDATE`;
    const steps = await tx.$queryRaw<Array<{ approval_id: number; approver_id: number | null; action: string }>>`
      SELECT approval_id, approver_id, action FROM attendance_request_approvals WHERE request_id = ${id} ORDER BY level`;
    if (!row || (!isAdmin && row.emp_id !== by && !steps.some((s) => s.approver_id === by))) throw new AttendanceNotFoundError('This request was not found.');
    if (row.emp_id === by) fail({ code: 'SELF_APPROVAL_FORBIDDEN', message: `You cannot ${verb} your own request.` }, 400);
    if (row.status !== 'pending') fail({ code: 'INVALID_STATE', message: `This request is already ${row.status}.` }, 409);
    const waiting = steps.filter((s) => s.action === 'pending');
    if (!isAdmin && waiting[0]?.approver_id !== by) fail({ code: 'NOT_YOUR_TURN', message: 'This request is not waiting for your approval.' }, 409);
    return waiting;
  }

  async approve(id: number, by: number, isAdmin: boolean, comment: string | null): Promise<WorkRequest> {
    const today = istDate(new Date());
    const item = await this.find(id);
    if (!item) throw new AttendanceNotFoundError('This request was not found.');
    const lastPast = item.to_date < today ? item.to_date : today;
    const done = await this.prisma.$transaction(async (tx) => {
      const waiting = await this.lock(tx, id, by, isAdmin, 'approve');
      // A manager's yes passes the request on when somebody else still has to approve
      const final = isAdmin || waiting.length <= 1;
      const ids = final ? waiting.map((w) => w.approval_id) : [waiting[0].approval_id];
      if (final) {
        const closed = item.from_date <= lastPast ? await closedPayrollMonth(tx, item.from_date, lastPast) : null;
        if (closed) fail({ code: 'PAYROLL_LOCKED', message: `Payroll for ${closed} is locked, so this day can no longer change. Unlock it first.` }, 409);
        const leave = [...(await fullLeaveDays(tx, item.emp_id, item.from_date, item.to_date))][0];
        if (leave) fail({ code: 'ON_LEAVE', message: `The employee is on approved leave on ${leave[0].split('-').reverse().join('-')} (${leave[1]}). Reject this request or cancel the leave.` }, 409);
      }
      await tx.$executeRaw`
        UPDATE attendance_request_approvals SET action = 'approved', approver_id = ${by}, comment = ${comment}, action_at = clock_timestamp()
        WHERE approval_id IN (${Prisma.join(ids)})`;
      if (!final) return false;
      await tx.$executeRaw`
        UPDATE attendance_requests SET status = 'approved', decided_at = clock_timestamp(), decided_by = ${by}, decision_note = ${comment}, updated_at = clock_timestamp()
        WHERE request_id = ${id}`;
      const mode = MODE_OF_KIND[item.kind];
      if (mode && item.from_date <= today) {
        // Days already worked get the tag at once; later days get it at the clock-in
        await tx.$executeRaw`
          UPDATE attendance_days SET check_in_mode = ${mode}, updated_at = clock_timestamp(), updated_by = ${by}
          WHERE emp_id = ${item.emp_id} AND deleted_at IS NULL AND check_in_mode = 'Web' AND work_date BETWEEN ${item.from_date}::date AND ${lastPast}::date`;
      }
      return true;
    }, TX);

    if (done && item.kind === 'partial_day') await this.recount(item.emp_id, item.from_date, by, `${item.request_no} approved`);
    if (done && item.kind === 'on_duty' && item.from_date < today) await this.settleOnDuty(item.from_date, item.to_date, item.emp_id);
    return (await this.find(id))!;
  }

  async reject(id: number, by: number, isAdmin: boolean, comment: string): Promise<WorkRequest> {
    await this.prisma.$transaction(async (tx) => {
      const waiting = await this.lock(tx, id, by, isAdmin, 'reject');
      await tx.$executeRaw`UPDATE attendance_request_approvals SET action = 'rejected', approver_id = ${by}, comment = ${comment}, action_at = clock_timestamp() WHERE approval_id = ${waiting[0]?.approval_id ?? 0}`;
      await tx.$executeRaw`UPDATE attendance_request_approvals SET action = 'cancelled', action_at = clock_timestamp() WHERE request_id = ${id} AND action = 'pending'`;
      await tx.$executeRaw`
        UPDATE attendance_requests SET status = 'rejected', decided_at = clock_timestamp(), decided_by = ${by}, decision_note = ${comment}, updated_at = clock_timestamp() WHERE request_id = ${id}`;
    }, TX);
    return (await this.find(id))!;
  }

  async cancel(id: number, by: number): Promise<WorkRequest> {
    const today = istDate(new Date());
    await this.prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<Array<{ emp_id: number; status: string; from_date: string }>>`
        SELECT emp_id, status, to_char(from_date, 'YYYY-MM-DD') AS from_date FROM attendance_requests WHERE request_id = ${id} FOR UPDATE`;
      if (!row || row.emp_id !== by) throw new AttendanceNotFoundError('This request was not found.');
      if (row.status !== 'pending' && row.status !== 'approved') fail({ code: 'INVALID_STATE', message: `This request is already ${row.status}.` }, 409);
      if (row.status === 'approved' && row.from_date <= today) {
        fail({ code: 'ALREADY_STARTED', message: 'An approved request can be cancelled only before it starts. Please ask HR to correct the day.' }, 409);
      }
      await tx.$executeRaw`UPDATE attendance_requests SET status = 'cancelled', updated_at = clock_timestamp() WHERE request_id = ${id}`;
      await tx.$executeRaw`UPDATE attendance_request_approvals SET action = 'cancelled', action_at = clock_timestamp() WHERE request_id = ${id} AND action = 'pending'`;
    }, TX);
    return (await this.find(id))!;
  }

  // -------------------------------------------------------------- effects on the day

  /** Works out the status of a finished day again, after what is asked of it changed. */
  private async recount(empId: number, date: string, by: number, reason: string): Promise<void> {
    const look = await this.plans.load([empId], date, date);
    await this.prisma.$transaction(async (tx) => {
      await lockDay(tx, empId, date);
      const day = await readDay(tx, empId, date);
      if (!day?.check_out_at) return;
      const before = snapshot(day);
      await writeDay(tx, {
        empId, date, existing: day, checkIn: day.check_in_at, checkOut: day.check_out_at, plan: look.plan(empId, date), source: day.source, by, note: day.note,
        breaks: day.attendance_breaks.map((b) => ({ start: b.started_at, end: b.ended_at ?? day.check_out_at!, type: b.break_type, reason: b.reason })),
        // The hours on record stay: only what counts as a full day changed
        atLeastMinutes: day.production_minutes,
      });
      await logEdit(tx, empId, date, by, reason, before);
    }, TX);
  }

  async settleOnDuty(from: string, to: string, empId?: number): Promise<number> {
    const yesterday = addDays(istDate(new Date()), -1);
    const until = to < yesterday ? to : yesterday;
    if (from > until) return 0;
    const due = await this.prisma.$queryRaw<Array<{ emp_id: number; request_no: string; day_part: DayPart; d: string; decided_by: number | null }>>`
      SELECT q.emp_id, q.request_no, q.day_part, q.decided_by, to_char(g.d, 'YYYY-MM-DD') AS d
      FROM attendance_requests q
      CROSS JOIN LATERAL generate_series(GREATEST(q.from_date, ${from}::date), LEAST(q.to_date, ${until}::date), interval '1 day') g(d)
      WHERE q.kind = 'on_duty' AND q.status = 'approved' AND q.from_date <= ${until}::date AND q.to_date >= ${from}::date
        AND (${empId ?? null}::int IS NULL OR q.emp_id = ${empId ?? null}::int)
        AND NOT EXISTS (SELECT 1 FROM attendance_day_edits x WHERE x.emp_id = q.emp_id AND x.work_date = g.d::date AND x.reason = 'On duty ' || q.request_no)`;
    if (!due.length) return 0;
    const look = await this.plans.load([...new Set(due.map((x) => x.emp_id))], from, until);
    let n = 0;
    for (const x of due) {
      const plan = look.plan(x.emp_id, x.d);
      if (plan.isOff || look.holiday(x.d)) continue;
      const wrote = await this.prisma.$transaction(async (tx) => {
        await lockDay(tx, x.emp_id, x.d);
        const reason = `On duty ${x.request_no}`;
        const [seen] = await tx.$queryRaw<unknown[]>`SELECT 1 FROM attendance_day_edits WHERE emp_id = ${x.emp_id} AND work_date = ${x.d}::date AND reason = ${reason}`;
        if (seen || (await closedPayrollMonth(tx, x.d, x.d)) || (await fullLeaveDays(tx, x.emp_id, x.d, x.d)).size) return false;
        const day = await readDay(tx, x.emp_id, x.d);
        const w = dutyWindow(x.d, plan, x.day_part);
        const out = day?.check_out_at ?? null;
        const checkOut = out && out > w.out ? out : w.out > (day?.check_in_at ?? w.in) ? w.out : null;
        await writeDay(tx, {
          empId: x.emp_id, date: x.d, existing: day, plan, source: 'correction', by: x.decided_by, note: reason, mode: 'On Duty',
          checkIn: day && day.check_in_at < w.in ? day.check_in_at : w.in,
          checkOut,
          breaks: (day?.attendance_breaks ?? []).filter((b) => b.ended_at).map((b) => ({ start: b.started_at, end: b.ended_at!, type: b.break_type, reason: b.reason })),
          atLeastMinutes: x.day_part === 'FULL_DAY' ? plan.fullDayMinutes : undefined,
        });
        await logEdit(tx, x.emp_id, x.d, x.decided_by, reason, snapshot(day));
        return true;
      }, TX);
      if (wrote) n++;
    }
    return n;
  }

  // -------------------------------------------------------------- offices

  async offices(): Promise<OfficePoint[]> {
    return this.prisma.$queryRaw<OfficePoint[]>`
      SELECT location_id AS "locationId", name, latitude, longitude, radius_m AS "radiusM" FROM attendance_locations WHERE is_active AND deleted_at IS NULL`;
  }

  async saveFence(empId: number, date: string, check: string | null, locationId: number | null): Promise<void> {
    await this.prisma.$executeRaw`UPDATE attendance_days SET location_check = ${check}, location_id = ${locationId} WHERE emp_id = ${empId} AND work_date = ${date}::date AND deleted_at IS NULL`;
  }
}


