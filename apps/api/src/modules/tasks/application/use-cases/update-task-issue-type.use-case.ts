import { TaskEntity } from '../../domain/entities/task.entity';
import {
  AssigneeValidationError,
  TaskCompletedLockedError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import { canEditIssueCollaborationFields } from '../../domain/services/issue-collaboration-policy';
import {
  canSetExplicitIssueType,
  formatIssueTypeHistory,
} from '../../domain/services/issue-type-rules';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export interface UpdateTaskIssueTypeCommand {
  taskId: number;
  /** null resets to default Task. */
  issueTypeId: number | null;
  actorEmpId: number;
  isAdmin: boolean;
}

/**
 * Inline Jira issue type change (Story / Task / Bug).
 * Sub-tasks always derive as Sub-task and cannot be changed.
 * Allowed for Admin, the project's PM, assignees, lead, and QA assignee on non-completed tasks.
 */
export class UpdateTaskIssueTypeUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly taskRepo: TaskRepositoryPort,
  ) {}

  async execute(command: UpdateTaskIssueTypeCommand): Promise<TaskEntity> {
    const { task } = await this.getTaskDetail.execute(command.taskId, command.actorEmpId, command.isAdmin);

    const canEdit = canEditIssueCollaborationFields({
      actorEmpId: command.actorEmpId,
      isAdmin: command.isAdmin,
      projectManagerId: task.project_manager_id ?? null,
      assigneeIds: task.assignees.map((a) => a.employee_id),
      leadEmployeeId: task.lead_employee_id,
      qaAssigneeId: task.qa_assignee_id ?? null,
    });
    if (!canEdit) {
      throw new TaskPermissionDeniedError('You do not have permission to change the issue type of this task');
    }

    if (task.stage === 'completed') {
      throw new TaskCompletedLockedError(command.taskId);
    }

    if (!canSetExplicitIssueType(task.parent_task_id)) {
      throw new AssigneeValidationError('Sub-tasks have a derived issue type and cannot be changed.');
    }

    let nextId: number | null = null;
    let nextLabel = 'Task';
    if (command.issueTypeId !== null && command.issueTypeId !== undefined) {
      const idNum = Number(command.issueTypeId);
      if (!Number.isInteger(idNum) || idNum <= 0) {
        throw new AssigneeValidationError('Please select a valid Issue Type.');
      }
      const option = await this.taskRepo.getIssueTypeOption(idNum);
      if (!option) {
        throw new AssigneeValidationError('Please select a valid Issue Type.');
      }
      nextId = option.lookup_id;
      nextLabel = option.label;
    }

    const prevId = task.issue_type_id ?? null;
    if (prevId === nextId) {
      return task;
    }

    const note = formatIssueTypeHistory(task.issue_type_label, nextLabel);
    return this.taskRepo.updateTask(command.taskId, {
      issue_type_id: nextId,
      issue_type_history_note: note,
      updated_by: command.actorEmpId,
    });
  }
}
