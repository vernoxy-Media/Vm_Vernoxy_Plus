import { AccessPolicy } from '../../../auth/public-api';
import {
  IssueSearchRepositoryPort,
  SavedFilterRepositoryPort,
} from '../../domain/ports/issue-search.repository.port';
import { ProjectScopePort } from '../../domain/ports/project-scope.port';
import {
  SavedFilterNotFoundError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import {
  CreateSavedFilterUseCase,
  DeleteSavedFilterUseCase,
  SearchIssuesUseCase,
  StarSavedFilterUseCase,
  UpdateSavedFilterUseCase,
} from './issue-search.use-cases';

function makeAccessPolicy(isAdmin = false): AccessPolicy {
  return {
    canManageOrganization: jest.fn().mockResolvedValue(isAdmin),
    canManageCompanies: jest.fn().mockResolvedValue(isAdmin),
    canManageTasks: jest.fn().mockResolvedValue(isAdmin),
  };
}

function makeProjectScope(accessibleProjectIds: number[]): ProjectScopePort {
  return {
    listManagedProjects: jest.fn().mockResolvedValue([]),
    listAccessibleProjects: jest.fn().mockResolvedValue([]),
    getAccessibleProject: jest.fn(async (projectId: number) =>
      accessibleProjectIds.includes(projectId)
        ? {
            project_id: projectId,
            project_no: `P-${projectId}`,
            project_name: `Project ${projectId}`,
            member_ids: [],
            is_pm: true,
            members: [],
          }
        : null,
    ),
  };
}

describe('issue-search.use-cases', () => {
  it('passes resolved isAdmin and normalized query into issueSearchRepo.searchIssues', async () => {
    const searchIssues = jest.fn().mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 50,
      total_pages: 0,
    });
    const repo = { searchIssues } as unknown as IssueSearchRepositoryPort;
    const uc = new SearchIssuesUseCase(repo, makeAccessPolicy(false));

    await uc.execute({
      rawQuery: { project_id: '7', q: 'login', page: '2' },
      actorEmpId: 101,
    });

    expect(searchIssues).toHaveBeenCalledWith({
      query: {
        project_id: 7,
        q: 'login',
        sort_by: 'updated_at',
        sort_dir: 'desc',
        page: 2,
        page_size: 50,
      },
      actorEmpId: 101,
      isAdmin: false,
    });
  });

  it('denies sharing a saved filter to an inaccessible project', async () => {
    const repo = {
      create: jest.fn(),
    } as unknown as SavedFilterRepositoryPort;
    const uc = new CreateSavedFilterUseCase(
      repo,
      makeProjectScope([1]),
      makeAccessPolicy(false),
    );

    await expect(
      uc.execute({
        name: 'Team bugs',
        share_scope: 'project',
        project_id: 99,
        criteria: { issue_type: 'bug' },
        actorEmpId: 5,
      }),
    ).rejects.toThrow(TaskPermissionDeniedError);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('prevents non-owners (even admins) from editing a saved filter', async () => {
    const repo = {
      findByIdRaw: jest.fn().mockResolvedValue({
        filter_id: 1,
        owner_emp_id: 10,
        share_scope: 'project',
        project_id: 2,
      }),
      update: jest.fn(),
    } as unknown as SavedFilterRepositoryPort;

    const uc = new UpdateSavedFilterUseCase(
      repo,
      makeProjectScope([2]),
      makeAccessPolicy(true),
    );

    await expect(
      uc.execute({
        filterId: 1,
        name: 'Hijacked',
        actorEmpId: 99,
      }),
    ).rejects.toThrow(TaskPermissionDeniedError);
  });

  it('allows owner or Admin to delete, denies other users', async () => {
    const softDelete = jest.fn().mockResolvedValue(undefined);
    const repo = {
      findByIdRaw: jest.fn().mockResolvedValue({
        filter_id: 1,
        owner_emp_id: 10,
        share_scope: 'project',
        project_id: 2,
      }),
      softDelete,
    } as unknown as SavedFilterRepositoryPort;

    const memberUc = new DeleteSavedFilterUseCase(repo, makeAccessPolicy(false));
    await expect(
      memberUc.execute({ filterId: 1, actorEmpId: 20 }),
    ).rejects.toThrow(TaskPermissionDeniedError);

    const adminUc = new DeleteSavedFilterUseCase(repo, makeAccessPolicy(true));
    await expect(
      adminUc.execute({ filterId: 1, actorEmpId: 99 }),
    ).resolves.toEqual({ deleted: true, filter_id: 1 });
    expect(softDelete).toHaveBeenCalledWith(1, 99);
  });

  it('denies starring filters not visible to actor', async () => {
    const repo = {
      findById: jest.fn().mockResolvedValue(null),
      setStar: jest.fn(),
    } as unknown as SavedFilterRepositoryPort;

    const uc = new StarSavedFilterUseCase(repo, makeAccessPolicy(false));
    await expect(
      uc.execute({ filterId: 44, starred: true, actorEmpId: 12 }),
    ).rejects.toThrow(SavedFilterNotFoundError);
    expect(repo.setStar).not.toHaveBeenCalled();
  });
});
