import { AccessPolicy } from '../../../auth/public-api';
import { CreateNotificationUseCase } from '../../../notifications/public-api';
import {
  ProjectVersionEntity,
  ReleaseNotesResult,
} from '../../domain/entities/project-version.entity';
import {
  ProjectVersionNotFoundError,
  ProjectVersionValidationError,
  TaskCompletedLockedError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { ProjectScopePort } from '../../domain/ports/project-scope.port';
import { ProjectVersionRepositoryPort } from '../../domain/ports/project-version.repository.port';
import { canEditIssueCollaborationFields } from '../../domain/services/issue-collaboration-policy';
import {
  formatReleaseNotesMarkdown,
  groupReleaseNotesIssues,
  normalizeVersionDate,
  validateVersionDates,
  validateVersionName,
  validateVersionStatus,
} from '../../domain/services/project-version-rules';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export class ListProjectVersionsUseCase {
  constructor(
    private readonly versionRepo: ProjectVersionRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    projectId: number;
    actorEmpId: number;
  }): Promise<ProjectVersionEntity[]> {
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
    return this.versionRepo.listByProject(input.projectId);
  }
}

export class CreateProjectVersionUseCase {
  constructor(
    private readonly versionRepo: ProjectVersionRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    projectId: number;
    name: unknown;
    description?: string | null;
    start_date?: unknown;
    release_date?: unknown;
    actorEmpId: number;
  }): Promise<ProjectVersionEntity> {
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const project = await this.projectScope.getAccessibleProject(
      input.projectId,
      input.actorEmpId,
      isAdmin,
    );
    if (!project || (!isAdmin && !project.is_pm)) {
      throw new TaskPermissionDeniedError(
        'Only project PMs or Admins can create versions.',
      );
    }

    const name = validateVersionName(input.name);
    const startDate = normalizeVersionDate(input.start_date, 'start_date') ?? null;
    const releaseDate = normalizeVersionDate(input.release_date, 'release_date') ?? null;
    validateVersionDates(startDate, releaseDate);

    const description =
      typeof input.description === 'string' && input.description.trim()
        ? input.description.trim()
        : null;

    return this.versionRepo.create({
      projectId: input.projectId,
      name,
      description,
      startDate,
      releaseDate,
      actorEmpId: input.actorEmpId,
    });
  }
}

export class UpdateProjectVersionUseCase {
  constructor(
    private readonly versionRepo: ProjectVersionRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    versionId: number;
    name?: unknown;
    description?: string | null;
    start_date?: unknown;
    release_date?: unknown;
    status?: unknown;
    actorEmpId: number;
  }): Promise<ProjectVersionEntity> {
    const existing = await this.versionRepo.findById(input.versionId);
    if (!existing) {
      throw new ProjectVersionNotFoundError(input.versionId);
    }

    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const project = await this.projectScope.getAccessibleProject(
      existing.project_id,
      input.actorEmpId,
      isAdmin,
    );
    if (!project || (!isAdmin && !project.is_pm)) {
      throw new TaskPermissionDeniedError(
        'Only project PMs or Admins can update versions.',
      );
    }

    const nextName = input.name !== undefined ? validateVersionName(input.name) : undefined;
    const nextStart = normalizeVersionDate(input.start_date, 'start_date');
    const nextRelease = normalizeVersionDate(input.release_date, 'release_date');
    const effStart = nextStart !== undefined ? nextStart : existing.start_date;
    const effRelease = nextRelease !== undefined ? nextRelease : existing.release_date;
    validateVersionDates(effStart, effRelease);

    const nextStatus =
      input.status !== undefined ? validateVersionStatus(input.status) : undefined;

    const nextDescription =
      input.description !== undefined
        ? typeof input.description === 'string' && input.description.trim()
          ? input.description.trim()
          : null
        : undefined;

    return this.versionRepo.update({
      versionId: input.versionId,
      name: nextName,
      description: nextDescription,
      startDate: nextStart,
      releaseDate: nextRelease,
      status: nextStatus,
      actorEmpId: input.actorEmpId,
    });
  }
}

export class ReleaseProjectVersionUseCase {
  constructor(
    private readonly versionRepo: ProjectVersionRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
    private readonly notifications: CreateNotificationUseCase,
  ) {}

  async execute(input: {
    versionId: number;
    release_date?: unknown;
    unresolved_action?: 'leave' | 'move';
    move_to_version_id?: number | null;
    actorEmpId: number;
    actorName?: string;
  }): Promise<{
    version: ProjectVersionEntity;
    moved_count: number;
    moved_task_ids: number[];
    member_ids: number[];
  }> {
    const existing = await this.versionRepo.findById(input.versionId);
    if (!existing) {
      throw new ProjectVersionNotFoundError(input.versionId);
    }

    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const project = await this.projectScope.getAccessibleProject(
      existing.project_id,
      input.actorEmpId,
      isAdmin,
    );
    if (!project || (!isAdmin && !project.is_pm)) {
      throw new TaskPermissionDeniedError(
        'Only project PMs or Admins can release versions.',
      );
    }

    if (existing.status === 'released') {
      throw new ProjectVersionValidationError(
        `Version "${existing.name}" is already released.`,
      );
    }
    if (existing.status === 'archived') {
      throw new ProjectVersionValidationError(
        'Archived versions cannot be released directly.',
      );
    }

    const releaseDate = normalizeVersionDate(input.release_date, 'release_date');
    const effRelease = releaseDate !== undefined ? releaseDate : existing.release_date;
    validateVersionDates(existing.start_date, effRelease);

    let moveTargetId: number | null = null;
    if (input.unresolved_action === 'move') {
      if (!input.move_to_version_id || input.move_to_version_id <= 0) {
        throw new ProjectVersionValidationError(
          'Select a target version to move unresolved issues into.',
        );
      }
      if (input.move_to_version_id === existing.version_id) {
        throw new ProjectVersionValidationError(
          'Target version must differ from the version being released.',
        );
      }
      const target = await this.versionRepo.findById(input.move_to_version_id);
      if (!target || target.project_id !== existing.project_id) {
        throw new ProjectVersionValidationError(
          'Target version must belong to the same project.',
        );
      }
      if (target.status === 'archived') {
        throw new ProjectVersionValidationError(
          'Cannot move unresolved issues into an archived version.',
        );
      }
      moveTargetId = target.version_id;
    }

    const released = await this.versionRepo.releaseVersion({
      versionId: input.versionId,
      releaseDate,
      moveUnresolvedToVersionId: moveTargetId,
      actorEmpId: input.actorEmpId,
    });

    // Notify project members (excluding actor)
    const recipients = project.member_ids.filter((id) => id !== input.actorEmpId);
    if (recipients.length > 0) {
      const movedNote =
        released.moved_count > 0
          ? ` (${released.moved_count} unresolved issue${released.moved_count === 1 ? '' : 's'} moved to next version)`
          : '';
      await this.notifications
        .executeMany(
          recipients.map((recipientId) => ({
            recipient_id: recipientId,
            actor_id: input.actorEmpId,
            kind: 'version_released',
            title: `${project.project_no}: Version ${released.version.name} released`,
            body: `${input.actorName ?? 'Project Manager'} released ${released.version.name}${movedNote}.`,
            entity_type: 'project',
            entity_id: existing.project_id,
          })),
        )
        .catch(() => undefined);
    }

    return {
      ...released,
      member_ids: project.member_ids,
    };
  }
}

export class DeleteProjectVersionUseCase {
  constructor(
    private readonly versionRepo: ProjectVersionRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: { versionId: number; actorEmpId: number }): Promise<{
    deleted: true;
    version_id: number;
    project_id: number;
  }> {
    const existing = await this.versionRepo.findById(input.versionId);
    if (!existing) {
      throw new ProjectVersionNotFoundError(input.versionId);
    }

    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const project = await this.projectScope.getAccessibleProject(
      existing.project_id,
      input.actorEmpId,
      isAdmin,
    );
    if (!project || (!isAdmin && !project.is_pm)) {
      throw new TaskPermissionDeniedError(
        'Only project PMs or Admins can delete versions.',
      );
    }

    await this.versionRepo.softDelete(input.versionId, input.actorEmpId);
    return {
      deleted: true,
      version_id: input.versionId,
      project_id: existing.project_id,
    };
  }
}

export class GetVersionReleaseNotesUseCase {
  constructor(
    private readonly versionRepo: ProjectVersionRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    versionId: number;
    actorEmpId: number;
  }): Promise<ReleaseNotesResult> {
    const version = await this.versionRepo.findById(input.versionId);
    if (!version) {
      throw new ProjectVersionNotFoundError(input.versionId);
    }

    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const project = await this.projectScope.getAccessibleProject(
      version.project_id,
      input.actorEmpId,
      isAdmin,
    );
    if (!project) {
      throw new TaskPermissionDeniedError(
        'You do not have access to this project.',
      );
    }

    const issues = await this.versionRepo.listReleaseNotesIssues(input.versionId);
    const groups = groupReleaseNotesIssues(issues);
    const markdown = formatReleaseNotesMarkdown(version, groups);

    return {
      version,
      groups,
      markdown,
    };
  }
}

export class SetTaskFixVersionUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly versionRepo: ProjectVersionRepositoryPort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    taskId: number;
    fixVersionId: number | null;
    actorEmpId: number;
  }) {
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
        'You do not have permission to change the fix version of this task.',
      );
    }

    if (task.stage === 'completed') {
      throw new TaskCompletedLockedError(input.taskId);
    }

    // Answer 3: Fix version is top-level issues only
    if (task.parent_task_id !== null && task.parent_task_id !== undefined) {
      throw new ProjectVersionValidationError(
        'Fix version can only be set on top-level issues; sub-tasks inherit from their parent.',
      );
    }

    if (input.fixVersionId !== null) {
      if (!task.project_id) {
        throw new ProjectVersionValidationError(
          'Personal quick tasks cannot have a project fix version.',
        );
      }
      const version = await this.versionRepo.findById(input.fixVersionId);
      if (!version || version.project_id !== task.project_id) {
        throw new ProjectVersionValidationError(
          'Fix version must belong to the same project as the task.',
        );
      }
    }

    const res = await this.versionRepo.setTaskFixVersion({
      taskId: input.taskId,
      fixVersionId: input.fixVersionId,
      actorEmpId: input.actorEmpId,
    });

    return {
      ...res,
      task_id: task.task_id,
      project_id: task.project_id,
    };
  }
}
