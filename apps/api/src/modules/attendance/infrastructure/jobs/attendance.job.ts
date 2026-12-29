import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, Optional } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { CreateNotificationUseCase } from '../../../notifications/public-api';
import { inBatches } from '../../application/in-batches';
import { addDays, istMinutes } from '../../domain/services/day-plan';
import { istDate } from '../../domain/services/regularization-rules';
import { reminderMessages } from '../../domain/services/reminder-messages';
import { PrismaAttendanceAdminRepository } from '../repositories/prisma-attendance-admin.repository';
import { PrismaDayPlanRepository } from '../repositories/prisma-day-plan.repository';
import { PrismaWorkRequestRepository } from '../repositories/prisma-work-request.repository';

const EVERY_MS = 10 * 60_000;
/** A reminder that is hours late only annoys: after a long pause (a server restart) the day goes without it */
const STILL_USEFUL_MIN = 180;
interface Reminder {
  empId: number;
  date: string;
  kind: string;
  message: { title: string; body: string };
}
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Clock-in and clock-out reminders, waiting approvals, on-duty days and late penalties. */
@Injectable()
export class AttendanceJob implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AttendanceJob.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PrismaDayPlanRepository,
    private readonly requests: PrismaWorkRequestRepository,
    private readonly admin: PrismaAttendanceAdminRepository,
    @Optional() private readonly notifications?: CreateNotificationUseCase,
  ) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), EVERY_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(now = new Date()): Promise<void> {
    if (this.running) return;
    this.running = true;
    for (const [name, step] of [
      ['on-duty days', () => this.requests.settleOnDuty(addDays(istDate(now), -31), addDays(istDate(now), -1))],
      ['penalties', () => this.penalties(now)],
      ['reminders', () => this.reminders(now)],
    ] as const) {
      try {
        await step();
      } catch (err) {
        this.logger.warn(`Attendance job, ${name}: ${(err as Error)?.message}`);
      }
    }
    this.running = false;
  }

  /** Sends once per person, day and kind, however many servers run: only a reminder that could still be written down is sent. */
  private async send(due: Reminder[]): Promise<number> {
    if (!due.length) return 0;
    const fresh = await this.prisma.$queryRaw<Array<{ emp_id: number; d: string; kind: string }>>`
      INSERT INTO attendance_reminders (emp_id, work_date, kind)
      SELECT * FROM unnest(${due.map((r) => r.empId)}::int[], ${due.map((r) => r.date)}::date[], ${due.map((r) => r.kind)}::text[])
      ON CONFLICT DO NOTHING RETURNING emp_id, to_char(work_date, 'YYYY-MM-DD') AS d, kind`;
    const isNew = new Set(fresh.map((x) => `${x.emp_id} ${x.d} ${x.kind}`));
    const list = due.filter((r) => isNew.has(`${r.empId} ${r.date} ${r.kind}`));
    await inBatches(
      list,
      (r) => this.notifications?.execute({ recipient_id: r.empId, kind: `attendance_reminder_${r.kind}`, title: r.message.title, body: r.message.body.slice(0, 300), entity_type: 'ATTENDANCE' }),
      (err, r) => this.logger.warn(`Could not remind #${r.empId}: ${err?.message}`),
    );
    return list.length;
  }

  private async penalties(now: Date): Promise<void> {
    const rules = await this.requests.getRules();
    if (!rules.penalty.enabled) return;
    const { added } = await this.admin.runPenalties(addDays(istDate(now), -1).slice(0, 7), rules);
    await inBatches(
      added,
      (p) => this.tellPenalty(p.emp_id, p.work_date, p.days, rules.penalty.affects_pay),
      (err, p) => this.logger.warn(`Could not tell #${p.emp_id} about a penalty: ${err?.message}`),
    );
  }

  async tellPenalty(empId: number, date: string, days: number, pay: boolean): Promise<void> {
    const m = reminderMessages.penalty(date, days, pay);
    await this.notifications?.execute({ recipient_id: empId, kind: 'attendance_penalty', title: m.title, body: m.body.slice(0, 300), entity_type: 'ATTENDANCE' });
  }

  async reminders(now: Date): Promise<number> {
    const { reminders: r } = await this.requests.getRules();
    const today = istDate(now);
    const yesterday = addDays(today, -1);
    const minute = istMinutes(now);
    const due: Reminder[] = [];
    const remind = (empId: number, date: string, kind: string, message: Reminder['message']) => due.push({ empId, date, kind, message });

    if (r.clock_in || r.clock_out) {
      // Only people who use attendance: one punch in the last 30 days
      const people = await this.prisma.$queryRaw<Array<{ emp_id: number; check_in_at: Date | null; check_out_at: Date | null; missed: boolean }>>`
        SELECT e.emp_id, a.check_in_at, a.check_out_at,
               EXISTS (SELECT 1 FROM attendance_days y WHERE y.emp_id = e.emp_id AND y.work_date = ${yesterday}::date AND y.deleted_at IS NULL AND y.check_out_at IS NULL AND y.day_status <> 'leave'
                         AND NOT EXISTS (SELECT 1 FROM attendance_corrections c WHERE c.emp_id = e.emp_id AND c.work_date = y.work_date AND c.deleted_at IS NULL AND c.status IN ('pending', 'approved'))) AS missed
        FROM employees e LEFT JOIN attendance_days a ON a.emp_id = e.emp_id AND a.work_date = ${today}::date AND a.deleted_at IS NULL
        WHERE e.status = 'Active' AND e.deleted_at IS NULL
          AND EXISTS (SELECT 1 FROM attendance_days p WHERE p.emp_id = e.emp_id AND p.deleted_at IS NULL AND p.work_date >= ${addDays(today, -30)}::date)
          AND NOT EXISTS (SELECT 1 FROM leave_request_days l JOIN leave_requests q ON q.request_id = l.request_id AND q.status IN ('APPROVED', 'CANCELLATION_REQUESTED')
                          WHERE l.emp_id = e.emp_id AND l.leave_date = ${today}::date)
          AND NOT EXISTS (SELECT 1 FROM attendance_requests d WHERE d.emp_id = e.emp_id AND d.kind = 'on_duty' AND d.status = 'approved' AND ${today}::date BETWEEN d.from_date AND d.to_date)`;
      const look = await this.plans.load(people.map((p) => p.emp_id), today, today);
      for (const p of people) {
        const plan = look.plan(p.emp_id, today);
        const { start, end, name } = plan.shift;
        if (r.clock_out && p.missed && minute >= 9 * 60 && minute < 20 * 60) remind(p.emp_id, yesterday, 'missed', reminderMessages.missedOut(yesterday));
        const inDue = start + plan.excusedLate + r.clock_in_after;
        if (r.clock_in && !p.check_in_at && !plan.isOff && !look.holiday(today) && minute >= inDue && minute < inDue + STILL_USEFUL_MIN) {
          remind(p.emp_id, today, 'in', reminderMessages.clockIn(`${name}, ${hhmm(start)}`));
        }
        const outDue = end + r.clock_out_after;
        if (r.clock_out && p.check_in_at && !p.check_out_at && end > start && minute >= outDue && minute < outDue + STILL_USEFUL_MIN) {
          remind(p.emp_id, today, 'out', reminderMessages.clockOut());
        }
      }
    }

    // Once a day, from 10 in the morning, for what has waited since yesterday or longer
    if (r.approvals && minute >= 10 * 60 && minute < 18 * 60) {
      const waiting = await this.prisma.$queryRaw<Array<{ approver_id: number | null }>>`
        SELECT cur.approver_id FROM attendance_requests q JOIN LATERAL (SELECT a.approver_id FROM attendance_request_approvals a WHERE a.request_id = q.request_id AND a.action = 'pending' ORDER BY a.level LIMIT 1) cur ON true
        WHERE q.status = 'pending' AND q.created_at < ${new Date(`${today}T00:00:00+05:30`)}
        UNION ALL
        SELECT cur.approver_id FROM attendance_corrections c JOIN LATERAL (SELECT a.approver_id FROM attendance_correction_approvals a WHERE a.correction_id = c.correction_id AND a.action = 'pending' AND a.deleted_at IS NULL ORDER BY a.level LIMIT 1) cur ON true
        WHERE c.status = 'pending' AND c.deleted_at IS NULL AND c.created_at < ${new Date(`${today}T00:00:00+05:30`)}`;
      if (waiting.length) {
        const forHr = waiting.filter((w) => !w.approver_id).length;
        const count = new Map<number, number>();
        for (const w of waiting) if (w.approver_id) count.set(w.approver_id, (count.get(w.approver_id) ?? 0) + 1);
        if (forHr) {
          const hr = await this.prisma.employees.findMany({ where: { status: 'Active', deleted_at: null, roles_employees_role_idToroles: { is_admin: true } }, select: { emp_id: true } });
          for (const h of hr) count.set(h.emp_id, (count.get(h.emp_id) ?? 0) + forHr);
        }
        for (const [empId, n] of count) remind(empId, today, 'approvals', reminderMessages.approvals(n));
      }
    }
    return this.send(due);
  }
}
