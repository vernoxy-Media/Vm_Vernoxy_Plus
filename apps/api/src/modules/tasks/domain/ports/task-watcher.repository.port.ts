import { TaskWatcherEntity } from '../entities/task-watcher.entity';

export interface AddTaskWatcherRepoInput {
  taskId: number;
  employeeId: number;
  addedBy: number | null;
  historyNote?: string | null;
  actorEmpId?: number;
}

export interface RemoveTaskWatcherRepoInput {
  taskId: number;
  employeeId: number;
  actorEmpId: number;
  historyNote?: string | null;
}

export interface TaskWatcherCandidate {
  emp_id: number;
  name: string;
  role_name: string | null;
  profile_picture: string | null;
}

export interface TaskWatcherRepositoryPort {
  listByTaskId(taskId: number): Promise<TaskWatcherEntity[]>;
  listWatcherIds(taskId: number): Promise<number[]>;
  isWatching(taskId: number, employeeId: number): Promise<boolean>;
  addWatcher(input: AddTaskWatcherRepoInput): Promise<{ added: boolean; watchers: TaskWatcherEntity[] }>;
  addWatchersBulk(input: { taskId: number; employeeIds: number[]; addedBy: number | null }): Promise<void>;
  removeWatcher(input: RemoveTaskWatcherRepoInput): Promise<{ removed: boolean; watchers: TaskWatcherEntity[] }>;
  listProjectEligibleWatcherCandidates(projectId: number): Promise<TaskWatcherCandidate[]>;
  isActiveEmployee(empId: number): Promise<boolean>;
  isEmployeeInProject(projectId: number, empId: number): Promise<boolean>;
  getEmployeeName(empId: number): Promise<string | null>;
}
