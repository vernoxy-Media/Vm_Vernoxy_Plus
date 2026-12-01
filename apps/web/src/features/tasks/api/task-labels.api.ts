import { customFetch } from '@vernoxy-pulse/api-client';

export interface TaskLabel {
  label_id: number;
  project_id: number;
  name: string;
  color: string;
  description: string | null;
}

export async function fetchProjectLabels(projectId: number): Promise<TaskLabel[]> {
  return customFetch<TaskLabel[]>(`/api/v1/projects/${projectId}/labels`);
}

export async function createProjectLabel(
  projectId: number,
  payload: { name: string; color: string; description?: string | null },
): Promise<TaskLabel> {
  return customFetch<TaskLabel>(`/api/v1/projects/${projectId}/labels`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateProjectLabel(
  projectId: number,
  labelId: number,
  payload: { name?: string; color?: string; description?: string | null },
): Promise<TaskLabel> {
  return customFetch<TaskLabel>(`/api/v1/projects/${projectId}/labels/${labelId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteProjectLabel(projectId: number, labelId: number): Promise<void> {
  await customFetch<{ deleted: boolean }>(`/api/v1/projects/${projectId}/labels/${labelId}`, {
    method: 'DELETE',
  });
}

export async function attachTaskLabel(taskId: number, labelId: number): Promise<TaskLabel[]> {
  return customFetch<TaskLabel[]>(`/api/v1/tasks/${taskId}/labels`, {
    method: 'POST',
    body: JSON.stringify({ label_id: labelId }),
  });
}

export async function detachTaskLabel(taskId: number, labelId: number): Promise<TaskLabel[]> {
  return customFetch<TaskLabel[]>(`/api/v1/tasks/${taskId}/labels/${labelId}`, {
    method: 'DELETE',
  });
}

export async function fetchVisibleLabelOptions(): Promise<string[]> {
  return customFetch<string[]>('/api/v1/tasks/labels/options');
}
