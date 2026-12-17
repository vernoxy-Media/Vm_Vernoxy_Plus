import {
  EpicStatusCategory,
  ProjectEpicDetailEntity,
  ProjectEpicEntity,
  ProjectEpicSummary,
} from '../entities/project-epic.entity';

export interface CreateProjectEpicInput {
  project_id: number;
  name: string;
  summary?: string | null;
  color: string;
  start_date?: string | null;
  due_date?: string | null;
  status_category?: EpicStatusCategory;
  owner_emp_id?: number | null;
  actor_emp_id: number;
}

export interface UpdateProjectEpicInput {
  name?: string;
  summary?: string | null;
  color?: string;
  start_date?: string | null;
  due_date?: string | null;
  status_category?: EpicStatusCategory;
  owner_emp_id?: number | null;
  actor_emp_id: number;
}

export interface ProjectEpicRepositoryPort {
  listByProject(projectId: number): Promise<ProjectEpicEntity[]>;
  findById(epicId: number): Promise<ProjectEpicEntity | null>;
  findSummaryById(epicId: number): Promise<ProjectEpicSummary | null>;
  getDetail(
    projectId: number,
    epicId: number,
    viewerEmpId: number,
    seesEverything: boolean,
  ): Promise<ProjectEpicDetailEntity | null>;
  isProjectMemberOrPm(projectId: number, empId: number): Promise<boolean>;
  createEpic(input: CreateProjectEpicInput): Promise<ProjectEpicEntity>;
  updateEpic(epicId: number, input: UpdateProjectEpicInput): Promise<ProjectEpicEntity>;
  deleteEpic(
    projectId: number,
    epicId: number,
    actorEmpId: number,
  ): Promise<{ unlinked_task_ids: number[]; epic_key: string }>;
}
