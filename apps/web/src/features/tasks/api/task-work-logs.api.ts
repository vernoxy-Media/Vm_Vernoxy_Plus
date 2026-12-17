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
