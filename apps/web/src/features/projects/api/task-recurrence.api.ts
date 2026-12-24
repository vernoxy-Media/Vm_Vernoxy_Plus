import { customFetch } from '@vernoxy-pulse/api-client';

export type RecurrenceFrequency = 'daily' | 'weekly' | 'monthly';
export type RecurrenceEndType = 'never' | 'on_date' | 'after_count';
export type RecurrenceStatus = 'active' | 'paused' | 'completed';

export interface TaskRecurrenceItem {
  recurrence_id: number;
  project_id: number;
  template_task_id: number;
  template_task_code?: string;
  template_task_title?: string;
  frequency: RecurrenceFrequency;
  interval_count: number;
  days_of_week: number[] | null;
  day_of_month: number | null;
  is_last_day_of_month: boolean;
  start_date: string;
  end_type: RecurrenceEndType;
  end_date: string | null;
  max_occurrences: number | null;
  occurrences_created: number;
  due_offset_days: number;
  next_run_date: string | null;
  status: RecurrenceStatus;
  pause_reason: string | null;
  last_error: string | null;
  owner_name?: string | null;
  summary_text?: string;
  next_dates?: string[];
}

export async function fetchProjectRecurrences(
  projectId: number,
): Promise<TaskRecurrenceItem[]> {
  return customFetch<TaskRecurrenceItem[]>(
    `/api/v1/projects/${projectId}/recurrences`,
  );
}

export async function fetchTaskRecurrence(
  taskId: number,
): Promise<TaskRecurrenceItem | null> {
  const res = await customFetch<TaskRecurrenceItem | null>(
    `/api/v1/tasks/${taskId}/recurrence`,
  );
  return res ?? null;
}

export async function upsertTaskRecurrence(
  taskId: number,
  body: {
    frequency: RecurrenceFrequency;
    interval_count: number;
    days_of_week?: number[] | null;
    day_of_month?: number | null;
    is_last_day_of_month?: boolean;
    start_date: string;
    end_type: RecurrenceEndType;
    end_date?: string | null;
    max_occurrences?: number | null;
    due_offset_days?: number;
  },
): Promise<TaskRecurrenceItem> {
  return customFetch<TaskRecurrenceItem>(
    `/api/v1/tasks/${taskId}/recurrence`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
}

export async function updateTaskRecurrenceStatus(
  taskId: number,
  status: 'active' | 'paused',
  pauseReason?: string,
): Promise<TaskRecurrenceItem> {
  return customFetch<TaskRecurrenceItem>(
    `/api/v1/tasks/${taskId}/recurrence`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, pause_reason: pauseReason }),
    },
  );
}

export async function deleteTaskRecurrence(taskId: number): Promise<void> {
  await customFetch<void>(`/api/v1/tasks/${taskId}/recurrence`, {
    method: 'DELETE',
  });
}
