import { TaskEntity } from '../../domain/entities/task.entity';
import {
  AssigneeValidationError,
  TaskCompletedLockedError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import type { TimeTrackingSettingsPort } from '../../domain/ports/time-tracking-settings.port';
import {
  DEFAULT_WORKING_HOURS,
  formatJiraDuration,
  parseJiraDuration,
  type WorkingHoursConfig,
} from '../../domain/services/duration-format';
import {
  canEditTaskEstimates,
  isTaskOverEstimate,
  MAX_ORIGINAL_ESTIMATE_MINUTES,
  MAX_QA_ESTIMATE_MINUTES,
  MAX_REMAINING_ESTIMATE_MINUTES,
} from '../../domain/services/time-tracking-rules';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export interface UpdateTaskEstimatesCommand {
  taskId: number;
  allocated_minutes?: number | null;
  allocated_duration?: string | null;
  remaining_estimate_minutes?: number | null;
  remaining_duration?: string | null;
  qa_estimate_minutes?: number | null;
  qa_duration?: string | null;
  actorEmpId: number;
  isAdmin: boolean;
}

function formatEstimateForHistory(
  minutes: number | null | undefined,
  cfg: WorkingHoursConfig,
): string {
  if (minutes === null || minutes === undefined) return 'None';
  if (minutes === 0) return '0m';
  return formatJiraDuration(minutes, cfg);
}

export class UpdateTaskEstimatesUseCase {
  constructor(
    private readonly getTaskDetailUseCase: GetTaskDetailUseCase,
    private readonly taskRepo: TaskRepositoryPort,
    private readonly timeTrackingSettings?: TimeTrackingSettingsPort,
  ) {}

  async execute(
    cmd: UpdateTaskEstimatesCommand,
  ): Promise<{ task: TaskEntity; updatedParent: TaskEntity | null }> {
    const { task } = await this.getTaskDetailUseCase.execute(cmd.taskId, cmd.actorEmpId, cmd.isAdmin);
    if (task.stage === 'completed') {
      throw new TaskCompletedLockedError(cmd.taskId);
    }

    const settings: WorkingHoursConfig = this.timeTrackingSettings
      ? await this.timeTrackingSettings.getSettings()
      : DEFAULT_WORKING_HOURS;

    const assigneeIds = task.assignees.map((a) => a.employee_id);
    const projectManagerId = task.project_manager_id ?? null;
    const leadEmployeeId = task.lead_employee_id ?? null;
    const qaAssigneeId = task.qa_assignee_id ?? null;

    const historyNotes: string[] = [];
    let nextAllocated: number | null | undefined = undefined;
    let nextRemaining: number | null | undefined = undefined;
    let nextQa: number | null | undefined = undefined;
    let nextOverrunNotifiedAt: Date | null | undefined = undefined;

    if (cmd.allocated_duration !== undefined || cmd.allocated_minutes !== undefined) {
      if (
        !canEditTaskEstimates({
          actorEmpId: cmd.actorEmpId,
          isAdmin: cmd.isAdmin,
          projectManagerId,
          leadEmployeeId,
          assigneeIds,
          qaAssigneeId,
          field: 'original',
        })
      ) {
        throw new TaskPermissionDeniedError(
          'Only Admin, project PM, task lead, or assignees can update the Original estimate.',
        );
      }

      if (task.has_sub_tasks || (task.sub_tasks_count ?? 0) > 0) {
        throw new AssigneeValidationError(
          'Original estimate for a task with sub-tasks is calculated as the sum of its sub-tasks.',
        );
      }

      if (cmd.allocated_duration !== undefined) {
        const parsed = parseJiraDuration(cmd.allocated_duration, {
          allowZero: false,
          maxMinutes: MAX_ORIGINAL_ESTIMATE_MINUTES,
          config: settings,
        });
        if (!parsed.valid) {
          throw new AssigneeValidationError(parsed.error ?? 'Invalid Original estimate duration.');
        }
        nextAllocated = parsed.minutes;
      } else if (cmd.allocated_minutes !== null) {
        const val = Number(cmd.allocated_minutes);
        if (!Number.isInteger(val) || val < 1 || val > MAX_ORIGINAL_ESTIMATE_MINUTES) {
          throw new AssigneeValidationError(
            `Original estimate must be an integer between 1 and ${MAX_ORIGINAL_ESTIMATE_MINUTES} minutes, or cleared.`,
          );
        }
        nextAllocated = val;
      } else {
        nextAllocated = null;
      }

      if (nextAllocated !== (task.allocated_minutes ?? null)) {
        historyNotes.push(
          `Original estimate updated from ${formatEstimateForHistory(task.allocated_minutes, settings)} to ${formatEstimateForHistory(nextAllocated, settings)}`,
        );
        if (
          task.overrun_notified_at != null &&
          !isTaskOverEstimate({
            allocated_minutes: nextAllocated,
            actual_minutes: task.actual_minutes ?? 0,
          })
        ) {
          nextOverrunNotifiedAt = null;
        }
      }
    }

    if (cmd.remaining_duration !== undefined || cmd.remaining_estimate_minutes !== undefined) {
      if (
        !canEditTaskEstimates({
          actorEmpId: cmd.actorEmpId,
          isAdmin: cmd.isAdmin,
          projectManagerId,
          leadEmployeeId,
          assigneeIds,
          qaAssigneeId,
          field: 'remaining',
        })
      ) {
        throw new TaskPermissionDeniedError(
          'Only Admin, project PM, task lead, or assignees can update the Remaining estimate.',
        );
      }

      if (cmd.remaining_duration !== undefined) {
        const parsed = parseJiraDuration(cmd.remaining_duration, {
          allowZero: true,
          maxMinutes: MAX_REMAINING_ESTIMATE_MINUTES,
          config: settings,
        });
        if (!parsed.valid) {
          throw new AssigneeValidationError(parsed.error ?? 'Invalid Remaining estimate duration.');
        }
        nextRemaining = parsed.minutes;
      } else if (cmd.remaining_estimate_minutes !== null) {
        const val = Number(cmd.remaining_estimate_minutes);
        if (!Number.isInteger(val) || val < 0 || val > MAX_REMAINING_ESTIMATE_MINUTES) {
          throw new AssigneeValidationError(
            `Remaining estimate must be an integer between 0 and ${MAX_REMAINING_ESTIMATE_MINUTES} minutes, or cleared.`,
          );
        }
        nextRemaining = val;
      } else {
        nextRemaining = null;
      }

      if (nextRemaining !== (task.remaining_estimate_minutes ?? null)) {
        historyNotes.push(
          `Remaining estimate updated from ${formatEstimateForHistory(task.remaining_estimate_minutes, settings)} to ${formatEstimateForHistory(nextRemaining, settings)}`,
        );
      }
    }

    if (cmd.qa_duration !== undefined || cmd.qa_estimate_minutes !== undefined) {
      if (
        !canEditTaskEstimates({
          actorEmpId: cmd.actorEmpId,
          isAdmin: cmd.isAdmin,
          projectManagerId,
          leadEmployeeId,
          assigneeIds,
          qaAssigneeId,
          field: 'qa',
        })
      ) {
        throw new TaskPermissionDeniedError(
          'Only Admin, project PM, task lead, assignees, or the QA assignee can update the QA estimate.',
        );
      }

      if (cmd.qa_duration !== undefined) {
        const parsed = parseJiraDuration(cmd.qa_duration, {
          allowZero: true,
          maxMinutes: MAX_QA_ESTIMATE_MINUTES,
          config: settings,
        });
        if (!parsed.valid) {
          throw new AssigneeValidationError(parsed.error ?? 'Invalid QA estimate duration.');
        }
        nextQa = parsed.minutes;
      } else if (cmd.qa_estimate_minutes !== null) {
        const val = Number(cmd.qa_estimate_minutes);
        if (!Number.isInteger(val) || val < 0 || val > MAX_QA_ESTIMATE_MINUTES) {
          throw new AssigneeValidationError(
            `QA estimate must be an integer between 0 and ${MAX_QA_ESTIMATE_MINUTES} minutes, or cleared.`,
          );
        }
        nextQa = val;
      } else {
        nextQa = null;
      }

      if (nextQa !== (task.qa_estimate_minutes ?? null)) {
        historyNotes.push(
          `QA estimate updated from ${formatEstimateForHistory(task.qa_estimate_minutes, settings)} to ${formatEstimateForHistory(nextQa, settings)}`,
        );
      }
    }

    if (historyNotes.length === 0) {
      return { task, updatedParent: null };
    }

    return this.taskRepo.updateTaskEstimates(cmd.taskId, {
      allocated_minutes: nextAllocated,
      remaining_estimate_minutes: nextRemaining,
      qa_estimate_minutes: nextQa,
      overrun_notified_at: nextOverrunNotifiedAt,
      actor_emp_id: cmd.actorEmpId,
      history_notes: historyNotes,
    });
  }
}
