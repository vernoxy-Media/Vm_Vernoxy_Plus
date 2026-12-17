import { ProjectVersionStatus, ReleaseNoteIssueItem, ProjectVersionEntity } from '../entities/project-version.entity';

export interface ProjectVersionRepositoryPort {
  listByProject(projectId: number): Promise<ProjectVersionEntity[]>;
  findById(versionId: number): Promise<ProjectVersionEntity | null>;
  create(input: {
    projectId: number;
    name: string;
    description: string | null;
    startDate: string | null;
    releaseDate: string | null;
    actorEmpId: number;
  }): Promise<ProjectVersionEntity>;
  update(input: {
    versionId: number;
    name?: string;
    description?: string | null;
    startDate?: string | null;
    releaseDate?: string | null;
    status?: ProjectVersionStatus;
    actorEmpId: number;
  }): Promise<ProjectVersionEntity>;
  releaseVersion(input: {
    versionId: number;
    releaseDate?: string | null;
    moveUnresolvedToVersionId?: number | null;
    actorEmpId: number;
  }): Promise<{
    version: ProjectVersionEntity;
    moved_count: number;
    moved_task_ids: number[];
  }>;
  softDelete(versionId: number, actorEmpId: number): Promise<void>;
  listReleaseNotesIssues(versionId: number): Promise<ReleaseNoteIssueItem[]>;
  setTaskFixVersion(input: {
    taskId: number;
    fixVersionId: number | null;
    actorEmpId: number;
  }): Promise<{
    previous_version_id: number | null;
    previous_version_name: string | null;
    next_version_id: number | null;
    next_version_name: string | null;
  }>;
}
