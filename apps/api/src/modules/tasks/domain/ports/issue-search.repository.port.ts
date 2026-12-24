import {
  IssueFilterOptions,
  IssueSearchItem,
  IssueSearchPage,
  IssueSearchQuery,
} from '../entities/issue-search.entity';
import {
  IssueSearchCriteria,
  SavedFilterEntity,
  SavedFilterShareScope,
} from '../entities/issue-search.entity';

export interface IssueSearchRepositoryPort {
  searchIssues(input: {
    query: IssueSearchQuery;
    actorEmpId: number;
    isAdmin: boolean;
  }): Promise<IssueSearchPage>;

  exportIssues(input: {
    query: IssueSearchCriteria;
    actorEmpId: number;
    isAdmin: boolean;
    limit: number;
  }): Promise<IssueSearchItem[]>;

  getFilterOptions(actorEmpId: number, isAdmin: boolean): Promise<IssueFilterOptions>;
}

export interface SavedFilterRepositoryPort {
  listVisible(actorEmpId: number, isAdmin: boolean): Promise<SavedFilterEntity[]>;
  findById(
    filterId: number,
    actorEmpId: number,
    isAdmin: boolean,
  ): Promise<SavedFilterEntity | null>;
  findByIdRaw(filterId: number): Promise<SavedFilterEntity | null>;
  create(input: {
    name: string;
    ownerEmpId: number;
    shareScope: SavedFilterShareScope;
    projectId: number | null;
    criteria: IssueSearchCriteria;
  }): Promise<SavedFilterEntity>;
  update(input: {
    filterId: number;
    name?: string;
    shareScope?: SavedFilterShareScope;
    projectId?: number | null;
    criteria?: IssueSearchCriteria;
    actorEmpId: number;
    isAdmin: boolean;
  }): Promise<SavedFilterEntity>;
  softDelete(filterId: number, actorEmpId: number): Promise<void>;
  setStar(filterId: number, empId: number, starred: boolean): Promise<void>;
}
