import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeCustomFieldFiltersFromUrl,
  encodeCustomFieldFiltersToUrl,
  formatCustomFieldValue,
} from './custom-fields';

describe('custom-fields utils', () => {
  it('formats custom field values for display', () => {
    const opts = [
      { option_id: 1, field_id: 10, label: 'Staging', color: null, position: 0, is_archived: false },
      { option_id: 2, field_id: 10, label: 'Prod', color: null, position: 1, is_archived: false },
    ];
    assert.equal(formatCustomFieldValue({ field_type: 'short_text', value: null, options: [] }), 'None');
    assert.equal(formatCustomFieldValue({ field_type: 'number', value: 12.5, options: [] }), '12.5');
    assert.equal(formatCustomFieldValue({ field_type: 'single_select', value: 2, options: opts }), 'Prod');
    assert.equal(formatCustomFieldValue({ field_type: 'multi_select', value: [1, 2], options: opts }), 'Staging, Prod');
    assert.equal(
      formatCustomFieldValue({
        field_type: 'user',
        value: 5,
        options: [],
        user: { emp_id: 5, name: 'Bob', profile_picture: null },
      }),
      'Bob',
    );
  });

  it('encodes and decodes custom field filters to/from URL JSON', () => {
    const encoded = encodeCustomFieldFiltersToUrl([
      { field_id: 1, text: 'api' },
      { field_id: 2, ids: [10, 11] },
      { field_id: 3, from: '2027-01-01', to: '2027-01-31' },
      { field_id: 4, text: '   ' },
    ]);
    assert.ok(encoded);
    const decoded = decodeCustomFieldFiltersFromUrl(encoded);
    assert.equal(decoded.length, 3);
    assert.deepEqual(decoded[0], { field_id: 1, text: 'api' });
    assert.deepEqual(decoded[1], { field_id: 2, ids: [10, 11] });
    assert.deepEqual(decoded[2], { field_id: 3, from: '2027-01-01', to: '2027-01-31' });
    assert.equal(encodeCustomFieldFiltersToUrl([{ field_id: 4, ids: [] }]), null);
  });
});
