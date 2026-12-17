import { AccessPolicy } from '../../../auth/public-api';
import { CreateNotificationUseCase } from '../../../notifications/public-api';
import { ProjectScopePort } from '../../domain/ports/project-scope.port';
import { ProjectVersionRepositoryPort } from '../../domain/ports/project-version.repository.port';
import {
  ProjectVersionValidationError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';
import {
  CreateProjectVersionUseCase,
  ReleaseProjectVersionUseCase,
  SetTaskFixVersionUseCase,
} from './project-versions.use-cases';

function makeAccessPolicy(isAdmin = false): AccessPolicy {
  return {
    canManageOrganization: jest.fn().mockResolvedValue(isAdmin),
    canManageCompanies: jest.fn().mockResolvedValue(isAdmin),
    canManageTasks: jest.fn().mockResolvedValue(isAdmin),
  };
}

function makeProjectScope(isPm = true): ProjectScopePort {
  return {
    listManagedProjects: jest.fn().mockResolvedValue([]),
    listAccessibleProjects: jest.fn().mockResolvedValue([]),
    getAccessibleProject: jest.fn().mockResolvedValue({
      project_id: 10,
      project_no: 'PRJ-10',
      project_name: 'Test Project',
      member_ids: [1, 2, 3],
      is_pm: isPm,
      members: [],
    }),
  };
}

describe('project-versions.use-cases', () => {
  it('blocks non-PM members from creating versions', async () => {
    const repo = { create: jest.fn() } as unknown as ProjectVersionRepositoryPort;
    const uc = new CreateProjectVersionUseCase(
      repo,
      makeProjectScope(false),
      makeAccessPolicy(false),
    );
    await expect(
      uc.execute({ projectId: 10, name: 'v1.0', actorEmpId: 2 }),
    ).rejects.toThrow(TaskPermissionDeniedError);
  });

  it('releases version, moves unresolved issues to target version, and notifies members', async () => {
    const releaseVersion = jest.fn().mockResolvedValue({
      version: { version_id: 1, project_id: 10, name: 'v1.0', status: 'released' },
      moved_count: 2,
      moved_task_ids: [101, 102],
    });
    const repo = {
      findById: jest.fn(async (id: number) =>
        id === 1
          ? { version_id: 1, project_id: 10, name: 'v1.0', status: 'unreleased', start_date: null, release_date: '2026-12-17' }
          : { version_id: 2, project_id: 10, name: 'v1.1', status: 'unreleased', start_date: null, release_date: null },
      ),
      releaseVersion,
    } as unknown as ProjectVersionRepositoryPort;
    const executeMany = jest.fn().mockResolvedValue(2);
    const notif = { executeMany } as unknown as CreateNotificationUseCase;

    const uc = new ReleaseProjectVersionUseCase(
      repo,
      makeProjectScope(true),
      makeAccessPolicy(false),
      notif,
    );

    const out = await uc.execute({
      versionId: 1,
      unresolved_action: 'move',
      move_to_version_id: 2,
      actorEmpId: 1,
      actorName: 'PM',
    });

    expect(releaseVersion).toHaveBeenCalledWith({
      versionId: 1,
      releaseDate: undefined,
      moveUnresolvedToVersionId: 2,
      actorEmpId: 1,
    });
    expect(out.moved_count).toBe(2);
    expect(executeMany).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ recipient_id: 2, kind: 'version_released' }),
        expect.objectContaining({ recipient_id: 3, kind: 'version_released' }),
      ]),
    );
  });

  it('rejects setting fix_version_id on sub-tasks (top-level only)', async () => {
    const getDetail = {
      execute: jest.fn().mockResolvedValue({
        task: {
          task_id: 50,
          parent_task_id: 49,
          project_id: 10,
          stage: 'in_progress',
          project_manager_id: 1,
          assignees: [{ employee_id: 2 }],
          lead_employee_id: null,
          qa_assignee_id: null,
        },
      }),
    } as unknown as GetTaskDetailUseCase;
    const repo = { findById: jest.fn(), setTaskFixVersion: jest.fn() } as unknown as ProjectVersionRepositoryPort;

    const uc = new SetTaskFixVersionUseCase(getDetail, repo, makeAccessPolicy(true));
    await expect(
      uc.execute({ taskId: 50, fixVersionId: 1, actorEmpId: 1 }),
    ).rejects.toThrow(ProjectVersionValidationError);
  });
});
