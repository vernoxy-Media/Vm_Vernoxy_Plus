import { customFetch } from '@vernoxy-pulse/api-client';
import type { TaskDetailDto } from '../types';

export type EpicStatusCategory = 'todo' | 'in_progress' | 'done';

export interface ProjectEpicItem {
  epic_id: number;
  project_id: number;
  epic_key: string;
  name: string;
  summary: string | null;
  color: string;
  start_date: string | null;
  due_date: string | null;
  status_category: EpicStatusCategory;
  owner_emp_id: number | null;
  owner_name: string | null;
  total_issues: number;
  done_issues: number;
  points_total: number;
  points_done: number;
  points_todo: number;
  points_in_progress: number;
  created_at: string;
  updated_at: string | null;
}

export interface EpicChildIssue {
  task_id: number;
  task_code: string;
  title: string;
  priority: string;
  stage: string;
  story_points: number | null;
  issue_type_id: number | null;
  issue_type_code: string;
  issue_type_label: string;
  sprint_id: number | null;
  sprint_name: string | null;
  start_date: string | null;
  due_date: string | null;
  assignees: Array<{
    employee_id: number;
    name: string;
    avatar_url: string | null;
  }>;
}

export interface ProjectEpicDetail extends ProjectEpicItem {
  children: EpicChildIssue[];
}

export interface CreateProjectEpicPayload {
  name: string;
  summary?: string | null;
  color?: string;
  start_date?: string | null;
  due_date?: string | null;
  status_category?: EpicStatusCategory;
  owner_emp_id?: number | null;
}

export type UpdateProjectEpicPayload = Partial<CreateProjectEpicPayload>;

export async function fetchProjectEpics(projectId: number): Promise<ProjectEpicItem[]> {
  return customFetch<ProjectEpicItem[]>(`/api/v1/projects/${projectId}/epics`);
}

export async function fetchProjectEpicDetail(
  projectId: number,
  epicId: number,
): Promise<ProjectEpicDetail> {
  return customFetch<ProjectEpicDetail>(`/api/v1/projects/${projectId}/epics/${epicId}`);
}

export async function createProjectEpic(
  projectId: number,
  payload: CreateProjectEpicPayload,
): Promise<ProjectEpicItem> {
  return customFetch<ProjectEpicItem>(`/api/v1/projects/${projectId}/epics`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateProjectEpic(
  projectId: number,
  epicId: number,
  payload: UpdateProjectEpicPayload,
): Promise<ProjectEpicItem> {
  return customFetch<ProjectEpicItem>(`/api/v1/projects/${projectId}/epics/${epicId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteProjectEpic(
  projectId: number,
  epicId: number,
): Promise<{ deleted: true; epic_id: number; epic_key: string; unlinked_task_ids: number[] }> {
  return customFetch(`/api/v1/projects/${projectId}/epics/${epicId}`, {
    method: 'DELETE',
  });
}

export async function updateTaskEpic(
  taskId: number,
  epicId: number | null,
): Promise<TaskDetailDto> {
  return customFetch<TaskDetailDto>(`/api/v1/tasks/${taskId}/epic`, {
    method: 'PATCH',
    body: JSON.stringify({ epic_id: epicId }),
  });
}
