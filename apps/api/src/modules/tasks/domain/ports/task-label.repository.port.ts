import { TaskLabelEntity } from '../entities/task-label.entity';

export interface CreateProjectLabelRepoInput {
  project_id: number;
  name: string;
  color: string;
  description: string | null;
  actor_emp_id: number;
}

export interface UpdateProjectLabelRepoInput {
  name?: string;
  color?: string;
  description?: string | null;
  actor_emp_id: number;
}

export interface TaskLabelRepositoryPort {
  listProjectLabels(projectId: number): Promise<TaskLabelEntity[]>;

  findLabelById(labelId: number): Promise<TaskLabelEntity | null>;

  createProjectLabel(input: CreateProjectLabelRepoInput): Promise<TaskLabelEntity>;

  updateProjectLabel(labelId: number, input: UpdateProjectLabelRepoInput): Promise<TaskLabelEntity>;

  softDeleteProjectLabel(labelId: number, actorEmpId: number): Promise<void>;

  listTaskLabels(taskId: number): Promise<TaskLabelEntity[]>;

  attachLabelToTask(
    taskId: number,
    labelId: number,
    actorEmpId: number,
    automationContext?: import('./automation-event.port').TaskAutomationContext,
  ): Promise<TaskLabelEntity[]>;

  detachLabelFromTask(
    taskId: number,
    labelId: number,
    actorEmpId: number,
    automationContext?: import('./automation-event.port').TaskAutomationContext,
  ): Promise<TaskLabelEntity[]>;

  listVisibleLabelNamesForEmployee(empId: number, isAdmin: boolean): Promise<string[]>;
}
