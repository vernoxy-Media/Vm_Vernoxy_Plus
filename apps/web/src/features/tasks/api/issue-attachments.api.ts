import { customFetch, getAccessToken } from '@vernoxy-pulse/api-client';

export interface IssueAttachmentItem {
  attachment_id: number;
  entity_type: string;
  entity_id: number;
  file_name: string;
  file_url: string;
  file_size_bytes: number;
  mime_type: string;
  display_order: number;
  created_at: string;
  created_by: number | null;
  created_by_name: string | null;
}

export interface BugAttachmentsResponse {
  items: IssueAttachmentItem[];
  legacy_attachment_url: string | null;
}

export async function fetchTaskAttachments(
  taskId: number,
): Promise<IssueAttachmentItem[]> {
  return customFetch<IssueAttachmentItem[]>(
    `/api/v1/tasks/${taskId}/attachments`,
  );
}

export async function deleteTaskAttachment(
  taskId: number,
  attachmentId: number,
): Promise<{ attachment_id: number; deleted: boolean }> {
  return customFetch<{ attachment_id: number; deleted: boolean }>(
    `/api/v1/tasks/${taskId}/attachments/${attachmentId}`,
    { method: 'DELETE' },
  );
}

export async function fetchBugAttachments(
  projectId: number,
  bugId: number,
): Promise<BugAttachmentsResponse> {
  return customFetch<BugAttachmentsResponse>(
    `/api/v1/projects/${projectId}/bugs/${bugId}/attachments`,
  );
}

export async function deleteBugAttachment(
  projectId: number,
  bugId: number,
  attachmentId: number,
): Promise<{ attachment_id: number; deleted: boolean }> {
  return customFetch<{ attachment_id: number; deleted: boolean }>(
    `/api/v1/projects/${projectId}/bugs/${bugId}/attachments/${attachmentId}`,
    { method: 'DELETE' },
  );
}

export function uploadAttachmentWithProgress(
  url: string,
  file: File,
  onProgress: (percent: number) => void,
): Promise<IssueAttachmentItem> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.withCredentials = true;
    const token = getAccessToken();
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as IssueAttachmentItem);
        } catch {
          reject(new Error('Invalid upload response.'));
        }
      } else {
        try {
          const body = JSON.parse(xhr.responseText);
          reject(new Error(body.detail || body.message || `Upload failed (${xhr.status})`));
        } catch {
          reject(new Error(`Upload failed (${xhr.status})`));
        }
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading file.'));

    const fd = new FormData();
    fd.append('file', file);
    xhr.send(fd);
  });
}

export async function fetchAuthenticatedBlobUrl(downloadUrl: string): Promise<string> {
  const token = getAccessToken();
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(downloadUrl, {
    credentials: 'include',
    headers,
  });
  if (!res.ok) {
    throw new Error(`Could not load file (${res.status})`);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
