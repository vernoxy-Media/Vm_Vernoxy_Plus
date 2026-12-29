import { customFetch } from '@vernoxy-pulse/api-client';

export interface TaskCommentAttachment {
  attachment_id: number;
  name: string;
  mime: string;
  size: number;
  url: string;
}

export interface TaskCommentReaction {
  emoji: string;
  count: number;
  reacted_by_me: boolean;
  employee_ids: number[];
}

export interface TaskCommentMentionedEmployee {
  emp_id: number;
  name: string;
}

export interface TaskComment {
  comment_id: number;
  task_id: number;
  parent_comment_id: number | null;
  author_emp_id: number;
  author_name: string;
  author_avatar: string | null;
  author_type?: 'employee' | 'automation';
  automation_rule_id?: number | null;
  automation_rule_name?: string | null;
  body: string;
  mentioned_emp_ids: number[];
  mentioned_employees: TaskCommentMentionedEmployee[];
  attachments: TaskCommentAttachment[];
  reactions: TaskCommentReaction[];
  is_edited: boolean;
  edited_at: string | null;
  is_deleted?: boolean;
  created_at: string;
  updated_at: string | null;
  replies: TaskComment[];
}

export interface TaskMentionableEmployee {
  emp_id: number;
  name: string;
  role_name: string | null;
  profile_picture: string | null;
}

export interface CreateTaskCommentPayload {
  body: string;
  parent_comment_id?: number | null;
  mentioned_emp_ids?: number[];
  attachment_ids?: number[];
}

export interface UpdateTaskCommentPayload {
  body: string;
  mentioned_emp_ids?: number[];
  attachment_ids?: number[];
}

export async function fetchTaskComments(taskId: number): Promise<TaskComment[]> {
  return customFetch<TaskComment[]>(`/api/v1/tasks/${taskId}/comments`);
}

export async function fetchTaskMentionable(taskId: number): Promise<TaskMentionableEmployee[]> {
  return customFetch<TaskMentionableEmployee[]>(`/api/v1/tasks/${taskId}/mentionable`);
}

export async function createTaskComment(
  taskId: number,
  payload: CreateTaskCommentPayload,
): Promise<TaskComment> {
  return customFetch<TaskComment>(`/api/v1/tasks/${taskId}/comments`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateTaskComment(
  taskId: number,
  commentId: number,
  payload: UpdateTaskCommentPayload,
): Promise<TaskComment> {
  return customFetch<TaskComment>(`/api/v1/tasks/${taskId}/comments/${commentId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteTaskComment(taskId: number, commentId: number): Promise<void> {
  await customFetch<{ deleted: boolean }>(`/api/v1/tasks/${taskId}/comments/${commentId}`, {
    method: 'DELETE',
  });
}

export async function toggleTaskCommentReaction(
  taskId: number,
  commentId: number,
  emoji: string,
): Promise<{ added: boolean; reactions: TaskCommentReaction[] }> {
  return customFetch<{ added: boolean; reactions: TaskCommentReaction[] }>(
    `/api/v1/tasks/${taskId}/comments/${commentId}/reactions`,
    {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    },
  );
}

export async function uploadTaskCommentFile(file: File): Promise<TaskCommentAttachment> {
  const form = new FormData();
  form.append('file', file);
  form.append('entity_type', 'task_comment');
  form.append('entity_id', '0');

  const uploaded = await customFetch<{ attachment_id: number }>('/api/v1/attachments/upload', {
    method: 'POST',
    body: form,
  });

  return {
    attachment_id: uploaded.attachment_id,
    name: file.name,
    mime: file.type || 'application/octet-stream',
    size: file.size,
    url: `/api/v1/attachments/${uploaded.attachment_id}/download`,
  };
}
