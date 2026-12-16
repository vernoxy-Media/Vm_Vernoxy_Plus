import { TaskEntity } from '../../domain/entities/task.entity';
import {
  AssigneeValidationError,
  TaskCompletedLockedError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { ProjectEpicRepositoryPort } from '../../domain/ports/project-epic.repository.port';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import {
  canSetExplicitEpic,
  formatEpicHistory,
} from '../../domain/services/epic-rules';
import { canEditIssueCollaborationFields } from '../../domain/services/issue-collaboration-policy';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export interface UpdateTaskEpicCommand {
  taskId: number;
  epicId: number | null;
  actorEmpId: number;
  isAdmin: boolean;
}

export class UpdateTaskEpicUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly taskRepo: TaskRepositoryPort,
    private readonly epicRepo: ProjectEpicRepositoryPort,
  ) {}

  async execute(command: UpdateTaskEpicCommand): Promise<TaskEntity> {
    const { task } = await this.getTaskDetail.execute(
      command.taskId,
      command.actorEmpId,
      command.isAdmin,
    );

    const canEdit = canEditIssueCollaborationFields({
      actorEmpId: command.actorEmpId,
      isAdmin: command.isAdmin,
      projectManagerId: task.project_manager_id ?? null,
      assigneeIds: task.assignees.map((a) => a.employee_id),
      leadEmployeeId: task.lead_employee_id,
      qaAssigneeId: task.qa_assignee_id ?? null,
    });
    if (!canEdit) {
      throw new TaskPermissionDeniedError(
        'You do not have permission to change the epic of this task',
      );
    }

    if (task.stage === 'completed') {
      throw new TaskCompletedLockedError(command.taskId);
    }

    if (!canSetExplicitEpic(task.parent_task_id)) {
      throw new AssigneeValidationError(
        'Sub-tasks inherit their epic from the parent task and cannot set one directly.',
      );
    }

    let nextEpic: { epic_id: number; epic_key: string; name: string } | null = null;
    if (command.epicId !== null && command.epicId !== undefined) {
      if (!task.project_id) {
        throw new AssigneeValidationError('Only project tasks can be linked to a project epic.');
      }
      const idNum = Number(command.epicId);
      if (!Number.isInteger(idNum) || idNum <= 0) {
        throw new AssigneeValidationError('Please select a valid Epic.');
      }
      const found = await this.epicRepo.findSummaryById(idNum);
      if (!found || found.project_id !== task.project_id) {
        throw new AssigneeValidationError('Selected epic does not belong to this project.');
      }
      nextEpic = {
        epic_id: found.epic_id,
        epic_key: found.epic_key,
        name: found.name,
      };
    }

    const prevId = task.epic_id ?? null;
    const nextId = nextEpic?.epic_id ?? null;
    if (prevId === nextId) {
      return task;
    }

    const prevLabel =
      task.epic_key && task.epic_name
        ? { epic_key: task.epic_key, name: task.epic_name }
        : null;
    const note = formatEpicHistory(prevLabel, nextEpic);

    return this.taskRepo.updateTask(command.taskId, {
      epic_id: nextId,
      epic_history_note: note,
      updated_by: command.actorEmpId,
    });
  }
}
