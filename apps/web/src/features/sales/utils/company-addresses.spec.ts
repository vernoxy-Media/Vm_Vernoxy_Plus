import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addressLine, addressRowError, newAddressRow, planAddressChanges, rowFromAddress, type CompanyAddress } from './company-addresses';

const saved = (id: number, over: Partial<CompanyAddress> = {}): CompanyAddress => ({
  address_id: id,
  company_id: 1,
  label: 'Branch Office',
  full_address: 'Plot 12',
  city: 'Surat',
  state: 'Gujarat',
  country: 'India',
  pin: '395003',
  google_maps_url: null,
  ...over,
});

test('a row needs a type and a street address or city', () => {
  assert.match(addressRowError(newAddressRow()) ?? '', /Choose what this address is/);
  assert.match(addressRowError({ ...newAddressRow(), label: 'Warehouse' }) ?? '', /street address or at least the city/);
  assert.equal(addressRowError({ ...newAddressRow(), label: 'Warehouse', city: 'Rajkot' }), null);
});

test('an Indian PIN must be 6 digits; "382 445" is fine', () => {
  const r = { ...newAddressRow(), label: 'Plant / Factory', city: 'Sanand' };
  assert.match(addressRowError({ ...r, pin: '12345' }) ?? '', /PIN/);
  assert.equal(addressRowError({ ...r, pin: '382 445' }), null);
  assert.equal(addressRowError({ ...r, country: 'UAE', pin: 'AB-12' }), null);
});

test('plans creates, updates and removals', () => {
  const unchanged = rowFromAddress(saved(1));
  const changed = { ...rowFromAddress(saved(2)), city: 'Navsari' };
  const fresh = { ...newAddressRow(), label: 'Warehouse', city: 'Vapi' };
  const plan = planAddressChanges([unchanged, changed, fresh], [saved(1), saved(2), saved(3)]);
  assert.deepEqual(plan.create.map((r) => r.city), ['Vapi']);
  assert.deepEqual(plan.update.map((r) => r.address_id), [2]);
  assert.deepEqual(plan.remove, [3]);
});

test('whitespace alone is not a change', () => {
  const r = { ...rowFromAddress(saved(1)), city: ' Surat ' };
  assert.deepEqual(planAddressChanges([r], [saved(1)]).update, []);
});

test('formats one line', () => {
  assert.equal(addressLine({ full_address: 'Plot 12', city: 'Surat', state: 'Gujarat', pin: '395003' }), 'Plot 12, Surat, Gujarat 395003');
  assert.equal(addressLine({ full_address: '', city: 'Vapi', state: '', pin: '' }), 'Vapi');
});
