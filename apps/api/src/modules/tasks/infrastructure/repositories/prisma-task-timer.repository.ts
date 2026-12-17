import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import type {
  PausedTimer,
  ResumableTimer,
  RunningTimer,
  TaskTimerRepositoryPort,
  TimerForReview,
  TimerPauseReason,
} from '../../domain/ports/task-timer.repository.port';
import { pauseRunningTimerTx, TIMER_TASK_SELECT, type TimerTaskRow } from './timer-pause.helper';

/** A break pause is offered for "Resume" for this long. */
const RESUME_WINDOW_HOURS = 12;

@Injectable()
export class PrismaTaskTimerRepository implements TaskTimerRepositoryPort {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async findForEmployee(empId: number): Promise<{ running: RunningTimer[]; resumable: ResumableTimer | null }> {
    const [running, paused] = await Promise.all([
      this.prisma.tasks.findMany({
        where: { is_timer_running: true, timer_started_by: empId, deleted_at: null },
        select: {
          task_id: true,
          task_code: true,
          title: true,
          stage: true,
          project_id: true,
          timer_started_at: true,
          qa_assignee_id: true,
        },
        orderBy: { timer_started_at: 'desc' },
      }),
      this.prisma.tasks.findFirst({
        where: {
          is_timer_running: false,
          timer_paused_by: empId,
          timer_paused_reason: 'break',
          timer_paused_at: { gte: new Date(Date.now() - RESUME_WINDOW_HOURS * 3600_000) },
          stage: { not: 'completed' },
          deleted_at: null,
        },
        select: { task_id: true, task_code: true, title: true, timer_paused_at: true },
        orderBy: { timer_paused_at: 'desc' },
      }),
    ]);
    return {
      running: running.map((t) => ({
        task_id: t.task_id,
        task_code: t.task_code,
        title: t.title,
        stage: t.stage,
        project_id: t.project_id ?? null,
        timer_started_at: t.timer_started_at ?? new Date(),
        as_tester: t.stage === 'in_qa' && t.qa_assignee_id === empId,
      })),
      // Nothing to resume while a timer is already running
      resumable:
        running.length === 0 && paused?.timer_paused_at
          ? { task_id: paused.task_id, task_code: paused.task_code, title: paused.title, paused_at: paused.timer_paused_at, reason: 'break' }
          : null,
    };
  }

  async pauseAllForEmployee(
    empId: number,
    actorName: string,
    endedAt: Date,
    reason: TimerPauseReason,
    exceptTaskId?: number | null,
  ): Promise<PausedTimer[]> {
    const ids = await this.prisma.tasks.findMany({
      where: {
        is_timer_running: true,
        timer_started_by: empId,
        deleted_at: null,
        ...(exceptTaskId ? { task_id: { not: exceptTaskId } } : {}),
      },
      select: { task_id: true },
    });
    const out: PausedTimer[] = [];
    for (const { task_id } of ids) {
      const paused = await this.pauseTx(task_id, { id: empId, name: actorName }, endedAt, reason);
      if (paused) out.push(paused);
    }
    return out;
  }

  async pauseOne(taskId: number, endedAt: Date, reason: TimerPauseReason): Promise<PausedTimer | null> {
    return this.pauseTx(taskId, null, endedAt, reason);
  }

  async listRunning(empId?: number): Promise<TimerForReview[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{ task_id: number; task_code: string; title: string; employee_id: number; employee_name: string; timer_started_at: Date; punch_out_at: Date | null }>
    >`
      SELECT
        t.task_id::int AS task_id,
        t.task_code,
        t.title,
        t.timer_started_by::int AS employee_id,
        e.name AS employee_name,
        t.timer_started_at,
        (
          SELECT MIN(d.check_out_at)
          FROM attendance_days d
          WHERE d.emp_id = t.timer_started_by
            AND d.deleted_at IS NULL
            AND d.check_out_at IS NOT NULL
            AND d.check_out_at > t.timer_started_at
        ) AS punch_out_at
      FROM tasks t
      JOIN employees e ON e.emp_id = t.timer_started_by
      WHERE t.is_timer_running = true
        AND t.deleted_at IS NULL
        AND t.timer_started_at IS NOT NULL
        AND t.timer_started_by IS NOT NULL
        AND (${empId ?? null}::int IS NULL OR t.timer_started_by = ${empId ?? null}::int)
    `;
    return rows;
  }

  async dismissResumable(empId: number, taskId: number): Promise<void> {
    await this.prisma.tasks.updateMany({
      where: { task_id: taskId, timer_paused_by: empId, is_timer_running: false },
      data: { timer_paused_reason: null, timer_paused_at: null, timer_paused_by: null },
    });
  }

  /** Locks the task, then stops its timer (if it is still running) in one transaction. */
  private async pauseTx(
    taskId: number,
    actor: { id: number; name: string } | null,
    endedAt: Date,
    reason: TimerPauseReason,
  ): Promise<PausedTimer | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT task_id FROM tasks WHERE task_id = ${taskId} FOR UPDATE`;
      const task = (await tx.tasks.findUnique({ where: { task_id: taskId }, select: TIMER_TASK_SELECT })) as TimerTaskRow | null;
      if (!task || !task.is_timer_running || task.stage === 'completed') return null;
      let who = actor;
      if (!who) {
        const runnerId = task.timer_started_by;
        const emp = runnerId ? await tx.employees.findUnique({ where: { emp_id: runnerId }, select: { name: true } }) : null;
        if (!runnerId) return null;
        who = { id: runnerId, name: emp?.name ?? 'System' };
      } else if (!who.name) {
        const emp = await tx.employees.findUnique({ where: { emp_id: who.id }, select: { name: true } });
        who = { id: who.id, name: emp?.name ?? 'System' };
      }
      // Never log a negative or future session
      const started = task.timer_started_at ? new Date(task.timer_started_at).getTime() : endedAt.getTime();
      const end = new Date(Math.min(Date.now(), Math.max(started, endedAt.getTime())));
      const res = await pauseRunningTimerTx(tx, task, who, end, { reason });
      return { task_id: task.task_id, task_code: task.task_code, title: task.title, logged_minutes: res.loggedMinutes };
    });
  }
}
