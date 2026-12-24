import { validateCustomFieldsForUserCreate } from './custom-fields.use-cases';
import type { ProjectCustomFieldEntity } from '../../domain/entities/custom-field.entity';
import { CustomFieldValidationError } from '../../domain/errors/task.errors';

const makeField = (
  overrides: Partial<ProjectCustomFieldEntity>,
): ProjectCustomFieldEntity => ({
  field_id: 1,
  project_id: 10,
  name: 'Environment',
  field_type: 'short_text',
  description: null,
  is_required: true,
  position: 0,
  is_archived: false,
  used_count: 0,
  created_at: new Date(),
  updated_at: null,
  options: [],
  ...overrides,
});

describe('custom-fields.use-cases (user create requiredness)', () => {
  const members = new Set([101, 102]);

  it('enforces requiredness on user create and skips empty optional fields', () => {
    const reqField = makeField({ field_id: 1, name: 'Environment', is_required: true });
    const optField = makeField({ field_id: 2, name: 'Notes', is_required: false });

    expect(() =>
      validateCustomFieldsForUserCreate([reqField, optField], {}, members),
    ).toThrow(CustomFieldValidationError);

    const writes = validateCustomFieldsForUserCreate(
      [reqField, optField],
      { '1': 'Prod' },
      members,
    );
    expect(writes).toHaveLength(1);
    expect(writes[0]?.normalized?.text_value).toBe('Prod');
  });
});
