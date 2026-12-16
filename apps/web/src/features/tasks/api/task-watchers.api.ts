import { customFetch } from '@vernoxy-pulse/api-client';

export interface TaskWatcher {
  employee_id: number;
  name: string;
  role_name: string | null;
  profile_picture: string | null;
  added_by: number | null;
  created_at: string;
}

export interface TaskWatcherListResponse {
  watchers: TaskWatcher[];
  is_watching: boolean;
  can_manage: boolean;
}

export interface TaskWatcherCandidate {
  emp_id: number;
  name: string;
  role_name: string | null;
  profile_picture: string | null;
}

export async function fetchTaskWatchers(taskId: number): Promise<TaskWatcherListResponse> {
  return customFetch<TaskWatcherListResponse>(`/api/v1/tasks/${taskId}/watchers`);
}

export async function fetchTaskWatcherCandidates(taskId: number): Promise<TaskWatcherCandidate[]> {
  return customFetch<TaskWatcherCandidate[]>(`/api/v1/tasks/${taskId}/watchers/candidates`);
}

export async function watchTaskSelf(taskId: number): Promise<TaskWatcherListResponse> {
  return customFetch<TaskWatcherListResponse>(`/api/v1/tasks/${taskId}/watchers/me`, {
    method: 'POST',
  });
}

export async function unwatchTaskSelf(taskId: number): Promise<TaskWatcherListResponse> {
  return customFetch<TaskWatcherListResponse>(`/api/v1/tasks/${taskId}/watchers/me`, {
    method: 'DELETE',
  });
}

export async function addTaskWatcher(
  taskId: number,
  employeeId: number,
): Promise<TaskWatcherListResponse> {
  return customFetch<TaskWatcherListResponse>(`/api/v1/tasks/${taskId}/watchers`, {
    method: 'POST',
    body: JSON.stringify({ employee_id: employeeId }),
  });
}

export async function removeTaskWatcher(
  taskId: number,
  employeeId: number,
): Promise<TaskWatcherListResponse> {
  return customFetch<TaskWatcherListResponse>(`/api/v1/tasks/${taskId}/watchers/${employeeId}`, {
    method: 'DELETE',
  });
}
