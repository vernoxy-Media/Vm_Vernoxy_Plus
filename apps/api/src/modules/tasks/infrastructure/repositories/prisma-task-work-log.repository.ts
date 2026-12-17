import { Inject, Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { FileStoragePort, STORAGE_TOKENS } from '../../../storage/public-api';
import type {
  TaskCategoryTotals,
  TaskWorkLogEntryEntity,
  WorkLogCategory,
  WorkLogSource,
} from '../../domain/entities/task-work-log.entity';
import type { TaskWorkLogRepositoryPort } from '../../domain/ports/task-work-log.repository.port';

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
