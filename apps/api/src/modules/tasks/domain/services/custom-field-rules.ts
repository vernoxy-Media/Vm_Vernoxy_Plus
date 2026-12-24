import {
  CUSTOM_FIELD_TYPES,
  type CustomFieldOptionEntity,
  type CustomFieldRawValue,
  type CustomFieldType,
  type NormalizedCustomFieldWrite,
  type ProjectCustomFieldEntity,
} from '../entities/custom-field.entity';
import { CustomFieldValidationError } from '../errors/task.errors';

export function validateCustomFieldName(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new CustomFieldValidationError('Custom field name must be a string.');
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new CustomFieldValidationError('Custom field name is required.');
  }
  if (trimmed.length > 100) {
    throw new CustomFieldValidationError('Custom field name must be at most 100 characters.');
  }
  return trimmed;
}

export function validateCustomFieldType(raw: unknown): CustomFieldType {
  if (typeof raw !== 'string' || !(CUSTOM_FIELD_TYPES as readonly string[]).includes(raw)) {
    throw new CustomFieldValidationError(
      `Invalid field_type. Must be one of: ${CUSTOM_FIELD_TYPES.join(', ')}.`,
    );
  }
  return raw as CustomFieldType;
}

export function validateCustomFieldDescription(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') {
    throw new CustomFieldValidationError('Description must be a string.');
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 500) {
    throw new CustomFieldValidationError('Description must be at most 500 characters.');
  }
  return trimmed;
}

export function validateOptionLabel(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new CustomFieldValidationError('Option label must be a string.');
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new CustomFieldValidationError('Option label cannot be empty.');
  }
  if (trimmed.length > 120) {
    throw new CustomFieldValidationError('Option label must be at most 120 characters.');
  }
  return trimmed;
}

export function isEmptyCustomFieldValue(raw: CustomFieldRawValue): boolean {
  if (raw === null || raw === undefined) return true;
  if (typeof raw === 'string') return raw.trim().length === 0;
  if (Array.isArray(raw)) return raw.length === 0;
  return false;
}

export function validateCustomFieldValue(
  field: Pick<ProjectCustomFieldEntity, 'field_id' | 'name' | 'field_type' | 'is_required' | 'options'>,
  rawValue: CustomFieldRawValue,
  ctx: {
    memberIds: Set<number>;
    enforceRequired: boolean;
    /** Existing option_ids on the task are allowed even if the option was later archived. */
    existingOptionIds?: Set<number>;
  },
): NormalizedCustomFieldWrite | null {
  if (isEmptyCustomFieldValue(rawValue)) {
    if (ctx.enforceRequired && field.is_required) {
      throw new CustomFieldValidationError(`"${field.name}" is required.`);
    }
    return null;
  }

  const base: NormalizedCustomFieldWrite = {
    field_id: field.field_id,
    value_type: field.field_type,
    text_value: null,
    number_value: null,
    date_value: null,
    option_ids: [],
    employee_id: null,
  };

  switch (field.field_type) {
    case 'short_text': {
      if (typeof rawValue !== 'string') {
        throw new CustomFieldValidationError(`"${field.name}" must be a text string.`);
      }
      const trimmed = rawValue.trim();
      if (trimmed.length > 500) {
        throw new CustomFieldValidationError(`"${field.name}" must be at most 500 characters.`);
      }
      return { ...base, text_value: trimmed };
    }

    case 'paragraph': {
      if (typeof rawValue !== 'string') {
        throw new CustomFieldValidationError(`"${field.name}" must be a text string.`);
      }
      const trimmed = rawValue.trim();
      if (trimmed.length > 10_000) {
        throw new CustomFieldValidationError(`"${field.name}" must be at most 10,000 characters.`);
      }
      return { ...base, text_value: trimmed };
    }

    case 'number': {
      const n = typeof rawValue === 'number' ? rawValue : typeof rawValue === 'string' ? Number(rawValue.trim()) : NaN;
      if (!Number.isFinite(n)) {
        throw new CustomFieldValidationError(`"${field.name}" must be a valid number.`);
      }
      return { ...base, number_value: n };
    }

    case 'date': {
      if (typeof rawValue !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(rawValue.trim())) {
        throw new CustomFieldValidationError(`"${field.name}" must be a YYYY-MM-DD date.`);
      }
      const iso = rawValue.trim();
      const [y, m, d] = iso.split('-').map(Number);
      const parsed = new Date(Date.UTC(y!, m! - 1, d!));
      if (
        Number.isNaN(parsed.getTime()) ||
        parsed.getUTCFullYear() !== y ||
        parsed.getUTCMonth() + 1 !== m ||
        parsed.getUTCDate() !== d
      ) {
        throw new CustomFieldValidationError(`"${field.name}" is not a valid calendar date.`);
      }
      return { ...base, date_value: parsed };
    }

    case 'single_select': {
      const optId = typeof rawValue === 'number' ? rawValue : typeof rawValue === 'string' ? Number(rawValue) : NaN;
      if (!Number.isInteger(optId) || optId <= 0) {
        throw new CustomFieldValidationError(`"${field.name}" requires a valid option ID.`);
      }
      const opt = field.options.find((o) => o.option_id === optId);
      if (!opt) {
        throw new CustomFieldValidationError(`Invalid option for "${field.name}".`);
      }
      if (opt.is_archived && !ctx.existingOptionIds?.has(optId)) {
        throw new CustomFieldValidationError(`Option "${opt.label}" for "${field.name}" is archived.`);
      }
      return { ...base, option_ids: [optId] };
    }

    case 'multi_select': {
      if (!Array.isArray(rawValue)) {
        throw new CustomFieldValidationError(`"${field.name}" must be an array of option IDs.`);
      }
      const uniqueIds = Array.from(
        new Set(rawValue.map((v) => (typeof v === 'number' ? v : Number(v)))),
      );
      for (const optId of uniqueIds) {
        if (!Number.isInteger(optId) || optId <= 0) {
          throw new CustomFieldValidationError(`"${field.name}" contains an invalid option ID.`);
        }
        const opt = field.options.find((o) => o.option_id === optId);
        if (!opt) {
          throw new CustomFieldValidationError(`Invalid option #${optId} for "${field.name}".`);
        }
        if (opt.is_archived && !ctx.existingOptionIds?.has(optId)) {
          throw new CustomFieldValidationError(`Option "${opt.label}" for "${field.name}" is archived.`);
        }
      }
      return { ...base, option_ids: uniqueIds };
    }

    case 'user': {
      const empId = typeof rawValue === 'number' ? rawValue : typeof rawValue === 'string' ? Number(rawValue) : NaN;
      if (!Number.isInteger(empId) || empId <= 0) {
        throw new CustomFieldValidationError(`"${field.name}" requires a valid user ID.`);
      }
      if (!ctx.memberIds.has(empId)) {
        throw new CustomFieldValidationError(`Selected user for "${field.name}" must be a member of this project.`);
      }
      return { ...base, employee_id: empId };
    }
  }
}

export function formatCustomFieldDisplayValue(
  fieldType: CustomFieldType,
  value: string | number | number[] | null | undefined,
  options: CustomFieldOptionEntity[] = [],
  userName?: string | null,
): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && !value.trim()) return null;
  if (Array.isArray(value) && value.length === 0) return null;

  switch (fieldType) {
    case 'short_text':
    case 'paragraph':
    case 'date':
      return String(value);
    case 'number':
      return String(value);
    case 'single_select': {
      const opt = options.find((o) => o.option_id === Number(value));
      return opt ? opt.label : String(value);
    }
    case 'multi_select': {
      const ids = Array.isArray(value) ? value : [];
      const labels = ids.map((id) => options.find((o) => o.option_id === Number(id))?.label ?? String(id));
      return labels.length ? labels.join(', ') : null;
    }
    case 'user':
      return userName || `User #${value}`;
  }
}
