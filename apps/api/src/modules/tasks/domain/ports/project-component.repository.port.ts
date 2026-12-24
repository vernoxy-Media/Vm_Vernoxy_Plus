import {
  DefaultAssigneeRule,
  ProjectComponentEntity,
  TaskComponentSummary,
} from '../entities/project-component.entity';

export interface ProjectComponentRepositoryPort {
  listByProject(projectId: number): Promise<ProjectComponentEntity[]>;
  findById(componentId: number): Promise<ProjectComponentEntity | null>;
  findManyByIds(componentIds: number[]): Promise<ProjectComponentEntity[]>;
  create(input: {
    projectId: number;
    name: string;
    description: string | null;
    leadEmpId: number | null;
    defaultAssignee: DefaultAssigneeRule;
    actorEmpId: number;
  }): Promise<ProjectComponentEntity>;
  update(input: {
    componentId: number;
    name?: string;
    description?: string | null;
    leadEmpId?: number | null;
    defaultAssignee?: DefaultAssigneeRule;
    actorEmpId: number;
  }): Promise<ProjectComponentEntity>;
  softDelete(componentId: number, actorEmpId: number): Promise<void>;
  setTaskComponents(input: {
    taskId: number;
    componentIds: number[];
    actorEmpId: number;
  }): Promise<{
    previous_components: TaskComponentSummary[];
    next_components: TaskComponentSummary[];
  }>;
}
