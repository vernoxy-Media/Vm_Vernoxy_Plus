import { TaskEntity } from '../../domain/entities/task.entity';
import {
  AssigneeValidationError,
  TaskCompletedLockedError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import { canEditIssueCollaborationFields } from '../../domain/services/issue-collaboration-policy';
import { formatStoryPointsHistory, parseStoryPoints } from '../../domain/services/story-points';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export interface UpdateTaskStoryPointsCommand {
  taskId: number;
  /** null clears the estimate. */
  storyPoints: unknown;
  actorEmpId: number;
  isAdmin: boolean;
}

/**
 * Jira-style "Story point estimate": the people working on the issue estimate it, not only the PM.
 * Allowed for Admin, the project's PM, assignees, the lead and the QA assignee (same policy as labels),
 * and only if they can open the task. Approved (completed) tasks stay locked.
 */
export class UpdateTaskStoryPointsUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly taskRepo: TaskRepositoryPort,
  ) {}

  async execute(command: UpdateTaskStoryPointsCommand): Promise<TaskEntity> {
    // Throws TaskNotFound / TaskPermissionDenied when the actor cannot open the task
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
      throw new TaskPermissionDeniedError('You do not have permission to estimate this task');
    }

    if (task.stage === 'completed') {
      throw new TaskCompletedLockedError(command.taskId);
    }

    const next = parseStoryPoints(command.storyPoints);
    if (next === undefined) {
      throw new AssigneeValidationError('Story points are required (send null to clear the estimate).');
    }

    const note = formatStoryPointsHistory(task.story_points, next);
    if (!note) return task; // unchanged: no write, no history

    return this.taskRepo.updateTask(command.taskId, {
      story_points: next,
      story_points_history_note: note,
      updated_by: command.actorEmpId,
    });
  }
}
