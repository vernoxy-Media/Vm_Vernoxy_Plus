import { customFetch } from '@vernoxy-pulse/api-client';
import type { TaskPriority, TaskStage } from '../types';

export interface BulkTaskUpdatesPayload {
  assignee_ids?: number[];
  stage?: TaskStage;
  hold_reason?: string;
  note?: string;
  sprint_id?: number | null;
  epic_id?: number | null;
  fix_version_id?: number | null;
  issue_type_id?: number | null;
  add_label_ids?: number[];
  remove_label_ids?: number[];
  add_component_ids?: number[];
  remove_component_ids?: number[];
  priority?: Exclude<TaskPriority, 'critical'> | 'low' | 'medium' | 'high';
  story_points?: number | null;
}

export interface BulkTasksPayload {
  task_ids: number[];
  action?: 'update' | 'delete';
  updates?: BulkTaskUpdatesPayload;
}

export interface BulkTaskResultItem {
  task_id: number;
  task_code: string | null;
  title: string | null;
  status: 'updated' | 'will_update' | 'skipped' | 'will_skip';
  reason: string | null;
}

export interface BulkTasksResponse {
  total: number;
  updated_count: number;
  skipped_count: number;
  results: BulkTaskResultItem[];
}

export async function previewBulkTasks(payload: BulkTasksPayload): Promise<BulkTasksResponse> {
  return customFetch<BulkTasksResponse>('/api/v1/tasks/bulk/preview', {
    method: 'POST',
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function applyBulkTasks(payload: BulkTasksPayload): Promise<BulkTasksResponse> {
  return customFetch<BulkTasksResponse>('/api/v1/tasks/bulk', {
    method: 'POST',
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
  });
}
