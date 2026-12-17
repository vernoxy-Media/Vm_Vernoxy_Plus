import { CreateNotificationUseCase } from '../../../notifications/public-api';
import { TaskEntity } from '../../domain/entities/task.entity';
import {
  AssigneeValidationError,
  InvalidStageTransitionError,
  TaskNotFoundError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { TaskWatcherRepositoryPort } from '../../domain/ports/task-watcher.repository.port';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import { TaskAudienceService } from '../services/task-audience.service';

export interface ReopenTaskCommand {
  taskId: number;
  reason: string;
  actorEmpId: number;
  actorName: string;
  isAdmin: boolean;
}

export interface ReopenTaskResult {
  task: TaskEntity;
  reopenedParent: TaskEntity | null;
}

export class ReopenTaskUseCase {
  constructor(
    private readonly taskRepo: TaskRepositoryPort,
    private readonly createNotificationUseCase: CreateNotificationUseCase,
    private readonly watcherRepo?: TaskWatcherRepositoryPort,
    private readonly taskAudience?: TaskAudienceService,
  ) {}

  async execute(command: ReopenTaskCommand): Promise<ReopenTaskResult> {
    const existing = await this.taskRepo.findById(command.taskId);
    if (!existing) {
      throw new TaskNotFoundError(command.taskId);
    }

    const pmId = await this.taskRepo.getTaskProjectManagerId(existing.task_id);
    const isPm = pmId !== null && pmId === command.actorEmpId;
    const isReporter = existing.created_by !== null && existing.created_by === command.actorEmpId;

    if (!command.isAdmin && !isPm && !isReporter) {
      throw new TaskPermissionDeniedError(
        'Only the Reporter, Project Manager, or Admin can reopen a completed task.',
      );
    }

    const reason = (command.reason ?? '').trim();
    if (!reason) {
      throw new AssigneeValidationError('Please enter a reason for reopening this task.');
    }
    if (reason.length > 500) {
      throw new AssigneeValidationError('Reopen reason cannot exceed 500 characters.');
    }

    if (existing.stage !== 'completed') {
      throw new InvalidStageTransitionError('Only completed tasks can be reopened.');
    }

    const res = await this.taskRepo.reopenTask(existing.task_id, {
      reason,
      actor_emp_id: command.actorEmpId,
      actor_name: command.actorName,
    });

    this.notifyReopened(res.task, reason, command.actorEmpId, command.actorName).catch(() => {});
    if (res.reopenedParent) {
      this.notifyReopened(
        res.reopenedParent,
        reason,
        command.actorEmpId,
        command.actorName,
        res.task.task_code,
      ).catch(() => {});
    }

    return res;
  }

  private async notifyReopened(
    task: TaskEntity,
    reason: string,
    actorEmpId: number,
    actorName: string,
    triggeredBySubTaskCode?: string,
  ): Promise<void> {
    const recipients = new Set<number>(task.assignees.map((a) => a.employee_id));
    if (task.lead_employee_id) recipients.add(task.lead_employee_id);
    if (task.created_by) recipients.add(task.created_by);

    if (this.watcherRepo && this.taskAudience) {
      const watcherIds = await this.watcherRepo.listWatcherIds(task.task_id);
      const allowedWatchers = await this.taskAudience.filterViewableEmployeeIds(
        task.task_id,
        watcherIds,
      );
      for (const wId of allowedWatchers) recipients.add(wId);
    }

    recipients.delete(actorEmpId);
    if (recipients.size === 0) return;

    const body = triggeredBySubTaskCode
      ? `${actorName} reopened sub-task ${triggeredBySubTaskCode}, so "${task.title}" was also reopened: "${reason}"`
      : `${actorName} reopened "${task.title}": "${reason}"`;

    await this.createNotificationUseCase.executeMany(
      Array.from(recipients).map((recipientId) => ({
        recipient_id: recipientId,
        kind: 'task_reopened',
        title: `Reopened: ${task.task_code}`,
        body,
        entity_type: 'task',
        entity_id: task.task_id,
        created_by: actorEmpId,
      })),
    );
  }
}
