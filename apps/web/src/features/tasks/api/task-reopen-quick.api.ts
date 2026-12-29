import { customFetch } from '@vernoxy-pulse/api-client';
import type { TaskDetailDto } from '../types';

export interface AccessibleProjectMember {
  emp_id: number;
  name: string;
}

export interface AccessibleProject {
  project_id: number;
  project_no: string;
  project_name: string;
  is_pm: boolean;
  project_manager_id?: number;
  member_ids: number[];
  members: AccessibleProjectMember[];
}

export interface CreateQuickTaskPayload {
  title: string;
  description?: string;
  priority?: 'low' | 'medium' | 'high';
  task_type_id?: number | null;
  issue_type_id?: number | null;
  epic_id?: number | null;
  sprint_id?: number | null;
  project_id?: number | null;
  assignee_ids?: number[];
  due_date?: string;
  start_date?: string;
  allocated_minutes?: number | null;
  story_points?: number | null;
  has_sub_tasks?: boolean;
  other_task_type?: string;
}

export interface ConvertQuickTaskPayload {
  project_id: number;
  issue_type_id?: number | null;
  epic_id?: number | null;
  sprint_id?: number | null;
}

export async function fetchAccessibleProjects(): Promise<AccessibleProject[]> {
  const res = await customFetch<AccessibleProject[] | { data?: AccessibleProject[] }>(
    '/api/v1/my-tasks/projects',
    { method: 'GET' },
  );
  if (Array.isArray(res)) return res;
  if (res && Array.isArray((res as any).data)) return (res as any).data;
  return [];
}

export async function createQuickTaskApi(payload: CreateQuickTaskPayload): Promise<TaskDetailDto> {
  const res = await customFetch<TaskDetailDto | { data?: TaskDetailDto }>(
    '/api/v1/my-tasks/quick-task',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  return ((res as any)?.data ?? res) as TaskDetailDto;
}

export async function convertQuickTaskApi(
  taskId: number,
  payload: ConvertQuickTaskPayload,
): Promise<TaskDetailDto> {
  const res = await customFetch<TaskDetailDto | { data?: TaskDetailDto }>(
    `/api/v1/my-tasks/${taskId}/convert`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  return ((res as any)?.data ?? res) as TaskDetailDto;
}

export async function reopenTaskApi(taskId: number, reason: string): Promise<TaskDetailDto> {
  const res = await customFetch<TaskDetailDto | { data?: TaskDetailDto }>(
    `/api/v1/tasks/${taskId}/reopen`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: reason.trim() }),
    },
  );
  return ((res as any)?.data ?? res) as TaskDetailDto;
}
