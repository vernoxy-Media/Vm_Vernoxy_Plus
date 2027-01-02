import type {
  TaskCategoryTotals,
  TaskWorkLogEntryEntity,
  WorkLogCategory,
  WorkLogSource,
} from '../entities/task-work-log.entity';
import type { RemainingEstimateMode } from '../services/time-tracking-rules';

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

export interface WorkLogRemainingInput {
  mode: RemainingEstimateMode;
  set_minutes?: number | null;
}

export interface DeleteWorkLogRepoInput {
  actor_emp_id: number;
  history_summary: string;
  history_reason?: string | null;
  allow_completed?: boolean;
}

export interface WorkLogMutationResult {
  work_log_id: number;
  task_id: number;
  actual_minutes: number;
  /** Tasks (this one and/or its parent) that crossed their estimate in this change and were claimed for the one-time alert. */
  overrun_task_ids: number[];
}

export interface TaskWorkLogRepositoryPort {
  createWorkLog(input: CreateWorkLogRepoInput, remaining: WorkLogRemainingInput): Promise<WorkLogMutationResult>;
  updateWorkLog(
    workLogId: number,
    input: UpdateWorkLogRepoInput,
    remaining: WorkLogRemainingInput,
  ): Promise<WorkLogMutationResult>;
  softDeleteWorkLog(
    workLogId: number,
    input: DeleteWorkLogRepoInput,
    remaining: WorkLogRemainingInput,
  ): Promise<WorkLogMutationResult>;
  /** History facts the category default needs (rule E: QA fail or reopen → bug_fix). */
  /** What the default work category depends on besides the task row: its history and its Master Data type. */
  getCategoryHistory(taskId: number): Promise<{ hasQaFailHistory: boolean; hasReopenHistory: boolean; taskTypeCode?: string | null }>;
  /** Atomically marks the task (and its parent, rolled up) as alerted when over estimate; returns the claimed ids. */
  claimOverrunAlerts(taskId: number): Promise<number[]>;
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
