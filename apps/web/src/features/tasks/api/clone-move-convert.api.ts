import { customFetch } from '@vernoxy-pulse/api-client';
import type { TaskDetailDto } from '../types';

async function unwrap<T>(res: { data?: T } | T): Promise<T> {
  if (res && typeof res === 'object' && 'data' in res) {
    return (res as { data: T }).data;
  }
  return res as T;
}

export interface MoveProjectPreview {
  task_id: number;
  task_code: string;
  source_project_id: number | null;
  target_project_id: number;
  target_project_key: string;
  target_project_name: string;
  target_project_manager_id: number | null;
  next_key_preview: string;
  subtasks_count: number;
  cleared_sprint_name: string | null;
  cleared_epic_name: string | null;
  cleared_fix_version_name: string | null;
  cleared_labels: string[];
  cleared_components: string[];
  cleared_custom_fields?: Array<{ field_id: number; name: string; display_value: string }>;
  has_recurring_rule?: boolean;
  cleared_assignees: string[];
  cleared_lead_name: string | null;
  cleared_qa_name: string | null;
  moved_bugs: string[];
  cleared_bug_assignees: Array<{ bug_code: string; assignee_name: string }>;
}

export interface MoveProjectResult {
  task: TaskDetailDto;
  old_task_code: string;
  new_task_code: string;
  source_project_id: number;
  target_project_id: number;
  moved_subtask_count: number;
}

export async function cloneIssueApi(
  taskId: number,
  payload: {
    title?: string;
    include_subtasks: boolean;
    include_links: boolean;
    include_labels_components: boolean;
  },
): Promise<TaskDetailDto> {
  const res = await customFetch<TaskDetailDto>(`/api/v1/tasks/${taskId}/clone`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return unwrap<TaskDetailDto>(res);
}

export async function previewMoveIssueApi(
  taskId: number,
  targetProjectId: number,
): Promise<MoveProjectPreview> {
  const res = await customFetch<MoveProjectPreview>(
    `/api/v1/tasks/${taskId}/move-preview?targetProjectId=${targetProjectId}`,
  );
  return unwrap<MoveProjectPreview>(res);
}

export async function moveIssueProjectApi(
  taskId: number,
  targetProjectId: number,
): Promise<MoveProjectResult> {
  const res = await customFetch<MoveProjectResult>(`/api/v1/tasks/${taskId}/move-project`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target_project_id: targetProjectId }),
  });
  return unwrap<MoveProjectResult>(res);
}

export async function convertIssueTypeApi(
  taskId: number,
  payload: {
    issue_type_id?: number | null;
    convert_to_subtask?: boolean;
    parent_task_id?: number | null;
  },
): Promise<TaskDetailDto> {
  const res = await customFetch<TaskDetailDto>(`/api/v1/tasks/${taskId}/issue-type`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return unwrap<TaskDetailDto>(res);
}

export async function resolveIssueKeyApi(
  key: string,
): Promise<{ task_id: number; project_id: number | null; task_code: string }> {
  const res = await customFetch<{ task_id: number; project_id: number | null; task_code: string }>(
    `/api/v1/issues/resolve/${encodeURIComponent(key)}`,
  );
  return unwrap<{ task_id: number; project_id: number | null; task_code: string }>(res);
}
