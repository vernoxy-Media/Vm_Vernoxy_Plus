import { customFetch } from '@vernoxy-pulse/api-client';

export type WorkLogCategory = 'development' | 'qa' | 'bug_fix';
export type WorkLogSource = 'timer' | 'manual' | 'legacy';

export interface TaskWorkLogEntry {
  work_log_id: number;
  task_id: number;
  task_code?: string;
  task_title?: string;
  employee_id: number;
  employee_name: string;
  employee_avatar_url?: string | null;
  category: WorkLogCategory;
  started_at: string;
  duration_minutes: number;
  description: string | null;
  source: WorkLogSource;
  edited_at: string | null;
  edited_by: number | null;
  edited_by_name?: string | null;
  created_at: string;
}

export interface TaskCategoryTotals {
  development_minutes: number;
  qa_minutes: number;
  bug_fix_minutes: number;
  total_minutes: number;
}

export interface TaskWorkLogsResponse {
  task_id: number;
  include_subtasks: boolean;
  items: TaskWorkLogEntry[];
  totals: TaskCategoryTotals;
}

export interface UpdateTaskEstimatesPayload {
  allocated_minutes?: number | null;
  remaining_estimate_minutes?: number | null;
  qa_estimate_minutes?: number | null;
}

export async function fetchTaskWorkLogs(
  taskId: number,
  includeSubTasks = true,
): Promise<TaskWorkLogsResponse> {
  const qs = includeSubTasks ? '?include_subtasks=true' : '?include_subtasks=false';
  const res = await customFetch<TaskWorkLogsResponse | { data: TaskWorkLogsResponse }>(
    `/api/v1/tasks/${taskId}/work-logs${qs}`,
  );
  return (res as { data?: TaskWorkLogsResponse })?.data ?? (res as TaskWorkLogsResponse);
}

export async function updateTaskEstimates<T = unknown>(
  taskId: number,
  payload: UpdateTaskEstimatesPayload,
): Promise<T> {
  const res = await customFetch<T | { data: T }>(
    `/api/v1/tasks/${taskId}/estimates`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  return ((res as { data?: T })?.data ?? res) as T;
}
