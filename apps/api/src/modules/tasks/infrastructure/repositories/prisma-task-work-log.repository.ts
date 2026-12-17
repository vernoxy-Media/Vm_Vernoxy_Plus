import { Inject, Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { FileStoragePort, STORAGE_TOKENS } from '../../../storage/public-api';
import type {
  TaskCategoryTotals,
  TaskWorkLogEntryEntity,
  WorkLogCategory,
  WorkLogSource,
} from '../../domain/entities/task-work-log.entity';
import type {
  CreateWorkLogRepoInput,
  DeleteWorkLogRepoInput,
  TaskWorkLogRepositoryPort,
  UpdateWorkLogRepoInput,
  WorkLogMutationResult,
  WorkLogRemainingInput,
} from '../../domain/ports/task-work-log.repository.port';
import { TaskNotFoundError, TaskWorkLogNotFoundError } from '../../domain/errors/task.errors';
import { applyRemainingEstimateChange, isTaskOverEstimate } from '../../domain/services/time-tracking-rules';
import { hasQaFailOrReopenHistoryTx, recomputeTaskActualMinutesTx } from './work-log-sync.helper';

interface LockedTaskState {
  task_id: number;
  parent_task_id: number | null;
  stage: string;
  allocated_minutes: number | null;
  remaining_estimate_minutes: number | null;
  actual_minutes: number | null;
  overrun_notified_at: Date | null;
}

@Injectable()
export class PrismaTaskWorkLogRepository implements TaskWorkLogRepositoryPort {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(STORAGE_TOKENS.FileStoragePort)
    private readonly fileStorage?: FileStoragePort,
  ) {}

  private signAvatarUrl(key: string | null | undefined): string | null {
    if (!key) return null;
    if (key.startsWith('http')) return key;
    if (this.fileStorage) {
      try {
        return this.fileStorage.getSignedUrlIfExists(key);
      } catch {
        return key;
      }
    }
    return key;
  }

  private mapRow(r: any): TaskWorkLogEntryEntity {
    return {
      work_log_id: Number(r.work_log_id),
      task_id: Number(r.task_id),
      task_code: r.task_code ?? undefined,
      task_title: r.task_title ?? undefined,
      employee_id: Number(r.employee_id),
      employee_name: r.employee_name ?? 'Unknown',
      employee_avatar_url: this.signAvatarUrl(r.employee_avatar_url),
      category: r.category as WorkLogCategory,
      started_at: new Date(r.started_at),
      duration_minutes: Number(r.duration_minutes),
      description: r.description ?? null,
      source: r.source as WorkLogSource,
      edited_at: r.edited_at ? new Date(r.edited_at) : null,
      edited_by: r.edited_by != null ? Number(r.edited_by) : null,
      edited_by_name: r.edited_by_name ?? null,
      created_at: new Date(r.created_at),
    };
  }

  async listByTask(taskId: number, includeSubTasks = false): Promise<TaskWorkLogEntryEntity[]> {
    const rows: any[] = includeSubTasks
      ? await this.prisma.$queryRaw`
          SELECT
            w.work_log_id,
            w.task_id,
            t.task_code,
            t.title AS task_title,
            w.employee_id,
            e.name AS employee_name,
            e.profile_picture AS employee_avatar_url,
            w.category,
            w.started_at,
            w.duration_minutes,
            w.description,
            w.source,
            w.edited_at,
            w.edited_by,
            ed.name AS edited_by_name,
            w.created_at
          FROM task_work_logs w
          JOIN tasks t ON t.task_id = w.task_id AND t.deleted_at IS NULL
          JOIN employees e ON e.emp_id = w.employee_id
          LEFT JOIN employees ed ON ed.emp_id = w.edited_by
          WHERE w.deleted_at IS NULL
            AND (w.task_id = ${taskId} OR t.parent_task_id = ${taskId})
          ORDER BY w.started_at DESC, w.work_log_id DESC
        `
      : await this.prisma.$queryRaw`
          SELECT
            w.work_log_id,
            w.task_id,
            t.task_code,
            t.title AS task_title,
            w.employee_id,
            e.name AS employee_name,
            e.profile_picture AS employee_avatar_url,
            w.category,
            w.started_at,
            w.duration_minutes,
            w.description,
            w.source,
            w.edited_at,
            w.edited_by,
            ed.name AS edited_by_name,
            w.created_at
          FROM task_work_logs w
          JOIN tasks t ON t.task_id = w.task_id AND t.deleted_at IS NULL
          JOIN employees e ON e.emp_id = w.employee_id
          LEFT JOIN employees ed ON ed.emp_id = w.edited_by
          WHERE w.deleted_at IS NULL
            AND w.task_id = ${taskId}
          ORDER BY w.started_at DESC, w.work_log_id DESC
        `;
    return rows.map((r) => this.mapRow(r));
  }

  async findById(workLogId: number): Promise<TaskWorkLogEntryEntity | null> {
    const rows: any[] = await this.prisma.$queryRaw`
      SELECT
        w.work_log_id,
        w.task_id,
        t.task_code,
        t.title AS task_title,
        w.employee_id,
        e.name AS employee_name,
        e.profile_picture AS employee_avatar_url,
        w.category,
        w.started_at,
        w.duration_minutes,
        w.description,
        w.source,
        w.edited_at,
        w.edited_by,
        ed.name AS edited_by_name,
        w.created_at
      FROM task_work_logs w
      JOIN tasks t ON t.task_id = w.task_id AND t.deleted_at IS NULL
      JOIN employees e ON e.emp_id = w.employee_id
      LEFT JOIN employees ed ON ed.emp_id = w.edited_by
      WHERE w.work_log_id = ${workLogId} AND w.deleted_at IS NULL
      LIMIT 1
    `;
    return rows[0] ? this.mapRow(rows[0]) : null;
  }

  async getCategoryTotals(taskId: number, includeSubTasks = false): Promise<TaskCategoryTotals> {
    const rows: any[] = includeSubTasks
      ? await this.prisma.$queryRaw`
          SELECT
            COALESCE(SUM(w.duration_minutes) FILTER (WHERE w.category = 'development'), 0)::int AS development_minutes,
            COALESCE(SUM(w.duration_minutes) FILTER (WHERE w.category = 'qa'), 0)::int AS qa_minutes,
            COALESCE(SUM(w.duration_minutes) FILTER (WHERE w.category = 'bug_fix'), 0)::int AS bug_fix_minutes,
            COALESCE(SUM(w.duration_minutes), 0)::int AS total_minutes
          FROM task_work_logs w
          JOIN tasks t ON t.task_id = w.task_id AND t.deleted_at IS NULL
          WHERE w.deleted_at IS NULL
            AND (w.task_id = ${taskId} OR t.parent_task_id = ${taskId})
        `
      : await this.prisma.$queryRaw`
          SELECT
            COALESCE(SUM(w.duration_minutes) FILTER (WHERE w.category = 'development'), 0)::int AS development_minutes,
            COALESCE(SUM(w.duration_minutes) FILTER (WHERE w.category = 'qa'), 0)::int AS qa_minutes,
            COALESCE(SUM(w.duration_minutes) FILTER (WHERE w.category = 'bug_fix'), 0)::int AS bug_fix_minutes,
            COALESCE(SUM(w.duration_minutes), 0)::int AS total_minutes
          FROM task_work_logs w
          WHERE w.deleted_at IS NULL
            AND w.task_id = ${taskId}
        `;
    const r = rows[0];
    return {
      development_minutes: Number(r?.development_minutes ?? 0),
      qa_minutes: Number(r?.qa_minutes ?? 0),
      bug_fix_minutes: Number(r?.bug_fix_minutes ?? 0),
      total_minutes: Number(r?.total_minutes ?? 0),
    };
  }

  // ── Mutations ──────────────────────────────────────────────────────────────────────────────────
  // Each change runs in one transaction: lock the task row, write the log, recompute
  // tasks.actual_minutes = SUM(logs), apply the remaining-estimate rule, write history, and claim the
  // one-time overrun alert. The completed-task trigger is opened only for this transaction (PM/Admin).

  async createWorkLog(input: CreateWorkLogRepoInput, remaining: WorkLogRemainingInput): Promise<WorkLogMutationResult> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.lockTask(tx, input.task_id, input.allow_completed);
      const created = await tx.task_work_logs.create({
        data: {
          task_id: input.task_id,
          employee_id: input.employee_id,
          category: input.category,
          started_at: input.started_at,
          duration_minutes: input.duration_minutes,
          description: input.description?.trim() || null,
          source: input.source,
          created_by: input.actor_emp_id,
        },
        select: { work_log_id: true },
      });
      const result = await this.finalize(tx, before, input.duration_minutes, remaining, input.actor_emp_id);
      await this.writeHistory(tx, input.task_id, 'work_logged', input.actor_emp_id, input.history_summary, input.history_reason, created.work_log_id);
      return { work_log_id: created.work_log_id, task_id: input.task_id, ...result };
    });
  }

  async updateWorkLog(
    workLogId: number,
    input: UpdateWorkLogRepoInput,
    remaining: WorkLogRemainingInput,
  ): Promise<WorkLogMutationResult> {
    return this.prisma.$transaction(async (tx) => {
      const log = await tx.task_work_logs.findFirst({
        where: { work_log_id: workLogId, deleted_at: null },
        select: { task_id: true, duration_minutes: true },
      });
      if (!log) throw new TaskWorkLogNotFoundError(workLogId);
      const before = await this.lockTask(tx, log.task_id, input.allow_completed);
      const data: Record<string, unknown> = {
        edited_at: new Date(),
        edited_by: input.actor_emp_id,
        updated_by: input.actor_emp_id,
      };
      if (input.duration_minutes !== undefined) data.duration_minutes = input.duration_minutes;
      if (input.started_at !== undefined) data.started_at = input.started_at;
      if (input.category !== undefined) data.category = input.category;
      if (input.description !== undefined) data.description = input.description?.trim() || null;
      await tx.task_work_logs.update({ where: { work_log_id: workLogId }, data });
      const delta = (input.duration_minutes ?? log.duration_minutes) - log.duration_minutes;
      const result = await this.finalize(tx, before, delta, remaining, input.actor_emp_id);
      await this.writeHistory(tx, log.task_id, 'work_log_updated', input.actor_emp_id, input.history_summary, input.history_reason, workLogId);
      return { work_log_id: workLogId, task_id: log.task_id, ...result };
    });
  }

  async softDeleteWorkLog(
    workLogId: number,
    input: DeleteWorkLogRepoInput,
    remaining: WorkLogRemainingInput,
  ): Promise<WorkLogMutationResult> {
    return this.prisma.$transaction(async (tx) => {
      const log = await tx.task_work_logs.findFirst({
        where: { work_log_id: workLogId, deleted_at: null },
        select: { task_id: true, duration_minutes: true },
      });
      if (!log) throw new TaskWorkLogNotFoundError(workLogId);
      const before = await this.lockTask(tx, log.task_id, input.allow_completed);
      await tx.task_work_logs.update({
        where: { work_log_id: workLogId },
        data: { deleted_at: new Date(), deleted_by: input.actor_emp_id },
      });
      const result = await this.finalize(tx, before, -log.duration_minutes, remaining, input.actor_emp_id);
      await this.writeHistory(tx, log.task_id, 'work_log_deleted', input.actor_emp_id, input.history_summary, input.history_reason, workLogId);
      return { work_log_id: workLogId, task_id: log.task_id, ...result };
    });
  }

  getCategoryHistory(taskId: number) {
    return hasQaFailOrReopenHistoryTx(this.prisma, taskId);
  }

  async claimOverrunAlerts(taskId: number): Promise<number[]> {
    return this.prisma.$transaction((tx) => this.claimOverrunTx(tx, taskId));
  }

  private async lockTask(tx: any, taskId: number, allowCompleted?: boolean): Promise<LockedTaskState> {
    if (allowCompleted) {
      await tx.$executeRawUnsafe(`SET LOCAL app.allow_completed_work_log = 'true'`);
    }
    const rows: LockedTaskState[] = await tx.$queryRaw`
      SELECT task_id, parent_task_id, stage::text AS stage, allocated_minutes, remaining_estimate_minutes,
             actual_minutes, overrun_notified_at
      FROM tasks
      WHERE task_id = ${taskId} AND deleted_at IS NULL
      FOR UPDATE
    `;
    if (!rows[0]) throw new TaskNotFoundError(taskId);
    return rows[0];
  }

  private async finalize(
    tx: any,
    before: LockedTaskState,
    deltaMinutes: number,
    remaining: WorkLogRemainingInput,
    actorEmpId: number,
  ): Promise<{ actual_minutes: number; overrun_task_ids: number[] }> {
    const actual = await recomputeTaskActualMinutesTx(tx, before.task_id);
    const nextRemaining = applyRemainingEstimateChange({
      allocated_minutes: before.allocated_minutes,
      current_remaining_minutes: before.remaining_estimate_minutes,
      current_actual_minutes: before.actual_minutes ?? 0,
      mode: remaining.mode,
      delta_minutes: deltaMinutes,
      set_minutes: remaining.set_minutes ?? null,
    });
    const stillOver = isTaskOverEstimate({ allocated_minutes: before.allocated_minutes, actual_minutes: actual });
    await tx.tasks.update({
      where: { task_id: before.task_id },
      data: {
        actual_minutes: actual,
        remaining_estimate_minutes: nextRemaining,
        // Going back under the estimate re-arms the alert for a later overrun.
        ...(before.overrun_notified_at && !stillOver ? { overrun_notified_at: null } : {}),
        updated_at: new Date(),
        updated_by: actorEmpId,
      },
    });
    const overrun = before.stage === 'completed' ? [] : await this.claimOverrunTx(tx, before.task_id);
    return { actual_minutes: actual, overrun_task_ids: overrun };
  }

  /** The task itself (own time) and its parent (own + sub-task time vs the parent's estimate). */
  private async claimOverrunTx(tx: any, taskId: number): Promise<number[]> {
    const rows: Array<{ task_id: number }> = await tx.$queryRaw`
      UPDATE tasks p
      SET overrun_notified_at = clock_timestamp()
      WHERE p.deleted_at IS NULL
        AND p.stage <> 'completed'
        AND p.overrun_notified_at IS NULL
        AND p.allocated_minutes > 0
        AND (
          p.task_id = ${taskId}
          OR p.task_id = (SELECT parent_task_id FROM tasks WHERE task_id = ${taskId})
        )
        AND p.actual_minutes + COALESCE((
          SELECT SUM(s.actual_minutes) FROM tasks s
          WHERE s.parent_task_id = p.task_id AND s.deleted_at IS NULL
        ), 0) > p.allocated_minutes
      RETURNING p.task_id
    `;
    return rows.map((r) => Number(r.task_id));
  }

  private async writeHistory(
    tx: any,
    taskId: number,
    event: string,
    actorEmpId: number,
    summary: string | undefined,
    reason: string | null | undefined,
    workLogId: number,
  ): Promise<void> {
    if (!summary) return;
    const text = reason ? `${summary}. Reason: ${reason}` : summary;
    await tx.activity_logs.create({
      data: {
        entity_type: 'TASK',
        entity_id: taskId,
        event,
        summary: text,
        details: { note: text, work_log_id: workLogId, ...(reason ? { reason } : {}) },
        performed_by: actorEmpId,
      },
    });
  }

  async sumByProjectTasks(projectId: number) {
    const rows: any[] = await this.prisma.$queryRaw`
      SELECT
        w.task_id,
        w.employee_id,
        e.name AS employee_name,
        w.category,
        COALESCE(SUM(w.duration_minutes), 0)::int AS minutes
      FROM task_work_logs w
      JOIN tasks t ON t.task_id = w.task_id AND t.deleted_at IS NULL
      JOIN employees e ON e.emp_id = w.employee_id
      WHERE w.deleted_at IS NULL
        AND t.project_id = ${projectId}
      GROUP BY w.task_id, w.employee_id, e.name, w.category
    `;
    return rows.map((r) => ({
      task_id: Number(r.task_id),
      employee_id: Number(r.employee_id),
      employee_name: String(r.employee_name ?? 'Unknown'),
      category: r.category as WorkLogCategory,
      minutes: Number(r.minutes ?? 0),
    }));
  }
}
