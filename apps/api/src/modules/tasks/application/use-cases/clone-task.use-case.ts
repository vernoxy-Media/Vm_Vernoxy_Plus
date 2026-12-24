import { TaskEntity } from '../../domain/entities/task.entity';
import {
  AssigneeValidationError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export interface CloneTaskCommand {
  taskId: number;
  title?: string;
  includeSubtasks?: boolean;
  includeLinks?: boolean;
  includeLabelsComponents?: boolean;
  actorEmpId: number;
  isAdmin: boolean;
}

/**
 * Clones an issue into the same project (or personal scope for non-project tasks).
 * Permission: Admin or project PM for project issues; Admin or creator for non-project issues.
 */
export class CloneTaskUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly taskRepo: TaskRepositoryPort,
  ) {}

  async execute(command: CloneTaskCommand): Promise<TaskEntity> {
    const { task } = await this.getTaskDetail.execute(
      command.taskId,
      command.actorEmpId,
      command.isAdmin,
    );

    if (task.parent_task_id != null) {
      throw new AssigneeValidationError('Sub-tasks cannot be cloned directly. Clone the parent issue instead.');
    }

    const canCreate =
      command.isAdmin ||
      (task.project_id != null
        ? task.project_manager_id === command.actorEmpId
        : task.created_by === command.actorEmpId);
    if (!canCreate) {
      throw new TaskPermissionDeniedError('Only Admin or the project manager can clone issues in this project');
    }

    const rawTitle = (command.title ?? `CLONE - ${task.title}`).trim();
    if (!rawTitle) {
      throw new AssigneeValidationError('Summary is required.');
    }
    const title = rawTitle.slice(0, 150);

    return this.taskRepo.cloneTask(command.taskId, {
      title,
      include_subtasks: command.includeSubtasks ?? true,
      include_links: command.includeLinks ?? true,
      include_labels_components: command.includeLabelsComponents ?? true,
      actor_emp_id: command.actorEmpId,
    });
  }
}
