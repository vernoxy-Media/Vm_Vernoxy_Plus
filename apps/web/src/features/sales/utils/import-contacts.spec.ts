import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { columnOf, contactCells } from './import-contacts';

const mapping = { contact_person: 'contact_name', phone: 'mobile', email: 'email', notes: null };
const person = (name: string, mobile: string | null, email: string | null = null) => ({ name, mobile, email, designation: null });

describe('contacts corrected before an import', () => {
  it('are written back at their own number, without the names that stand for nobody', () => {
    assert.deepEqual(contactCells([person('Rahul', '9824000001'), person('Unknown 1', '9824000002'), person('Shah, Priya', null, 'p@x.in')], mapping), {
      contact_person: '1. Rahul\n3. Shah Priya',
      phone: '1. 9824000001\n2. 9824000002',
      email: '3. p@x.in',
    });
  });

  it('a person cleared completely is left out, and one person needs no number', () => {
    assert.deepEqual(contactCells([person('Rahul', '9824000001'), person(' ', '')], mapping), { contact_person: 'Rahul', phone: '9824000001', email: '' });
  });

  it('knows which columns the file has', () => {
    assert.equal(columnOf(mapping, 'mobile'), 'phone');
    assert.equal(columnOf(mapping, 'designation'), undefined);
  });
});
