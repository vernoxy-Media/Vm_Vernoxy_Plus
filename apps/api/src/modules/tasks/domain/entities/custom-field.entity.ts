export const CUSTOM_FIELD_TYPES = [
  'short_text',
  'paragraph',
  'number',
  'date',
  'single_select',
  'multi_select',
  'user',
] as const;

export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

export interface CustomFieldOptionEntity {
  option_id: number;
  field_id: number;
  label: string;
  color: string | null;
  position: number;
  is_archived: boolean;
}

export interface ProjectCustomFieldEntity {
  field_id: number;
  project_id: number;
  name: string;
  field_type: CustomFieldType;
  description: string | null;
  is_required: boolean;
  position: number;
  is_archived: boolean;
  used_count: number;
  created_at: Date;
  updated_at: Date | null;
  options: CustomFieldOptionEntity[];
}

export type CustomFieldRawValue =
  | string
  | number
  | number[]
  | null
  | undefined;

export interface TaskCustomFieldValueEntity {
  field_id: number;
  name: string;
  field_type: CustomFieldType;
  description: string | null;
  is_required: boolean;
  is_archived: boolean;
  position: number;
  options: CustomFieldOptionEntity[];
  /** Normalized scalar/array value for the UI and API. */
  value: string | number | number[] | null;
  /** Human-readable display value (for history, Move preview, read-only). */
  display_value: string | null;
  /** Selected user details when field_type === 'user'. */
  user?: {
    emp_id: number;
    name: string;
    profile_picture: string | null;
  } | null;
}

export interface NormalizedCustomFieldWrite {
  field_id: number;
  value_type: CustomFieldType;
  text_value: string | null;
  number_value: number | null;
  date_value: Date | null;
  option_ids: number[];
  employee_id: number | null;
}
