import {
  formatCustomFieldDisplayValue,
  validateCustomFieldValue,
} from './custom-field-rules';
import { validateCustomFieldsForUserCreate } from '../../application/use-cases/custom-fields.use-cases';
import type { ProjectCustomFieldEntity } from '../entities/custom-field.entity';
import { CustomFieldValidationError } from '../errors/task.errors';

const makeField = (
  overrides: Partial<ProjectCustomFieldEntity>,
): ProjectCustomFieldEntity => ({
  field_id: 1,
  project_id: 10,
  name: 'Test Field',
  field_type: 'short_text',
  description: null,
  is_required: false,
  position: 0,
  is_archived: false,
  used_count: 0,
  created_at: new Date(),
  updated_at: null,
  options: [],
  ...overrides,
});

describe('custom-field-rules', () => {
  const members = new Set([101, 102]);

  it('validates all 7 field types', () => {
    expect(
      validateCustomFieldValue(makeField({ field_type: 'short_text' }), '  hello  ', {
        memberIds: members,
        enforceRequired: true,
      })?.text_value,
    ).toBe('hello');

    expect(
      validateCustomFieldValue(makeField({ field_type: 'paragraph' }), 'line1\nline2', {
        memberIds: members,
        enforceRequired: true,
      })?.text_value,
    ).toBe('line1\nline2');

    expect(
      validateCustomFieldValue(makeField({ field_type: 'number' }), '42.5', {
        memberIds: members,
        enforceRequired: true,
      })?.number_value,
    ).toBe(42.5);

    const dateRes = validateCustomFieldValue(makeField({ field_type: 'date' }), '2027-02-28', {
      memberIds: members,
      enforceRequired: true,
    });
    expect(dateRes?.date_value?.toISOString().slice(0, 10)).toBe('2027-02-28');

    const singleField = makeField({
      field_type: 'single_select',
      options: [{ option_id: 11, field_id: 1, label: 'Red', color: null, position: 0, is_archived: false }],
    });
    expect(
      validateCustomFieldValue(singleField, 11, { memberIds: members, enforceRequired: true })?.option_ids,
    ).toEqual([11]);

    const multiField = makeField({
      field_type: 'multi_select',
      options: [
        { option_id: 21, field_id: 1, label: 'A', color: null, position: 0, is_archived: false },
        { option_id: 22, field_id: 1, label: 'B', color: null, position: 1, is_archived: false },
      ],
    });
    expect(
      validateCustomFieldValue(multiField, [21, 22, 21], { memberIds: members, enforceRequired: true })?.option_ids,
    ).toEqual([21, 22]);

    expect(
      validateCustomFieldValue(makeField({ field_type: 'user' }), 101, {
        memberIds: members,
        enforceRequired: true,
      })?.employee_id,
    ).toBe(101);
  });

  it('rejects wrong types, invalid dates, and non-member users', () => {
    expect(() =>
      validateCustomFieldValue(makeField({ field_type: 'number' }), 'abc', {
        memberIds: members,
        enforceRequired: true,
      }),
    ).toThrow(CustomFieldValidationError);

    expect(() =>
      validateCustomFieldValue(makeField({ field_type: 'date' }), '2027-02-30', {
        memberIds: members,
        enforceRequired: true,
      }),
    ).toThrow(CustomFieldValidationError);

    expect(() =>
      validateCustomFieldValue(makeField({ field_type: 'user' }), 999, {
        memberIds: members,
        enforceRequired: true,
      }),
    ).toThrow(CustomFieldValidationError);
  });

  it('rejects archived options unless already selected on the issue', () => {
    const field = makeField({
      field_type: 'single_select',
      options: [
        { option_id: 11, field_id: 1, label: 'Old', color: null, position: 0, is_archived: true },
      ],
    });
    expect(() =>
      validateCustomFieldValue(field, 11, { memberIds: members, enforceRequired: true }),
    ).toThrow(CustomFieldValidationError);

    expect(
      validateCustomFieldValue(field, 11, {
        memberIds: members,
        enforceRequired: true,
        existingOptionIds: new Set([11]),
      })?.option_ids,
    ).toEqual([11]);
  });

  it('enforces requiredness on user create and clear, but allows non-retroactive partial updates', () => {
    const reqField = makeField({ field_id: 1, name: 'Environment', is_required: true });
    const optField = makeField({ field_id: 2, name: 'Notes', is_required: false });

    expect(() =>
      validateCustomFieldsForUserCreate([reqField, optField], {}, members),
    ).toThrow(CustomFieldValidationError);

    expect(() =>
      validateCustomFieldValue(reqField, '', { memberIds: members, enforceRequired: true }),
    ).toThrow(CustomFieldValidationError);

    const writes = validateCustomFieldsForUserCreate(
      [reqField, optField],
      { '1': 'Prod' },
      members,
    );
    expect(writes).toHaveLength(1);
    expect(writes[0]?.normalized?.text_value).toBe('Prod');
  });

  it('formats display values cleanly', () => {
    const opts = [
      { option_id: 1, field_id: 1, label: 'Web', color: null, position: 0, is_archived: false },
      { option_id: 2, field_id: 1, label: 'iOS', color: null, position: 1, is_archived: false },
    ];
    expect(formatCustomFieldDisplayValue('multi_select', [1, 2], opts)).toBe('Web, iOS');
    expect(formatCustomFieldDisplayValue('user', 101, [], 'Alice')).toBe('Alice');
  });
});
