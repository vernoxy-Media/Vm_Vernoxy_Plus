import type {
  CustomFieldOption,
  CustomFieldType,
  TaskCustomFieldValueItem,
} from '../api/custom-fields.api';

export interface CustomFieldFilterValue {
  field_id: number;
  text?: string;
  ids?: number[];
  from?: string | number;
  to?: string | number;
}

export const CUSTOM_FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  short_text: 'Short text',
  paragraph: 'Paragraph',
  number: 'Number',
  date: 'Date',
  single_select: 'Single select',
  multi_select: 'Multi select',
  user: 'User',
};

export function formatCustomFieldValue(
  item: Pick<TaskCustomFieldValueItem, 'field_type' | 'value' | 'options' | 'user'>,
): string {
  const { field_type, value, options, user } = item;
  if (value === null || value === undefined || value === '') return 'None';
  if (Array.isArray(value) && value.length === 0) return 'None';

  switch (field_type) {
    case 'short_text':
    case 'paragraph':
    case 'number':
    case 'date':
      return String(value);
    case 'single_select': {
      const opt = options.find((o: CustomFieldOption) => o.option_id === Number(value));
      return opt ? opt.label : String(value);
    }
    case 'multi_select': {
      const ids = Array.isArray(value) ? value : [];
      const labels = ids
        .map((id) => options.find((o: CustomFieldOption) => o.option_id === Number(id))?.label ?? String(id))
        .filter(Boolean);
      return labels.length > 0 ? labels.join(', ') : 'None';
    }
    case 'user':
      return user?.name || `User #${value}`;
  }
}

export function encodeCustomFieldFiltersToUrl(
  filters: CustomFieldFilterValue[],
): string | null {
  const cleaned = filters.filter((f) => {
    if (f.text && f.text.trim()) return true;
    if (f.ids && f.ids.length > 0) return true;
    if (f.from !== undefined && f.from !== '') return true;
    if (f.to !== undefined && f.to !== '') return true;
    return false;
  });
  if (cleaned.length === 0) return null;
  return JSON.stringify(cleaned);
}

export function decodeCustomFieldFiltersFromUrl(
  raw: string | null | undefined,
): CustomFieldFilterValue[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: CustomFieldFilterValue[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const field_id = Number((item as any).field_id);
      if (!Number.isInteger(field_id) || field_id <= 0) continue;
      const entry: CustomFieldFilterValue = { field_id };
      if (typeof (item as any).text === 'string' && (item as any).text.trim()) {
        entry.text = (item as any).text.trim();
      }
      if (Array.isArray((item as any).ids)) {
        const ids = (item as any).ids.map(Number).filter((n: number) => Number.isInteger(n) && n > 0);
        if (ids.length > 0) entry.ids = ids;
      }
      if ((item as any).from !== undefined && (item as any).from !== '') {
        entry.from = (item as any).from;
      }
      if ((item as any).to !== undefined && (item as any).to !== '') {
        entry.to = (item as any).to;
      }
      if (entry.text || entry.ids || entry.from !== undefined || entry.to !== undefined) {
        out.push(entry);
      }
    }
    return out;
  } catch {
    return [];
  }
}
