export type RecurrenceFrequency = 'daily' | 'weekly' | 'monthly';
export type RecurrenceEndType = 'never' | 'on_date' | 'after_count';
export type RecurrenceStatus = 'active' | 'paused' | 'completed';

export interface TaskRecurrenceEntity {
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
  last_run_at: Date | null;
  created_by: number;
  owner_name?: string | null;
  summary_text?: string;
  next_dates?: string[];
}
