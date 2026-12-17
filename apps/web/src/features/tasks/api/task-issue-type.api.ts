import { customFetch } from '@vernoxy-pulse/api-client';
import type { TaskDetailDto } from '../types';

export async function updateTaskIssueType(
  taskId: number,
  issueTypeId: number | null,
): Promise<TaskDetailDto> {
  return customFetch<TaskDetailDto>(`/api/v1/tasks/${taskId}/issue-type`, {
    method: 'PATCH',
    body: JSON.stringify({ issue_type_id: issueTypeId }),
  });
}
