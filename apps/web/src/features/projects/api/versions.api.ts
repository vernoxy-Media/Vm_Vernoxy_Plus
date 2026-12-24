import { customFetch } from '@vernoxy-pulse/api-client';
import { downloadSalesFile } from '@/features/sales/utils/download';
import { unwrap } from '@/features/tasks/utils/my-timer';
import type {
  ProjectVersionItem,
  ReleaseNotesData,
  VersionStatus,
} from '@/features/tasks/utils/release-notes';

export async function fetchProjectVersions(
  projectId: number,
): Promise<ProjectVersionItem[]> {
  return unwrap<ProjectVersionItem[]>(
    await customFetch(`/api/v1/projects/${projectId}/versions`),
  );
}

export async function createProjectVersion(
  projectId: number,
  payload: {
    name: string;
    description?: string | null;
    start_date?: string | null;
    release_date?: string | null;
  },
): Promise<ProjectVersionItem> {
  return unwrap<ProjectVersionItem>(
    await customFetch(`/api/v1/projects/${projectId}/versions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  );
}

export async function updateProjectVersion(
  projectId: number,
  versionId: number,
  payload: {
    name?: string;
    description?: string | null;
    start_date?: string | null;
    release_date?: string | null;
    status?: VersionStatus;
  },
): Promise<ProjectVersionItem> {
  return unwrap<ProjectVersionItem>(
    await customFetch(`/api/v1/projects/${projectId}/versions/${versionId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  );
}

export async function releaseProjectVersion(
  projectId: number,
  versionId: number,
  payload: {
    release_date?: string | null;
    unresolved_action?: 'leave' | 'move';
    move_to_version_id?: number | null;
  },
): Promise<{
  version: ProjectVersionItem;
  moved_count: number;
  moved_task_ids: number[];
}> {
  return unwrap(
    await customFetch(
      `/api/v1/projects/${projectId}/versions/${versionId}/release`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
  );
}

export async function deleteProjectVersion(
  projectId: number,
  versionId: number,
): Promise<void> {
  await customFetch(`/api/v1/projects/${projectId}/versions/${versionId}`, {
    method: 'DELETE',
  });
}

export async function fetchVersionReleaseNotes(
  projectId: number,
  versionId: number,
): Promise<ReleaseNotesData> {
  return unwrap<ReleaseNotesData>(
    await customFetch(
      `/api/v1/projects/${projectId}/versions/${versionId}/release-notes`,
    ),
  );
}

export async function exportReleaseNotesXlsx(
  projectId: number,
  versionId: number,
  versionName: string,
): Promise<void> {
  const safeName = versionName.replace(/[^A-Za-z0-9._-]+/g, '-');
  await downloadSalesFile(
    `/api/v1/projects/${projectId}/versions/${versionId}/release-notes?format=xlsx`,
    { fallbackFilename: `release-notes-${safeName}.xlsx` },
  );
}

export async function setTaskFixVersion(
  taskId: number,
  fixVersionId: number | null,
): Promise<{
  task_id: number;
  project_id: number | null;
  next_version_id: number | null;
  next_version_name: string | null;
}> {
  return unwrap(
    await customFetch(`/api/v1/tasks/${taskId}/fix-version`, {
      method: 'PATCH',
      body: JSON.stringify({ fix_version_id: fixVersionId }),
    }),
  );
}
