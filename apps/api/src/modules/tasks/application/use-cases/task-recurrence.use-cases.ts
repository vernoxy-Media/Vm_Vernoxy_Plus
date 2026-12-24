import { AccessPolicy } from '../../../auth/public-api';
import type {
  RecurrenceEndType,
  RecurrenceFrequency,
  TaskRecurrenceEntity,
} from '../../domain/entities/task-recurrence.entity';
import {
  TaskPermissionDeniedError,
  TaskRecurrenceNotFoundError,
  TaskRecurrenceValidationError,
} from '../../domain/errors/task.errors';
import type { ProjectScopePort } from '../../domain/ports/project-scope.port';
import type { TaskRecurrenceRepositoryPort } from '../../domain/ports/task-recurrence.repository.port';
import {
  addDaysToIso,
  computeNextNDates,
  findNextOccurrenceOnOrAfter,
  formatRecurrenceSummary,
  parseIsoDateUtc,
  pickLatestMissedAndNextRun,
  toIstDateString,
} from '../../domain/services/recurrence-schedule';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

function enrichRecurrence(r: TaskRecurrenceEntity): TaskRecurrenceEntity {
  return {
    ...r,
    summary_text: formatRecurrenceSummary(r),
    next_dates: computeNextNDates(r, 3),
  };
}

export class ListProjectRecurrencesUseCase {
  constructor(
    private readonly repo: TaskRecurrenceRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    projectId: number;
    actorEmpId: number;
  }): Promise<TaskRecurrenceEntity[]> {
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const project = await this.projectScope.getAccessibleProject(
      input.projectId,
      input.actorEmpId,
      isAdmin,
    );
    if (!project) {
      throw new TaskPermissionDeniedError('You do not have access to this project.');
    }
    const rows = await this.repo.listByProject(input.projectId);
    return rows.map(enrichRecurrence);
  }
}

export class GetTaskRecurrenceUseCase {
  constructor(
    private readonly repo: TaskRecurrenceRepositoryPort,
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    taskId: number;
    actorEmpId: number;
  }): Promise<TaskRecurrenceEntity | null> {
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    await this.getTaskDetail.execute(input.taskId, input.actorEmpId, isAdmin);
    const row = await this.repo.findByTemplateTaskId(input.taskId);
    return row ? enrichRecurrence(row) : null;
  }
}

export class UpsertTaskRecurrenceUseCase {
  constructor(
    private readonly repo: TaskRecurrenceRepositoryPort,
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    taskId: number;
    frequency: RecurrenceFrequency;
    interval_count: number;
    days_of_week?: number[] | null;
    day_of_month?: number | null;
    is_last_day_of_month?: boolean;
    start_date: string;
    end_type: RecurrenceEndType;
    end_date?: string | null;
    max_occurrences?: number | null;
    due_offset_days?: number;
    actorEmpId: number;
  }): Promise<TaskRecurrenceEntity> {
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const { task } = await this.getTaskDetail.execute(input.taskId, input.actorEmpId, isAdmin);

    if (!task.project_id) {
      throw new TaskRecurrenceValidationError('Only project issues can have a recurring schedule.');
    }
    if (task.parent_task_id != null) {
      throw new TaskRecurrenceValidationError('Sub-tasks cannot have their own recurring schedule.');
    }

    const project = await this.projectScope.getAccessibleProject(
      task.project_id,
      input.actorEmpId,
      isAdmin,
    );
    if (!project || (!isAdmin && !project.is_pm)) {
      throw new TaskPermissionDeniedError('Only project PMs or Admins can manage recurring rules.');
    }

    parseIsoDateUtc(input.start_date);
    if (input.end_type === 'on_date') {
      if (!input.end_date) {
        throw new TaskRecurrenceValidationError('end_date is required when end_type is on_date.');
      }
      parseIsoDateUtc(input.end_date);
      if (input.end_date < input.start_date) {
        throw new TaskRecurrenceValidationError('end_date cannot be before start_date.');
      }
    }
    if (input.end_type === 'after_count' && (!input.max_occurrences || input.max_occurrences < 1)) {
      throw new TaskRecurrenceValidationError('max_occurrences must be >= 1.');
    }

    const daysOfWeek =
      input.frequency === 'weekly'
        ? Array.from(new Set((input.days_of_week ?? []).map(Number))).filter(
            (d) => Number.isInteger(d) && d >= 0 && d <= 6,
          )
        : null;
    if (input.frequency === 'weekly' && (!daysOfWeek || daysOfWeek.length === 0)) {
      throw new TaskRecurrenceValidationError('Select at least one day of the week.');
    }

    const isLastDay = input.frequency === 'monthly' && Boolean(input.is_last_day_of_month);
    const dayOfMonth =
      input.frequency === 'monthly' && !isLastDay
        ? (input.day_of_month ?? parseIsoDateUtc(input.start_date).getUTCDate())
        : null;

    const todayIso = toIstDateString(new Date());
    const fromIso = input.start_date >= todayIso ? input.start_date : todayIso;
    const nextRunDate = findNextOccurrenceOnOrAfter(
      {
        frequency: input.frequency,
        interval_count: input.interval_count,
        days_of_week: daysOfWeek,
        day_of_month: dayOfMonth,
        is_last_day_of_month: isLastDay,
        start_date: input.start_date,
        end_type: input.end_type,
        end_date: input.end_type === 'on_date' ? (input.end_date ?? null) : null,
      },
      fromIso,
    );

    const saved = await this.repo.upsertForTemplate({
      project_id: task.project_id,
      template_task_id: task.task_id,
      frequency: input.frequency,
      interval_count: input.interval_count,
      days_of_week: daysOfWeek,
      day_of_month: dayOfMonth,
      is_last_day_of_month: isLastDay,
      start_date: input.start_date,
      end_type: input.end_type,
      end_date: input.end_type === 'on_date' ? (input.end_date ?? null) : null,
      max_occurrences: input.end_type === 'after_count' ? (input.max_occurrences ?? null) : null,
      due_offset_days: input.due_offset_days ?? 0,
      next_run_date: nextRunDate,
      actor_emp_id: input.actorEmpId,
    });

    return enrichRecurrence(saved);
  }
}

export class UpdateTaskRecurrenceStatusUseCase {
  constructor(
    private readonly repo: TaskRecurrenceRepositoryPort,
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    taskId: number;
    status: 'active' | 'paused';
    pause_reason?: string | null;
    actorEmpId: number;
  }): Promise<TaskRecurrenceEntity> {
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const { task } = await this.getTaskDetail.execute(input.taskId, input.actorEmpId, isAdmin);
    if (!task.project_id) throw new TaskRecurrenceNotFoundError(input.taskId);

    const project = await this.projectScope.getAccessibleProject(
      task.project_id,
      input.actorEmpId,
      isAdmin,
    );
    if (!project || (!isAdmin && !project.is_pm)) {
      throw new TaskPermissionDeniedError('Only project PMs or Admins can manage recurring rules.');
    }

    const updated = await this.repo.setStatus(
      input.taskId,
      input.status,
      input.status === 'paused' ? (input.pause_reason?.trim() || 'Paused manually') : null,
      input.actorEmpId,
    );
    return enrichRecurrence(updated);
  }
}

export class DeleteTaskRecurrenceUseCase {
  constructor(
    private readonly repo: TaskRecurrenceRepositoryPort,
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: { taskId: number; actorEmpId: number }): Promise<void> {
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const { task } = await this.getTaskDetail.execute(input.taskId, input.actorEmpId, isAdmin);
    if (!task.project_id) throw new TaskRecurrenceNotFoundError(input.taskId);

    const project = await this.projectScope.getAccessibleProject(
      task.project_id,
      input.actorEmpId,
      isAdmin,
    );
    if (!project || (!isAdmin && !project.is_pm)) {
      throw new TaskPermissionDeniedError('Only project PMs or Admins can delete recurring rules.');
    }

    await this.repo.softDeleteForTemplate(input.taskId, input.actorEmpId);
  }
}

/**
 * Job use case: processes all due active recurring rules for a given `now` (testable with a fixed Date).
 */
export class ProcessTaskRecurrencesUseCase {
  constructor(private readonly repo: TaskRecurrenceRepositoryPort) {}

  async execute(now: Date = new Date()): Promise<{
    processed: number;
    createdTaskIds: number[];
    errors: Array<{ recurrenceId: number; error: string }>;
  }> {
    const todayIso = toIstDateString(now);
    const dueRules = await this.repo.findDueActiveRules(todayIso);
    const createdTaskIds: number[] = [];
    const errors: Array<{ recurrenceId: number; error: string }> = [];

    for (const rule of dueRules) {
      try {
        const plan = pickLatestMissedAndNextRun(
          {
            frequency: rule.frequency,
            interval_count: rule.interval_count,
            days_of_week: rule.days_of_week,
            day_of_month: rule.day_of_month,
            is_last_day_of_month: rule.is_last_day_of_month,
            start_date: rule.start_date,
            end_type: rule.end_type,
            end_date: rule.end_date,
            max_occurrences: rule.max_occurrences,
            occurrences_created: rule.occurrences_created,
            next_run_date: rule.next_run_date,
          },
          todayIso,
        );

        if (!plan.latestMissedDate) {
          if (plan.completed) {
            await this.repo.pauseWithReason(rule.recurrence_id, 'Schedule ended');
          }
          continue;
        }

        const dueDate =
          rule.due_offset_days > 0
            ? addDaysToIso(plan.latestMissedDate, rule.due_offset_days)
            : plan.latestMissedDate;

        const res = await this.repo.executeOccurrence({
          recurrence: rule,
          occurrenceDate: plan.latestMissedDate,
          dueDate,
          nextRunDate: plan.nextRunDate,
          completed: plan.completed,
        });

        if (res.createdTaskId != null) {
          createdTaskIds.push(res.createdTaskId);
        }
      } catch (err: any) {
        const msg = err?.message ? String(err.message).slice(0, 500) : 'Unknown error';
        errors.push({ recurrenceId: rule.recurrence_id, error: msg });
        await this.repo.recordRunError(rule.recurrence_id, msg).catch(() => {});
      }
    }

    return { processed: dueRules.length, createdTaskIds, errors };
  }
}
