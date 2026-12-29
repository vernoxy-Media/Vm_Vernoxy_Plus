import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import type {
  BugTimerForReview,
  BugWorkLogInput,
  BugWorkRefusal,
  BugWorkRepositoryPort,
  PausedBugTimer,
  ResumableBugTimer,
  RunningBugTimer,
} from '../../domain/ports/bug-work.repository.port';
import type { TimerPauseReason } from '../../domain/ports/task-timer.repository.port';
import { BUG_TIMER_PAUSED, BUG_TIMER_RESUMED, isBugWorkStatus } from '../../domain/services/bug-time';
import { refreshBugTotal } from './bug-time.helper';

/** A break pause is offered for "Resume" for this long, as for tasks. */
const RESUME_WINDOW_HOURS = 12;

const PAUSE_NOTE: Record<TimerPauseReason, string> = {
  break: 'Paused for a break',
  punch_out: 'Paused at punch out',
  switched: 'Paused because other work was started',
  max_session: 'Paused after a full working day',
  day_end: 'Paused at the end of the day',
};

const TIMER_OFF = { is_timer_running: false, timer_started_at: null, timer_started_by: null } as const;
const NO_PAUSE = { timer_paused_reason: null, timer_paused_at: null, timer_paused_by: null } as const;

/** The database is remote: the default 5 seconds can run out when it is busy. */
const TX = { timeout: 15_000, maxWait: 10_000 };

type Tx = Prisma.TransactionClient;
type BugRow = NonNullable<Awaited<ReturnType<Tx['project_bugs']['findFirst']>>>;

@Injectable()
export class PrismaBugWorkRepository implements BugWorkRepositoryPort {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  resume(bugId: number, empId: number): Promise<BugWorkRefusal | null> {
    return this.change(bugId, async (tx, bug) => {
      if (!isBugWorkStatus(bug.status)) return 'not_in_progress';
      if (bug.on_hold_at) return 'on_hold';
      if (bug.is_timer_running) return 'already_running';
      const now = new Date();
      await tx.project_bugs.update({
        where: { bug_id: bugId },
        data: { is_timer_running: true, timer_started_at: now, timer_started_by: empId, ...NO_PAUSE, updated_at: now, updated_by: empId },
      });
      await this.record(tx, bugId, empId, now, BUG_TIMER_RESUMED, 'Resumed work');
      return null;
    });
  }

  pause(bugId: number, empId: number): Promise<BugWorkRefusal | null> {
    return this.change(bugId, async (tx, bug) => {
      if (!bug.is_timer_running) return 'not_running';
      await this.stop(tx, bug, new Date(), empId, null, 'Paused work');
      return null;
    });
  }

  putOnHold(bugId: number, empId: number, reason: string): Promise<BugWorkRefusal | null> {
    return this.change(bugId, async (tx, bug) => {
      if (bug.status === 'done' || bug.status === 'not_a_bug') return 'closed';
      if (bug.on_hold_at) return 'on_hold';
      const now = new Date();
      if (bug.is_timer_running) await this.stop(tx, bug, now, empId, null, 'Paused: put on hold');
      await tx.project_bugs.update({
        where: { bug_id: bugId },
        data: { on_hold_reason: reason, on_hold_at: now, on_hold_by: empId, ...NO_PAUSE, updated_at: now, updated_by: empId },
      });
      await this.record(tx, bugId, empId, now, 'on_hold', reason);
      return null;
    });
  }

  takeOffHold(bugId: number, empId: number): Promise<BugWorkRefusal | null> {
    return this.change(bugId, async (tx, bug) => {
      if (!bug.on_hold_at) return 'not_on_hold';
      const now = new Date();
      await tx.project_bugs.update({
        where: { bug_id: bugId },
        data: { on_hold_reason: null, on_hold_at: null, on_hold_by: null, updated_at: now, updated_by: empId },
      });
      await this.record(tx, bugId, empId, now, 'hold_removed', 'Taken off hold');
      return null;
    });
  }

  async findForEmployee(empId: number): Promise<{ running: RunningBugTimer[]; resumable: ResumableBugTimer | null }> {
    const select = { bug_id: true, bug_code: true, title: true, project_id: true, status: true, timer_started_at: true, timer_paused_at: true } as const;
    const [running, paused] = await Promise.all([
      this.prisma.project_bugs.findMany({
        where: { is_timer_running: true, timer_started_by: empId, deleted_at: null },
        select,
        orderBy: { timer_started_at: 'desc' },
      }),
      this.prisma.project_bugs.findFirst({
        where: {
          is_timer_running: false,
          timer_paused_by: empId,
          timer_paused_reason: 'break',
          timer_paused_at: { gte: new Date(Date.now() - RESUME_WINDOW_HOURS * 3600_000) },
          status: { in: ['dev_in_progress', 'qa_in_progress'] },
          on_hold_at: null,
          deleted_at: null,
        },
        select,
        orderBy: { timer_paused_at: 'desc' },
      }),
    ]);
    return {
      running: running.map(({ timer_paused_at: _p, ...b }) => ({ ...b, timer_started_at: b.timer_started_at ?? new Date() })),
      resumable:
        running.length === 0 && paused?.timer_paused_at
          ? { bug_id: paused.bug_id, bug_code: paused.bug_code, title: paused.title, project_id: paused.project_id, paused_at: paused.timer_paused_at, reason: 'break' }
          : null,
    };
  }

  async pauseAllForEmployee(empId: number, endedAt: Date, reason: TimerPauseReason, exceptBugId?: number | null): Promise<PausedBugTimer[]> {
    const rows = await this.prisma.project_bugs.findMany({
      where: { is_timer_running: true, timer_started_by: empId, deleted_at: null, ...(exceptBugId ? { bug_id: { not: exceptBugId } } : {}) },
      select: { bug_id: true },
    });
    const out: PausedBugTimer[] = [];
    for (const { bug_id } of rows) {
      const paused = await this.pauseOne(bug_id, endedAt, reason, empId);
      if (paused) out.push(paused);
    }
    return out;
  }

  async pauseOne(bugId: number, endedAt: Date, reason: TimerPauseReason, onlyFor?: number): Promise<PausedBugTimer | null> {
    let result: PausedBugTimer | null = null;
    await this.change(bugId, async (tx, bug) => {
      // Somebody else may have taken it over since it was listed
      if (!bug.is_timer_running || !bug.timer_started_by || (onlyFor && bug.timer_started_by !== onlyFor)) return 'not_running';
      const started = bug.timer_started_at?.getTime() ?? endedAt.getTime();
      const end = new Date(Math.min(Date.now(), Math.max(started, endedAt.getTime())));
      await this.stop(tx, bug, end, bug.timer_started_by, reason, PAUSE_NOTE[reason]);
      result = { bug_id: bug.bug_id, bug_code: bug.bug_code, title: bug.title, logged_minutes: Math.round((end.getTime() - started) / 60_000) };
      return null;
    });
    return result;
  }

  async listRunning(empId?: number): Promise<BugTimerForReview[]> {
    return this.prisma.$queryRaw<BugTimerForReview[]>`
      SELECT b.bug_id::int AS bug_id, b.timer_started_by::int AS employee_id, b.timer_started_at,
        (
          SELECT MIN(d.check_out_at)
          FROM attendance_days d
          WHERE d.emp_id = b.timer_started_by AND d.deleted_at IS NULL AND d.check_out_at > b.timer_started_at
        ) AS punch_out_at
      FROM project_bugs b
      WHERE b.is_timer_running = true
        AND b.deleted_at IS NULL
        AND b.timer_started_at IS NOT NULL
        AND b.timer_started_by IS NOT NULL
        AND (${empId ?? null}::int IS NULL OR b.timer_started_by = ${empId ?? null}::int)
    `;
  }

  async dismissResumable(empId: number, bugId: number): Promise<void> {
    await this.prisma.project_bugs.updateMany({ where: { bug_id: bugId, timer_paused_by: empId, is_timer_running: false }, data: NO_PAUSE });
  }

  async findWorkLog(bugId: number, workLogId: number): Promise<{ employee_id: number } | null> {
    return this.prisma.bug_work_logs.findFirst({
      where: { bug_work_log_id: workLogId, bug_id: bugId, deleted_at: null },
      select: { employee_id: true },
    });
  }

  async addWorkLog(bugId: number, empId: number, input: BugWorkLogInput): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.bug_work_logs.create({ data: { bug_id: bugId, employee_id: empId, ...input } });
      await refreshBugTotal(tx, bugId);
    }, TX);
  }

  async updateWorkLog(bugId: number, workLogId: number, actorId: number, input: BugWorkLogInput): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.bug_work_logs.update({ where: { bug_work_log_id: workLogId }, data: { ...input, updated_at: new Date(), updated_by: actorId } });
      await refreshBugTotal(tx, bugId);
    }, TX);
  }

  async deleteWorkLog(bugId: number, workLogId: number, actorId: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.bug_work_logs.update({ where: { bug_work_log_id: workLogId }, data: { deleted_at: new Date(), deleted_by: actorId } });
      await refreshBugTotal(tx, bugId);
    }, TX);
  }

  /** Locks the bug, so two clicks (or a click and the job) cannot both start or stop its timer. */
  private change(bugId: number, fn: (tx: Tx, bug: BugRow) => Promise<BugWorkRefusal | null>): Promise<BugWorkRefusal | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT bug_id FROM project_bugs WHERE bug_id = ${bugId} FOR UPDATE`;
      const bug = await tx.project_bugs.findFirst({ where: { bug_id: bugId, deleted_at: null } });
      return bug ? fn(tx, bug) : 'not_found';
    }, TX);
  }

  private async stop(tx: Tx, bug: BugRow, at: Date, by: number, reason: TimerPauseReason | null, note: string): Promise<void> {
    await tx.project_bugs.update({
      where: { bug_id: bug.bug_id },
      data: {
        ...TIMER_OFF,
        ...(reason ? { timer_paused_reason: reason, timer_paused_at: at, timer_paused_by: by } : NO_PAUSE),
        updated_at: new Date(),
        updated_by: by,
      },
    });
    await this.record(tx, bug.bug_id, by, at, BUG_TIMER_PAUSED, note);
    await refreshBugTotal(tx, bug.bug_id);
  }

  private async record(tx: Tx, bugId: number, by: number, at: Date, event: string, note: string): Promise<void> {
    await tx.activity_logs.create({
      data: { entity_type: 'BUG', entity_id: bugId, event, summary: note, details: { note }, performed_by: by, performed_at: at },
    });
  }
}
