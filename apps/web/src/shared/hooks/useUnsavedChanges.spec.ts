import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { deepEqual } from './useUnsavedChanges';

describe('useUnsavedChanges / deepEqual', () => {
  it('treats identical template snapshots as unchanged', () => {
    const saved = {
      name: 'Standard Salary Slip',
      category: 'salary_slip',
      purpose: 'Monthly payslip',
      contentHtml: '<p>Hello {{employee_name}}</p>',
      isActive: true,
    };
    const current = { ...saved };

    assert.equal(deepEqual(current, saved), true);
  });

  it('detects single-character edits and reverts to unchanged when undone', () => {
    const saved = {
      name: 'Standard Salary Slip',
      contentHtml: '<p>Hello</p>',
    };

    const edited = { ...saved, name: 'Standard Salary Slips' };
    assert.equal(deepEqual(edited, saved), false);

    const undone = { ...edited, name: 'Standard Salary Slip' };
    assert.equal(deepEqual(undone, saved), true);
  });

  it('detects formatting-only changes (e.g. bold) in rich text HTML', () => {
    const saved = { contentHtml: '<p>Vernoxy Media</p>' };
    const bolded = { contentHtml: '<p><strong>Vernoxy Media</strong></p>' };

    assert.equal(deepEqual(bolded, saved), false);
    assert.equal(deepEqual({ contentHtml: '<p>Vernoxy Media</p>' }, saved), true);
  });

  it('detects quotation service item add, edit, delete, and reorder', () => {
    const itemA = { sr_no: 1, service_name: 'ERP', amount: 1000, sort_order: 1 };
    const itemB = { sr_no: 2, service_name: 'CRM', amount: 500, sort_order: 2 };
    const saved = { items: [itemA, itemB] };

    // Add
    assert.equal(
      deepEqual({ items: [itemA, itemB, { sr_no: 3, service_name: 'Support', amount: 200, sort_order: 3 }] }, saved),
      false,
    );
    // Edit
    assert.equal(
      deepEqual({ items: [{ ...itemA, amount: 1200 }, itemB] }, saved),
      false,
    );
    // Delete
    assert.equal(deepEqual({ items: [itemA] }, saved), false);
    // Reorder
    assert.equal(deepEqual({ items: [itemB, itemA] }, saved), false);
    // Reorder back
    assert.equal(deepEqual({ items: [{ ...itemA }, { ...itemB }] }, saved), true);
  });
});
