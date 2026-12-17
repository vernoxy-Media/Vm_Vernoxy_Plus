import type {
  TaskCategoryTotals,
  TaskWorkLogEntryEntity,
  WorkLogCategory,
  WorkLogSource,
} from '../entities/task-work-log.entity';

export interface CreateWorkLogRepoInput {
  task_id: number;
  employee_id: number;
  category: WorkLogCategory;
  started_at: Date;
  duration_minutes: number;
  description?: string | null;
  source: WorkLogSource;
  actor_emp_id: number;
  history_summary?: string;
  history_reason?: string | null;
  allow_completed?: boolean;
}

export interface UpdateWorkLogRepoInput {
  duration_minutes?: number;
  started_at?: Date;
  category?: WorkLogCategory;
  description?: string | null;
  actor_emp_id: number;
  history_summary?: string;
  history_reason?: string | null;
  allow_completed?: boolean;
}

export interface TaskWorkLogRepositoryPort {
  listByTask(taskId: number, includeSubTasks?: boolean): Promise<TaskWorkLogEntryEntity[]>;
  findById(workLogId: number): Promise<TaskWorkLogEntryEntity | null>;
  getCategoryTotals(taskId: number, includeSubTasks?: boolean): Promise<TaskCategoryTotals>;
  sumByProjectTasks(projectId: number): Promise<
    Array<{
      task_id: number;
      employee_id: number;
      employee_name: string;
      category: WorkLogCategory;
      minutes: number;
    }>
  >;
}
