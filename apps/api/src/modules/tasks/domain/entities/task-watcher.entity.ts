export interface TaskWatcherEntity {
  task_watcher_id: number;
  task_id: number;
  employee_id: number;
  name: string;
  email: string;
  avatar_url: string | null;
  role_name: string | null;
  added_by: number | null;
  created_at: Date;
}

export interface TaskWatcherListResult {
  watchers: TaskWatcherEntity[];
  is_watching: boolean;
  can_manage: boolean;
}
