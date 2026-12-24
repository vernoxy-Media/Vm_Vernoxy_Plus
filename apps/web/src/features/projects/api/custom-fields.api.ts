import { customFetch } from '@vernoxy-pulse/api-client';

export type CustomFieldType =
  | 'short_text'
  | 'paragraph'
  | 'number'
  | 'date'
  | 'single_select'
  | 'multi_select'
  | 'user';

export interface CustomFieldOption {
  option_id: number;
  field_id: number;
  label: string;
  color: string | null;
  position: number;
  is_archived: boolean;
}

export interface ProjectCustomFieldItem {
  field_id: number;
  project_id: number;
  name: string;
  field_type: CustomFieldType;
  description: string | null;
  is_required: boolean;
  position: number;
  is_archived: boolean;
  used_count: number;
  created_at: string;
  updated_at: string | null;
  options: CustomFieldOption[];
}

export interface TaskCustomFieldValueItem {
  field_id: number;
  name: string;
  field_type: CustomFieldType;
  description: string | null;
  is_required: boolean;
  is_archived: boolean;
  position: number;
  options: CustomFieldOption[];
  value: string | number | number[] | null;
  display_value: string | null;
  user?: {
    emp_id: number;
    name: string;
    profile_picture: string | null;
  } | null;
}

export async function fetchProjectCustomFields(
  projectId: number,
  includeArchived = false,
): Promise<ProjectCustomFieldItem[]> {
  const qs = includeArchived ? '?includeArchived=true' : '';
  return customFetch<ProjectCustomFieldItem[]>(
    `/api/v1/projects/${projectId}/custom-fields${qs}`,
  );
}

export async function createProjectCustomField(
  projectId: number,
  body: {
    name: string;
    field_type: CustomFieldType;
    description?: string | null;
    is_required?: boolean;
    options?: Array<{ label: string; color?: string | null }>;
  },
): Promise<ProjectCustomFieldItem> {
  return customFetch<ProjectCustomFieldItem>(
    `/api/v1/projects/${projectId}/custom-fields`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
}

export async function updateProjectCustomField(
  projectId: number,
  fieldId: number,
  body: {
    name?: string;
    description?: string | null;
    is_required?: boolean;
    is_archived?: boolean;
    options?: Array<{
      option_id?: number;
      label: string;
      color?: string | null;
      is_archived?: boolean;
      position?: number;
    }>;
  },
): Promise<ProjectCustomFieldItem> {
  return customFetch<ProjectCustomFieldItem>(
    `/api/v1/projects/${projectId}/custom-fields/${fieldId}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
}

export async function reorderProjectCustomFields(
  projectId: number,
  fieldIds: number[],
): Promise<void> {
  await customFetch<void>(
    `/api/v1/projects/${projectId}/custom-fields/reorder`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ field_ids: fieldIds }),
    },
  );
}

export async function deleteProjectCustomField(
  projectId: number,
  fieldId: number,
): Promise<void> {
  await customFetch<void>(
    `/api/v1/projects/${projectId}/custom-fields/${fieldId}`,
    { method: 'DELETE' },
  );
}

export async function fetchTaskCustomFields(
  taskId: number,
): Promise<TaskCustomFieldValueItem[]> {
  return customFetch<TaskCustomFieldValueItem[]>(
    `/api/v1/tasks/${taskId}/custom-fields`,
  );
}

export async function setTaskCustomFields(
  taskId: number,
  values: Record<string, string | number | number[] | null>,
): Promise<TaskCustomFieldValueItem[]> {
  return customFetch<TaskCustomFieldValueItem[]>(
    `/api/v1/tasks/${taskId}/custom-fields`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values }),
    },
  );
}
