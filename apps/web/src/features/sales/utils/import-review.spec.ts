import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ImportExistingMatch } from '../types/sales.types';
import { importLabel, initialFieldChoices, planImport } from './import-review';

const match = (row: number, name_differs: boolean): ImportExistingMatch => ({
  row, company: 'Management House', matched_company_id: 1, matched_company_code: 'COM-0494', matched_company_name: 'Nevatia Steel', matched_by: 'mobile', name_differs,
  diffs: [
    { field: 'name', label: 'Company Name', saved: 'Nevatia Steel', incoming: 'Management House', kind: 'changed' },
    { field: 'city', label: 'City', saved: 'Palghar', incoming: 'Boisar', kind: 'changed' },
    { field: 'pin', label: 'PIN', saved: null, incoming: '401501', kind: 'new' },
  ],
});
const base = { newCount: 29, exactDuplicates: 0, mode: 'keep' as const, decisions: {}, canEdit: true };

test('the saved company name is kept unless the user picks the new one', () => {
  assert.deepEqual(initialFieldChoices([match(25, true)]), { 25: { name: 'keep_saved', city: 'use_new' } });
});

test('a company with another name waits for a decision, also when "use new" is chosen for the others', () => {
  const plan = planImport([match(25, true), match(30, false)], { ...base, mode: 'use_new' });
  assert.deepEqual(plan, { created: 29, updated: 1, unchanged: 0, undecided: 1, actions: { 25: 'skip', 30: 'update_all' } });
});

test('each decision is counted and sent', () => {
  const existing = [match(25, true), match(26, true), match(27, true), match(30, false)];
  const plan = planImport(existing, { ...base, decisions: { 25: 'create_new', 26: 'update_all', 27: 'skip' } });
  assert.deepEqual(plan, { created: 30, updated: 1, unchanged: 2, undecided: 0, actions: { 25: 'create_new', 26: 'update_all', 27: 'skip', 30: 'skip' } });
  assert.equal(importLabel(plan), 'Add 30 New & Update 1');
});

test('without the right to edit nothing is updated', () => {
  const plan = planImport([match(30, false)], { ...base, newCount: 0, mode: 'use_new', canEdit: false });
  assert.equal(plan.updated, 0);
  assert.equal(importLabel(plan), 'Nothing to Import');
});
