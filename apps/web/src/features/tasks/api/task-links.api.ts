import { customFetch } from '@vernoxy-pulse/api-client';

export type TaskLinkDirection = 'outward' | 'inward';

export interface TaskLinkType {
  link_type_id: number;
  code: string;
  label: string;
  label_inward: string | null;
  is_symmetric: boolean;
}

export interface TaskLinkCounterpart {
  task_id: number;
  task_code: string;
  title: string;
  stage: string;
  priority: string;
  issue_type_id?: number | null;
  issue_type_code?: string;
  issue_type_label?: string;
  project_id: number | null;
  project_no: string | null;
  project_name: string | null;
  assignees: Array<{
    employee_id: number;
    name: string;
    avatar_url: string | null;
  }>;
}

export interface TaskLinkItem {
  task_link_id: number;
  link_type_id: number;
  link_type_code: string;
  direction: TaskLinkDirection;
  label: string;
  linked_task: TaskLinkCounterpart;
  created_at: string;
  created_by: number | null;
}

export interface TaskLinkGroup {
  label: string;
  link_type_id: number;
  link_type_code: string;
  direction: TaskLinkDirection;
  links: TaskLinkItem[];
}

export interface TaskLinksResponse {
  groups: TaskLinkGroup[];
  can_manage: boolean;
}

export interface TaskSearchResult {
  task_id: number;
  task_code: string;
  title: string;
  stage: string;
  priority: string;
  issue_type_id?: number | null;
  issue_type_code?: string;
  issue_type_label?: string;
  project_id: number | null;
  project_no: string | null;
  project_name: string | null;
}

export async function fetchTaskLinkTypes(): Promise<TaskLinkType[]> {
  return customFetch<TaskLinkType[]>('/api/v1/tasks/link-types');
}

export async function fetchTaskLinks(taskId: number): Promise<TaskLinksResponse> {
  return customFetch<TaskLinksResponse>(`/api/v1/tasks/${taskId}/links`);
}

export async function createTaskLink(
  taskId: number,
  payload: { link_type_id: number; target_task_id: number; direction: TaskLinkDirection },
): Promise<TaskLinksResponse> {
  return customFetch<TaskLinksResponse>(`/api/v1/tasks/${taskId}/links`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function removeTaskLink(
  taskId: number,
  linkId: number,
): Promise<TaskLinksResponse> {
  return customFetch<TaskLinksResponse>(`/api/v1/tasks/${taskId}/links/${linkId}`, {
    method: 'DELETE',
  });
}

export async function searchLinkableTasks(params: {
  q?: string;
  project_id?: number | null;
  exclude_id?: number | null;
}): Promise<TaskSearchResult[]> {
  const qs = new URLSearchParams();
  if (params.q?.trim()) qs.set('q', params.q.trim());
  if (params.project_id) qs.set('project_id', String(params.project_id));
  if (params.exclude_id) qs.set('exclude_id', String(params.exclude_id));
  const query = qs.toString();
  return customFetch<TaskSearchResult[]>(`/api/v1/tasks/search${query ? `?${query}` : ''}`);
}
