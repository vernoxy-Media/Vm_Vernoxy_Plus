import { TaskEntity } from '../../domain/entities/task.entity';
import {
  AssigneeValidationError,
  TaskCompletedLockedError,
  TaskNotFoundError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';
import type { TaskEmailOutboxService } from '../services/task-email-outbox.service';

export interface MoveTaskProjectPreviewCommand {
  taskId: number;
  targetProjectId: number;
  actorEmpId: number;
  isAdmin: boolean;
}

export interface MoveTaskProjectCommand {
  taskId: number;
  targetProjectId: number;
  actorEmpId: number;
  isAdmin: boolean;
}

/**
 * Moves a top-level project issue (and all its sub-tasks) to another project.
 * Permission: Admin or Project Manager of BOTH source and target projects.
 */
export class MoveTaskProjectUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly taskRepo: TaskRepositoryPort,
    private readonly emailOutbox?: TaskEmailOutboxService,
  ) {}

  private async validateMove(
    taskId: number,
    targetProjectId: number,
    actorEmpId: number,
    isAdmin: boolean,
  ): Promise<{
    task: TaskEntity;
    preview: NonNullable<Awaited<ReturnType<TaskRepositoryPort['getMoveProjectPreview']>>>;
  }> {
    const { task } = await this.getTaskDetail.execute(taskId, actorEmpId, isAdmin);

    if (task.project_id == null) {
      throw new AssigneeValidationError('Only project issues can be moved between projects.');
    }
    if (task.parent_task_id != null) {
      throw new AssigneeValidationError('Sub-tasks move with their parent issue and cannot be moved alone.');
    }
    if (task.stage === 'completed') {
      throw new TaskCompletedLockedError(taskId);
    }
    if (task.project_id === targetProjectId) {
      throw new AssigneeValidationError('Please select a different target project.');
    }

    const hasRunningTimer =
      task.is_timer_running || (task.sub_tasks ?? []).some((s) => Boolean(s.is_timer_running));
    if (hasRunningTimer) {
      throw new AssigneeValidationError('Stop any running timer on this issue or its sub-tasks before moving.');
    }

    const preview = await this.taskRepo.getMoveProjectPreview(taskId, targetProjectId);
    if (!preview) {
      throw new TaskNotFoundError(targetProjectId);
    }

    const isSourceManager = isAdmin || task.project_manager_id === actorEmpId;
    const isTargetManager = isAdmin || preview.target_project_manager_id === actorEmpId;
    if (!isSourceManager || !isTargetManager) {
      throw new TaskPermissionDeniedError(
        'You must be Admin or Project Manager of both the source and target projects to move this issue',
      );
    }

    return { task, preview };
  }

  async getPreview(command: MoveTaskProjectPreviewCommand) {
    const { preview } = await this.validateMove(
      command.taskId,
      command.targetProjectId,
      command.actorEmpId,
      command.isAdmin,
    );
    return preview;
  }

  async execute(command: MoveTaskProjectCommand) {
    const { task } = await this.validateMove(
      command.taskId,
      command.targetProjectId,
      command.actorEmpId,
      command.isAdmin,
    );
    const res = await this.taskRepo.moveTaskToProject(command.taskId, {
      target_project_id: command.targetProjectId,
      actor_emp_id: command.actorEmpId,
    });
    if (this.emailOutbox) {
      const recipients = Array.from(
        new Set([
          ...task.assignees.map((a) => a.employee_id),
          ...(task.created_by ? [task.created_by] : []),
        ]),
      );
      await this.emailOutbox
        .enqueue({
          recipientIds: recipients,
          actorId: command.actorEmpId,
          eventKey: 'issue_moved',
          taskId: res.task.task_id,
          taskCode: res.new_task_code,
          taskTitle: res.task.title,
          summaryLine: `Moved issue from ${res.old_task_code} to ${res.new_task_code}`,
        })
        .catch(() => {});
    }
    return res;
  }
}
