import type {
  CustomFieldOptionEntity,
  CustomFieldType,
  NormalizedCustomFieldWrite,
  ProjectCustomFieldEntity,
  TaskCustomFieldValueEntity,
} from '../entities/custom-field.entity';

export interface CreateCustomFieldInput {
  project_id: number;
  name: string;
  field_type: CustomFieldType;
  description: string | null;
  is_required: boolean;
  options: Array<{ label: string; color?: string | null }>;
  actor_emp_id: number;
}

export interface UpdateCustomFieldInput {
  name?: string;
  description?: string | null;
  is_required?: boolean;
  is_archived?: boolean;
  options?: Array<{
    option_id?: number;
    label: string;
    color?: string | null;
    is_archived?: boolean;
    position: number;
  }>;
  actor_emp_id: number;
}

export interface CustomFieldRepositoryPort {
  listByProject(projectId: number, includeArchived?: boolean): Promise<ProjectCustomFieldEntity[]>;
  findById(fieldId: number): Promise<ProjectCustomFieldEntity | null>;
  create(input: CreateCustomFieldInput): Promise<ProjectCustomFieldEntity>;
  update(fieldId: number, input: UpdateCustomFieldInput): Promise<ProjectCustomFieldEntity>;
  reorder(projectId: number, fieldIds: number[], actorEmpId: number): Promise<void>;
  softDelete(fieldId: number, actorEmpId: number): Promise<void>;
  countUsedIssues(fieldId: number): Promise<number>;

  getTaskValues(taskId: number, projectId: number): Promise<TaskCustomFieldValueEntity[]>;
  setTaskValues(input: {
    taskId: number;
    projectId: number;
    writes: Array<{ fieldId: number; normalized: NormalizedCustomFieldWrite | null }>;
    actorEmpId: number;
    historyEntries: Array<{
      fieldName: string;
      oldDisplay: string | null;
      newDisplay: string | null;
    }>;
  }): Promise<TaskCustomFieldValueEntity[]>;
  listClearedPreviewForTask(taskId: number): Promise<Array<{ field_id: number; name: string; display_value: string }>>;
  addOption?(fieldId: number, label: string, color?: string | null): Promise<CustomFieldOptionEntity>;
}
