import { AccessPolicy } from '../../../auth/public-api';
import {
  IssueFilterOptions,
  IssueSearchCriteria,
  IssueSearchItem,
  IssueSearchPage,
  SavedFilterEntity,
} from '../../domain/entities/issue-search.entity';
import {
  SavedFilterNotFoundError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import {
  IssueSearchRepositoryPort,
  SavedFilterRepositoryPort,
} from '../../domain/ports/issue-search.repository.port';
import { ProjectScopePort } from '../../domain/ports/project-scope.port';
import {
  canDeleteSavedFilter,
  canEditSavedFilter,
  MAX_EXPORT_ROWS,
  normalizeIssueSearchCriteria,
  normalizeIssueSearchQuery,
  validateSavedFilterName,
  validateSavedFilterScope,
} from '../../domain/services/issue-search-rules';

export class SearchIssuesUseCase {
  constructor(
    private readonly issueSearchRepo: IssueSearchRepositoryPort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    rawQuery: Record<string, unknown>;
    actorEmpId: number;
  }): Promise<IssueSearchPage> {
    const query = normalizeIssueSearchQuery(input.rawQuery);
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    return this.issueSearchRepo.searchIssues({
      query,
      actorEmpId: input.actorEmpId,
      isAdmin,
    });
  }
}

export class ExportIssuesUseCase {
  constructor(
    private readonly issueSearchRepo: IssueSearchRepositoryPort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    rawCriteria: Record<string, unknown>;
    actorEmpId: number;
  }): Promise<IssueSearchItem[]> {
    const query = normalizeIssueSearchCriteria(input.rawCriteria);
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    return this.issueSearchRepo.exportIssues({
      query,
      actorEmpId: input.actorEmpId,
      isAdmin,
      limit: MAX_EXPORT_ROWS,
    });
  }
}

export class GetIssueFilterOptionsUseCase {
  constructor(
    private readonly issueSearchRepo: IssueSearchRepositoryPort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(actorEmpId: number): Promise<IssueFilterOptions> {
    const isAdmin = await this.accessPolicy.canManageTasks(actorEmpId);
    return this.issueSearchRepo.getFilterOptions(actorEmpId, isAdmin);
  }
}

export class ListSavedFiltersUseCase {
  constructor(
    private readonly savedFilterRepo: SavedFilterRepositoryPort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(actorEmpId: number): Promise<SavedFilterEntity[]> {
    const isAdmin = await this.accessPolicy.canManageTasks(actorEmpId);
    return this.savedFilterRepo.listVisible(actorEmpId, isAdmin);
  }
}

export class CreateSavedFilterUseCase {
  constructor(
    private readonly savedFilterRepo: SavedFilterRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    name: unknown;
    share_scope?: unknown;
    project_id?: unknown;
    criteria?: Record<string, unknown>;
    actorEmpId: number;
  }): Promise<SavedFilterEntity> {
    const name = validateSavedFilterName(input.name);
    const { share_scope, project_id } = validateSavedFilterScope(
      input.share_scope ?? 'private',
      input.project_id,
    );
    const criteria = normalizeIssueSearchCriteria(input.criteria ?? {});

    if (share_scope === 'project' && project_id !== null) {
      const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
      const accessible = await this.projectScope.getAccessibleProject(
        project_id,
        input.actorEmpId,
        isAdmin,
      );
      if (!accessible) {
        throw new TaskPermissionDeniedError(
          'You do not have access to this project to share a saved filter with it.',
        );
      }
    }

    return this.savedFilterRepo.create({
      name,
      ownerEmpId: input.actorEmpId,
      shareScope: share_scope,
      projectId: project_id,
      criteria,
    });
  }
}

export class UpdateSavedFilterUseCase {
  constructor(
    private readonly savedFilterRepo: SavedFilterRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    filterId: number;
    name?: unknown;
    share_scope?: unknown;
    project_id?: unknown;
    criteria?: Record<string, unknown>;
    actorEmpId: number;
  }): Promise<SavedFilterEntity> {
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const existing = await this.savedFilterRepo.findByIdRaw(input.filterId);
    if (!existing) {
      throw new SavedFilterNotFoundError(input.filterId);
    }

    if (!canEditSavedFilter(existing.owner_emp_id, input.actorEmpId)) {
      throw new TaskPermissionDeniedError(
        'Only the owner can edit this saved filter.',
      );
    }

    const nextName =
      input.name !== undefined ? validateSavedFilterName(input.name) : undefined;

    let nextScope = existing.share_scope;
    let nextProjectId = existing.project_id;
    let scopeChanged = false;
    if (input.share_scope !== undefined || input.project_id !== undefined) {
      const scopeInput = input.share_scope ?? existing.share_scope;
      const projInput =
        scopeInput === 'private'
          ? null
          : input.project_id !== undefined
            ? input.project_id
            : existing.project_id;
      const validated = validateSavedFilterScope(scopeInput, projInput);
      nextScope = validated.share_scope;
      nextProjectId = validated.project_id;
      scopeChanged = true;

      if (nextScope === 'project' && nextProjectId !== null) {
        const accessible = await this.projectScope.getAccessibleProject(
          nextProjectId,
          input.actorEmpId,
          isAdmin,
        );
        if (!accessible) {
          throw new TaskPermissionDeniedError(
            'You do not have access to this project to share a saved filter with it.',
          );
        }
      }
    }

    const nextCriteria: IssueSearchCriteria | undefined =
      input.criteria !== undefined
        ? normalizeIssueSearchCriteria(input.criteria)
        : undefined;

    return this.savedFilterRepo.update({
      filterId: input.filterId,
      name: nextName,
      shareScope: scopeChanged ? nextScope : undefined,
      projectId: scopeChanged ? nextProjectId : undefined,
      criteria: nextCriteria,
      actorEmpId: input.actorEmpId,
      isAdmin,
    });
  }
}

export class DeleteSavedFilterUseCase {
  constructor(
    private readonly savedFilterRepo: SavedFilterRepositoryPort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    filterId: number;
    actorEmpId: number;
  }): Promise<{ deleted: true; filter_id: number }> {
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const existing = await this.savedFilterRepo.findByIdRaw(input.filterId);
    if (!existing) {
      throw new SavedFilterNotFoundError(input.filterId);
    }

    if (!canDeleteSavedFilter(existing.owner_emp_id, input.actorEmpId, isAdmin)) {
      throw new TaskPermissionDeniedError(
        'Only the owner or an Admin can delete this saved filter.',
      );
    }

    await this.savedFilterRepo.softDelete(input.filterId, input.actorEmpId);
    return { deleted: true, filter_id: input.filterId };
  }
}

export class StarSavedFilterUseCase {
  constructor(
    private readonly savedFilterRepo: SavedFilterRepositoryPort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    filterId: number;
    starred: boolean;
    actorEmpId: number;
  }): Promise<{ filter_id: number; is_starred: boolean }> {
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const existing = await this.savedFilterRepo.findById(
      input.filterId,
      input.actorEmpId,
      isAdmin,
    );
    if (!existing) {
      throw new SavedFilterNotFoundError(input.filterId);
    }

    await this.savedFilterRepo.setStar(
      input.filterId,
      input.actorEmpId,
      input.starred,
    );
    return { filter_id: input.filterId, is_starred: input.starred };
  }
}
