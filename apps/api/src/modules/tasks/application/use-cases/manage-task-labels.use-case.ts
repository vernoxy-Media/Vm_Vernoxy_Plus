import { TaskLabelEntity } from '../../domain/entities/task-label.entity';
import {
  TaskLabelValidationError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { TaskLabelRepositoryPort } from '../../domain/ports/task-label.repository.port';
import {
  canEditIssueCollaborationFields,
  MAX_LABELS_PER_TASK,
} from '../../domain/services/issue-collaboration-policy';
import { TaskAudienceService } from '../services/task-audience.service';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export interface TaskLabelsMutationResult {
  task_id: number;
  project_id: number;
  labels: TaskLabelEntity[];
  viewer_emp_ids: number[];
}

export class AttachTaskLabelUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly labelRepo: TaskLabelRepositoryPort,
    private readonly taskAudience: TaskAudienceService,
  ) {}

  async execute(command: {
    taskId: number;
    labelId: number;
    actorEmpId: number;
    isAdmin: boolean;
    automationContext?: import('../../domain/ports/automation-event.port').TaskAutomationContext;
  }): Promise<TaskLabelsMutationResult> {
    const { task } = await this.getTaskDetail.execute(
      command.taskId,
      command.actorEmpId,
      command.isAdmin,
    );

    if (task.project_id == null) {
      throw new TaskLabelValidationError('Labels are only supported on project tasks');
    }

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
        'You do not have permission to edit labels on this task',
      );
    }

    const label = await this.labelRepo.findLabelById(command.labelId);
    if (!label || label.project_id !== task.project_id) {
      throw new TaskLabelValidationError('Label does not exist in this project');
    }

    const existing = await this.labelRepo.listTaskLabels(command.taskId);
    if (
      !existing.some((l) => l.label_id === command.labelId) &&
      existing.length >= MAX_LABELS_PER_TASK
    ) {
      throw new TaskLabelValidationError(
        `A task can have at most ${MAX_LABELS_PER_TASK} labels`,
      );
    }

    const labels = await this.labelRepo.attachLabelToTask(
      command.taskId,
      command.labelId,
      command.actorEmpId,
      command.automationContext,
    );
    const { viewer_emp_ids } = await this.taskAudience.getTaskProjectAndViewers(command.taskId);

    return {
      task_id: command.taskId,
      project_id: task.project_id,
      labels,
      viewer_emp_ids,
    };
  }
}

export class DetachTaskLabelUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly labelRepo: TaskLabelRepositoryPort,
    private readonly taskAudience: TaskAudienceService,
  ) {}

  async execute(command: {
    taskId: number;
    labelId: number;
    actorEmpId: number;
    isAdmin: boolean;
    automationContext?: import('../../domain/ports/automation-event.port').TaskAutomationContext;
  }): Promise<TaskLabelsMutationResult> {
    const { task } = await this.getTaskDetail.execute(
      command.taskId,
      command.actorEmpId,
      command.isAdmin,
    );

    if (task.project_id == null) {
      throw new TaskLabelValidationError('Labels are only supported on project tasks');
    }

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
        'You do not have permission to edit labels on this task',
      );
    }

    const labels = await this.labelRepo.detachLabelFromTask(
      command.taskId,
      command.labelId,
      command.actorEmpId,
      command.automationContext,
    );
    const { viewer_emp_ids } = await this.taskAudience.getTaskProjectAndViewers(command.taskId);

    return {
      task_id: command.taskId,
      project_id: task.project_id,
      labels,
      viewer_emp_ids,
    };
  }
}

export class ListVisibleLabelNamesUseCase {
  constructor(private readonly labelRepo: TaskLabelRepositoryPort) {}

  async execute(actorEmpId: number, isAdmin: boolean): Promise<string[]> {
    return this.labelRepo.listVisibleLabelNamesForEmployee(actorEmpId, isAdmin);
  }
}
