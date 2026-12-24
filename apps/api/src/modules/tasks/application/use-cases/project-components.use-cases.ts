import { AccessPolicy } from '../../../auth/public-api';
import {
  ProjectComponentEntity,
  TaskComponentSummary,
} from '../../domain/entities/project-component.entity';
import {
  ProjectComponentNotFoundError,
  ProjectComponentValidationError,
  TaskCompletedLockedError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { ProjectComponentRepositoryPort } from '../../domain/ports/project-component.repository.port';
import { ProjectScopePort } from '../../domain/ports/project-scope.port';
import { canEditIssueCollaborationFields } from '../../domain/services/issue-collaboration-policy';
import {
  validateComponentName,
  validateDefaultAssigneeRule,
} from '../../domain/services/project-component-rules';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export class ListProjectComponentsUseCase {
  constructor(
    private readonly componentRepo: ProjectComponentRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    projectId: number;
    actorEmpId: number;
  }): Promise<ProjectComponentEntity[]> {
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const project = await this.projectScope.getAccessibleProject(
      input.projectId,
      input.actorEmpId,
      isAdmin,
    );
    if (!project) {
      throw new TaskPermissionDeniedError(
        'You do not have access to this project.',
      );
    }
    return this.componentRepo.listByProject(input.projectId);
  }
}

export class CreateProjectComponentUseCase {
  constructor(
    private readonly componentRepo: ProjectComponentRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    projectId: number;
    name: unknown;
    description?: string | null;
    lead_emp_id?: number | null;
    default_assignee?: unknown;
    actorEmpId: number;
  }): Promise<ProjectComponentEntity> {
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const project = await this.projectScope.getAccessibleProject(
      input.projectId,
      input.actorEmpId,
      isAdmin,
    );
    if (!project || (!isAdmin && !project.is_pm)) {
      throw new TaskPermissionDeniedError(
        'Only project PMs or Admins can create components.',
      );
    }

    const name = validateComponentName(input.name);
    const defaultAssignee = validateDefaultAssigneeRule(input.default_assignee);
    const leadEmpId =
      input.lead_emp_id !== undefined && input.lead_emp_id !== null
        ? Number(input.lead_emp_id)
        : null;
    if (leadEmpId !== null && !project.member_ids.includes(leadEmpId)) {
      throw new ProjectComponentValidationError(
        'Component lead must be an active member of this project.',
      );
    }

    const description =
      typeof input.description === 'string' && input.description.trim()
        ? input.description.trim()
        : null;

    return this.componentRepo.create({
      projectId: input.projectId,
      name,
      description,
      leadEmpId,
      defaultAssignee,
      actorEmpId: input.actorEmpId,
    });
  }
}

export class UpdateProjectComponentUseCase {
  constructor(
    private readonly componentRepo: ProjectComponentRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    projectId?: number;
    componentId: number;
    name?: unknown;
    description?: string | null;
    lead_emp_id?: number | null;
    default_assignee?: unknown;
    actorEmpId: number;
  }): Promise<ProjectComponentEntity> {
    const existing = await this.componentRepo.findById(input.componentId);
    if (
      !existing ||
      (input.projectId !== undefined && existing.project_id !== input.projectId)
    ) {
      throw new ProjectComponentNotFoundError(input.componentId);
    }

    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const project = await this.projectScope.getAccessibleProject(
      existing.project_id,
      input.actorEmpId,
      isAdmin,
    );
    if (!project || (!isAdmin && !project.is_pm)) {
      throw new TaskPermissionDeniedError(
        'Only project PMs or Admins can update components.',
      );
    }

    const name =
      input.name !== undefined ? validateComponentName(input.name) : undefined;
    const defaultAssignee =
      input.default_assignee !== undefined
        ? validateDefaultAssigneeRule(input.default_assignee)
        : undefined;

    let leadEmpId: number | null | undefined;
    if (input.lead_emp_id !== undefined) {
      leadEmpId = input.lead_emp_id === null ? null : Number(input.lead_emp_id);
      if (leadEmpId !== null && !project.member_ids.includes(leadEmpId)) {
        throw new ProjectComponentValidationError(
          'Component lead must be an active member of this project.',
        );
      }
    }

    const description =
      input.description === undefined
        ? undefined
        : typeof input.description === 'string' && input.description.trim()
          ? input.description.trim()
          : null;

    return this.componentRepo.update({
      componentId: existing.component_id,
      name,
      description,
      leadEmpId,
      defaultAssignee,
      actorEmpId: input.actorEmpId,
    });
  }
}

export class DeleteProjectComponentUseCase {
  constructor(
    private readonly componentRepo: ProjectComponentRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    projectId?: number;
    componentId: number;
    actorEmpId: number;
  }): Promise<{ component_id: number; project_id: number }> {
    const existing = await this.componentRepo.findById(input.componentId);
    if (
      !existing ||
      (input.projectId !== undefined && existing.project_id !== input.projectId)
    ) {
      throw new ProjectComponentNotFoundError(input.componentId);
    }

    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const project = await this.projectScope.getAccessibleProject(
      existing.project_id,
      input.actorEmpId,
      isAdmin,
    );
    if (!project || (!isAdmin && !project.is_pm)) {
      throw new TaskPermissionDeniedError(
        'Only project PMs or Admins can delete components.',
      );
    }

    await this.componentRepo.softDelete(existing.component_id, input.actorEmpId);
    return {
      component_id: existing.component_id,
      project_id: existing.project_id,
    };
  }
}

export class SetTaskComponentsUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly componentRepo: ProjectComponentRepositoryPort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    taskId: number;
    componentIds: number[];
    actorEmpId: number;
  }): Promise<{
    task_id: number;
    project_id: number | null | undefined;
    previous_components: TaskComponentSummary[];
    next_components: TaskComponentSummary[];
  }> {
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const { task } = await this.getTaskDetail.execute(
      input.taskId,
      input.actorEmpId,
      isAdmin,
    );

    const canEdit = canEditIssueCollaborationFields({
      actorEmpId: input.actorEmpId,
      isAdmin,
      projectManagerId: task.project_manager_id ?? null,
      assigneeIds: task.assignees.map((a) => a.employee_id),
      leadEmployeeId: task.lead_employee_id,
      qaAssigneeId: task.qa_assignee_id ?? null,
    });
    if (!canEdit) {
      throw new TaskPermissionDeniedError(
        'You do not have permission to change components on this task.',
      );
    }

    if (task.stage === 'completed') {
      throw new TaskCompletedLockedError(input.taskId);
    }

    const cleanIds = Array.from(
      new Set((input.componentIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0)),
    );

    if (cleanIds.length > 0) {
      if (!task.project_id) {
        throw new ProjectComponentValidationError(
          'Personal quick tasks cannot have project components.',
        );
      }
      const found = await this.componentRepo.findManyByIds(cleanIds);
      if (
        found.length !== cleanIds.length ||
        found.some((c) => c.project_id !== task.project_id)
      ) {
        throw new ProjectComponentValidationError(
          'All components must belong to the same project as the task.',
        );
      }
    }

    const res = await this.componentRepo.setTaskComponents({
      taskId: input.taskId,
      componentIds: cleanIds,
      actorEmpId: input.actorEmpId,
    });

    return {
      ...res,
      task_id: task.task_id,
      project_id: task.project_id,
    };
  }
}
