import { AccessPolicy } from '../../../auth/public-api';
import {
  type CustomFieldRawValue,
  type NormalizedCustomFieldWrite,
  type ProjectCustomFieldEntity,
  type TaskCustomFieldValueEntity,
} from '../../domain/entities/custom-field.entity';
import {
  CustomFieldConflictError,
  CustomFieldNotFoundError,
  CustomFieldValidationError,
  TaskCompletedLockedError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { type CustomFieldRepositoryPort } from '../../domain/ports/custom-field.repository.port';
import { type ProjectScopePort } from '../../domain/ports/project-scope.port';
import {
  formatCustomFieldDisplayValue,
  isEmptyCustomFieldValue,
  validateCustomFieldDescription,
  validateCustomFieldName,
  validateCustomFieldType,
  validateCustomFieldValue,
  validateOptionLabel,
} from '../../domain/services/custom-field-rules';
import { canEditIssueCollaborationFields } from '../../domain/services/issue-collaboration-policy';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export class ListProjectCustomFieldsUseCase {
  constructor(
    private readonly repo: CustomFieldRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    projectId: number;
    actorEmpId: number;
    includeArchived?: boolean;
  }): Promise<ProjectCustomFieldEntity[]> {
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const project = await this.projectScope.getAccessibleProject(
      input.projectId,
      input.actorEmpId,
      isAdmin,
    );
    if (!project) {
      throw new TaskPermissionDeniedError('You do not have access to this project.');
    }
    return this.repo.listByProject(input.projectId, Boolean(input.includeArchived));
  }
}

export class CreateProjectCustomFieldUseCase {
  constructor(
    private readonly repo: CustomFieldRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    projectId: number;
    name: unknown;
    field_type: unknown;
    description?: unknown;
    is_required?: boolean;
    options?: Array<{ label: unknown; color?: string | null }>;
    actorEmpId: number;
  }): Promise<ProjectCustomFieldEntity> {
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const project = await this.projectScope.getAccessibleProject(
      input.projectId,
      input.actorEmpId,
      isAdmin,
    );
    if (!project || (!isAdmin && !project.is_pm)) {
      throw new TaskPermissionDeniedError('Only project PMs or Admins can manage custom fields.');
    }

    const name = validateCustomFieldName(input.name);
    const fieldType = validateCustomFieldType(input.field_type);
    const description = validateCustomFieldDescription(input.description);

    const isSelect = fieldType === 'single_select' || fieldType === 'multi_select';
    const rawOptions = Array.isArray(input.options) ? input.options : [];
    const options: Array<{ label: string; color?: string | null }> = [];
    const seenLabels = new Set<string>();
    for (const opt of rawOptions) {
      const label = validateOptionLabel(opt?.label);
      const key = label.toLowerCase();
      if (seenLabels.has(key)) {
        throw new CustomFieldValidationError(`Duplicate option label "${label}".`);
      }
      seenLabels.add(key);
      options.push({ label, color: opt?.color?.trim() || null });
    }
    if (isSelect && options.length === 0) {
      throw new CustomFieldValidationError('Select fields must have at least one option.');
    }

    return this.repo.create({
      project_id: input.projectId,
      name,
      field_type: fieldType,
      description,
      is_required: Boolean(input.is_required),
      options,
      actor_emp_id: input.actorEmpId,
    });
  }
}

export class UpdateProjectCustomFieldUseCase {
  constructor(
    private readonly repo: CustomFieldRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    projectId: number;
    fieldId: number;
    name?: unknown;
    description?: unknown;
    is_required?: boolean;
    is_archived?: boolean;
    options?: Array<{
      option_id?: number;
      label: unknown;
      color?: string | null;
      is_archived?: boolean;
      position?: number;
    }>;
    actorEmpId: number;
  }): Promise<ProjectCustomFieldEntity> {
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const project = await this.projectScope.getAccessibleProject(
      input.projectId,
      input.actorEmpId,
      isAdmin,
    );
    if (!project || (!isAdmin && !project.is_pm)) {
      throw new TaskPermissionDeniedError('Only project PMs or Admins can manage custom fields.');
    }

    const existing = await this.repo.findById(input.fieldId);
    if (!existing || existing.project_id !== input.projectId) {
      throw new CustomFieldNotFoundError(input.fieldId);
    }

    const name = input.name !== undefined ? validateCustomFieldName(input.name) : undefined;
    const description =
      input.description !== undefined ? validateCustomFieldDescription(input.description) : undefined;

    let normalizedOptions:
      | Array<{
          option_id?: number;
          label: string;
          color?: string | null;
          is_archived?: boolean;
          position: number;
        }>
      | undefined;

    if (input.options !== undefined) {
      if (existing.field_type !== 'single_select' && existing.field_type !== 'multi_select') {
        throw new CustomFieldValidationError('Only select fields have options.');
      }
      const seenLabels = new Set<string>();
      normalizedOptions = input.options.map((opt, idx) => {
        const label = validateOptionLabel(opt.label);
        const key = label.toLowerCase();
        if (seenLabels.has(key)) {
          throw new CustomFieldValidationError(`Duplicate option label "${label}".`);
        }
        seenLabels.add(key);
        return {
          option_id: opt.option_id,
          label,
          color: opt.color?.trim() || null,
          is_archived: Boolean(opt.is_archived),
          position: typeof opt.position === 'number' ? opt.position : idx,
        };
      });
    }

    return this.repo.update(input.fieldId, {
      name,
      description,
      is_required: input.is_required,
      is_archived: input.is_archived,
      options: normalizedOptions,
      actor_emp_id: input.actorEmpId,
    });
  }
}

export class ReorderProjectCustomFieldsUseCase {
  constructor(
    private readonly repo: CustomFieldRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    projectId: number;
    fieldIds: number[];
    actorEmpId: number;
  }): Promise<void> {
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const project = await this.projectScope.getAccessibleProject(
      input.projectId,
      input.actorEmpId,
      isAdmin,
    );
    if (!project || (!isAdmin && !project.is_pm)) {
      throw new TaskPermissionDeniedError('Only project PMs or Admins can reorder custom fields.');
    }
    await this.repo.reorder(input.projectId, input.fieldIds, input.actorEmpId);
  }
}

export class DeleteProjectCustomFieldUseCase {
  constructor(
    private readonly repo: CustomFieldRepositoryPort,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    projectId: number;
    fieldId: number;
    actorEmpId: number;
  }): Promise<void> {
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const project = await this.projectScope.getAccessibleProject(
      input.projectId,
      input.actorEmpId,
      isAdmin,
    );
    if (!project || (!isAdmin && !project.is_pm)) {
      throw new TaskPermissionDeniedError('Only project PMs or Admins can delete custom fields.');
    }

    const existing = await this.repo.findById(input.fieldId);
    if (!existing || existing.project_id !== input.projectId) {
      throw new CustomFieldNotFoundError(input.fieldId);
    }

    const used = await this.repo.countUsedIssues(input.fieldId);
    if (used > 0) {
      throw new CustomFieldConflictError(
        `Cannot delete "${existing.name}" because ${used} issue(s) have values. Archive it instead.`,
      );
    }

    await this.repo.softDelete(input.fieldId, input.actorEmpId);
  }
}

export class GetTaskCustomFieldsUseCase {
  constructor(
    private readonly repo: CustomFieldRepositoryPort,
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly accessPolicy?: AccessPolicy,
  ) {}

  async execute(input: {
    taskId: number;
    actorEmpId: number;
  }): Promise<TaskCustomFieldValueEntity[]> {
    const isAdmin = this.accessPolicy
      ? await this.accessPolicy.canManageTasks(input.actorEmpId)
      : false;
    const { task } = await this.getTaskDetail.execute(input.taskId, input.actorEmpId, isAdmin);
    if (!task.project_id) return [];
    return this.repo.getTaskValues(task.task_id, task.project_id);
  }
}

export class SetTaskCustomFieldsUseCase {
  constructor(
    private readonly repo: CustomFieldRepositoryPort,
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly projectScope: ProjectScopePort,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(input: {
    taskId: number;
    values: Record<string, CustomFieldRawValue>;
    actorEmpId: number;
  }): Promise<TaskCustomFieldValueEntity[]> {
    const isAdmin = await this.accessPolicy.canManageTasks(input.actorEmpId);
    const { task } = await this.getTaskDetail.execute(input.taskId, input.actorEmpId, isAdmin);
    if (!task.project_id) {
      throw new CustomFieldValidationError('Only project issues support custom fields.');
    }
    if (task.stage === 'completed') {
      throw new TaskCompletedLockedError(task.task_id);
    }

    const project = await this.projectScope.getAccessibleProject(
      task.project_id,
      input.actorEmpId,
      isAdmin,
    );
    if (!project) {
      throw new TaskPermissionDeniedError('You do not have access to this project.');
    }

    const canEdit = canEditIssueCollaborationFields({
      actorEmpId: input.actorEmpId,
      isAdmin,
      projectManagerId: project.project_manager_id ?? null,
      assigneeIds: (task.assignees ?? []).map((a) => a.employee_id),
      leadEmployeeId: task.lead_employee_id ?? null,
      qaAssigneeId: task.qa_assignee_id ?? null,
    });
    if (!canEdit) {
      throw new TaskPermissionDeniedError('You do not have permission to edit custom fields on this issue.');
    }

    const currentItems = await this.repo.getTaskValues(task.task_id, task.project_id);
    const byFieldId = new Map(currentItems.map((i) => [i.field_id, i]));
    const memberIds = new Set(project.member_ids);

    const writes: Array<{ fieldId: number; normalized: NormalizedCustomFieldWrite | null }> = [];
    const historyEntries: Array<{
      fieldName: string;
      oldDisplay: string | null;
      newDisplay: string | null;
    }> = [];

    for (const [rawKey, rawVal] of Object.entries(input.values ?? {})) {
      const fieldId = Number(rawKey);
      const item = byFieldId.get(fieldId);
      if (!item) {
        throw new CustomFieldNotFoundError(fieldId);
      }

      const existingOptionIds = new Set<number>(
        item.field_type === 'single_select' && typeof item.value === 'number'
          ? [item.value]
          : item.field_type === 'multi_select' && Array.isArray(item.value)
            ? item.value
            : [],
      );

      // Requiredness is enforced when someone tries to clear a required field's value.
      // Fields NOT in `input.values` are untouched, so older issues with empty required fields
      // can still have any other field edited.
      const normalized = validateCustomFieldValue(
        {
          field_id: item.field_id,
          name: item.name,
          field_type: item.field_type,
          is_required: item.is_required,
          options: item.options,
        },
        rawVal,
        {
          memberIds,
          enforceRequired: true,
          existingOptionIds,
        },
      );

      const newRawForFormat =
        normalized === null
          ? null
          : item.field_type === 'short_text' || item.field_type === 'paragraph'
            ? normalized.text_value
            : item.field_type === 'number'
              ? normalized.number_value
              : item.field_type === 'date'
                ? normalized.date_value?.toISOString().slice(0, 10) ?? null
                : item.field_type === 'single_select'
                  ? normalized.option_ids[0] ?? null
                  : item.field_type === 'multi_select'
                    ? normalized.option_ids
                    : normalized.employee_id;

      const newDisplay = formatCustomFieldDisplayValue(
        item.field_type,
        newRawForFormat,
        item.options,
        normalized?.employee_id ? `#${normalized.employee_id}` : null,
      );

      if ((item.display_value ?? null) !== (newDisplay ?? null)) {
        historyEntries.push({
          fieldName: item.name,
          oldDisplay: item.display_value ?? null,
          newDisplay: newDisplay ?? null,
        });
      }

      writes.push({ fieldId, normalized });
    }

    if (writes.length === 0) {
      return currentItems;
    }

    return this.repo.setTaskValues({
      taskId: task.task_id,
      projectId: task.project_id,
      writes,
      actorEmpId: input.actorEmpId,
      historyEntries,
    });
  }
}

/**
 * Validates custom field values when a person creates an issue in a project.
 * Enforces all active required fields; system creations (Clone, Convert, Recurring, Move)
 * do NOT call this function and copy whatever values exist.
 */
export function validateCustomFieldsForUserCreate(
  projectFields: ProjectCustomFieldEntity[],
  rawMap: Record<string, CustomFieldRawValue> | undefined,
  memberIds: Set<number>,
): Array<{ fieldId: number; normalized: NormalizedCustomFieldWrite | null }> {
  const inputMap = rawMap ?? {};
  const activeFields = projectFields.filter((f) => !f.is_archived);
  const writes: Array<{ fieldId: number; normalized: NormalizedCustomFieldWrite | null }> = [];

  for (const field of activeFields) {
    const rawVal = inputMap[String(field.field_id)];
    const hasValue = !isEmptyCustomFieldValue(rawVal);
    if (!hasValue && !field.is_required) continue;

    const normalized = validateCustomFieldValue(field, rawVal, {
      memberIds,
      enforceRequired: true,
    });
    writes.push({ fieldId: field.field_id, normalized });
  }

  return writes;
}
