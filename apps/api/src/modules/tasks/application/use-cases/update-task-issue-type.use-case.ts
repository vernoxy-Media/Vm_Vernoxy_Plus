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
  issueTypeId?: number | null;
  /** True to convert a top-level task to a sub-task; false to convert a sub-task to a top-level task. */
  convertToSubtask?: boolean;
  /** Target parent task ID when convertToSubtask is true. */
  parentTaskId?: number | null;
  actorEmpId: number;
  isAdmin: boolean;
}

/**
 * Inline Jira issue type change (Story / Task / Bug) and hierarchy conversion
 * (Task/Story/Bug → Sub-task, Sub-task → Task/Story/Bug).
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

    // 1. Convert top-level issue -> Sub-task
    if (command.convertToSubtask === true) {
      if (task.parent_task_id != null) {
        throw new AssigneeValidationError('This issue is already a sub-task.');
      }
      if (task.has_sub_tasks || (task.sub_tasks?.length ?? 0) > 0) {
        throw new AssigneeValidationError('Cannot convert an issue that has sub-tasks into a sub-task.');
      }
      const parentId = Number(command.parentTaskId);
      if (!Number.isInteger(parentId) || parentId <= 0) {
        throw new AssigneeValidationError('Please select a parent issue.');
      }
      if (parentId === task.task_id) {
        throw new AssigneeValidationError('An issue cannot be its own parent.');
      }
      const parent = await this.taskRepo.findById(parentId);
      if (!parent) {
        throw new AssigneeValidationError('Parent issue not found.');
      }
      if (parent.parent_task_id != null) {
        throw new AssigneeValidationError('Cannot convert into a sub-task of another sub-task.');
      }
      if (parent.stage === 'completed') {
        throw new AssigneeValidationError('Cannot convert into a sub-task of a completed issue.');
      }
      if ((parent.project_id ?? null) !== (task.project_id ?? null)) {
        throw new AssigneeValidationError('Parent issue must be in the same project.');
      }

      const prevLabel = task.issue_type_label || 'Task';
      const note = `Converted ${prevLabel} → Sub-task under ${parent.task_code}`;
      return this.taskRepo.convertTaskHierarchyType(command.taskId, {
        convert_to_subtask: true,
        parent_task_id: parent.task_id,
        issue_type_id: null,
        history_note: note,
        actor_emp_id: command.actorEmpId,
      });
    }

    // 2. Convert Sub-task -> top-level issue (Task / Story / Bug)
    if (task.parent_task_id != null) {
      if (command.convertToSubtask !== false) {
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
      const note = `Converted Sub-task → ${nextLabel}`;
      return this.taskRepo.convertTaskHierarchyType(command.taskId, {
        convert_to_subtask: false,
        parent_task_id: null,
        issue_type_id: nextId,
        history_note: note,
        actor_emp_id: command.actorEmpId,
      });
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
