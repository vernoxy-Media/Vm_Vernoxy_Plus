import { customFetch } from '@vernoxy-pulse/api-client';

export type DefaultAssigneeRule = 'none' | 'component_lead' | 'project_lead';

export interface ProjectComponentItem {
  component_id: number;
  project_id: number;
  name: string;
  description: string | null;
  lead_emp_id: number | null;
  lead_name: string | null;
  lead_avatar: string | null;
  default_assignee: DefaultAssigneeRule;
  issue_count: number;
  created_at: string;
  updated_at: string | null;
}

export interface TaskComponentRef {
  component_id: number;
  name: string;
}

export async function fetchProjectComponents(
  projectId: number,
): Promise<ProjectComponentItem[]> {
  return customFetch<ProjectComponentItem[]>(
    `/api/v1/projects/${projectId}/components`,
  );
}

export async function createProjectComponent(
  projectId: number,
  body: {
    name: string;
    description?: string | null;
    lead_emp_id?: number | null;
    default_assignee?: DefaultAssigneeRule;
  },
): Promise<ProjectComponentItem> {
  return customFetch<ProjectComponentItem>(
    `/api/v1/projects/${projectId}/components`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
}

export async function updateProjectComponent(
  projectId: number,
  componentId: number,
  body: {
    name?: string;
    description?: string | null;
    lead_emp_id?: number | null;
    default_assignee?: DefaultAssigneeRule;
  },
): Promise<ProjectComponentItem> {
  return customFetch<ProjectComponentItem>(
    `/api/v1/projects/${projectId}/components/${componentId}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
}

export async function deleteProjectComponent(
  projectId: number,
  componentId: number,
): Promise<{ component_id: number; project_id: number }> {
  return customFetch<{ component_id: number; project_id: number }>(
    `/api/v1/projects/${projectId}/components/${componentId}`,
    { method: 'DELETE' },
  );
}

export async function setTaskComponents(
  taskId: number,
  componentIds: number[],
): Promise<{
  task_id: number;
  previous_components: TaskComponentRef[];
  next_components: TaskComponentRef[];
}> {
  return customFetch(`/api/v1/tasks/${taskId}/components`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ component_ids: componentIds }),
  });
}
