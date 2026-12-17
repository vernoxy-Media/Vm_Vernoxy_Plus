export type WorkLogCategory = 'development' | 'qa' | 'bug_fix';
export type WorkLogSource = 'timer' | 'manual' | 'legacy';

export interface TaskWorkLogEntryEntity {
  work_log_id: number;
  task_id: number;
  task_code?: string;
  task_title?: string;
  employee_id: number;
  employee_name: string;
  employee_avatar_url?: string | null;
  category: WorkLogCategory;
  started_at: Date;
  duration_minutes: number;
  description: string | null;
  source: WorkLogSource;
  edited_at: Date | null;
  edited_by: number | null;
  edited_by_name?: string | null;
  created_at: Date;
}

export interface TaskCategoryTotals {
  development_minutes: number;
  qa_minutes: number;
  bug_fix_minutes: number;
  total_minutes: number;
}
