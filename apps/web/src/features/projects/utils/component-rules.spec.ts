import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveComponentDefaultAssigneeFromList } from './component-rules';

describe('component-rules helpers', () => {
  it('resolves component_lead and project_lead default assignees accurately', () => {
    const comps = [
      { component_id: 1, default_assignee: 'none' as const, lead_emp_id: 10 },
      { component_id: 2, default_assignee: 'component_lead' as const, lead_emp_id: 22 },
      { component_id: 3, default_assignee: 'project_lead' as const, lead_emp_id: null },
    ];
    assert.equal(resolveComponentDefaultAssigneeFromList([1], comps, 5), null);
    assert.equal(resolveComponentDefaultAssigneeFromList([2], comps, 5), 22);
    assert.equal(resolveComponentDefaultAssigneeFromList([3], comps, 5), 5);
    assert.equal(resolveComponentDefaultAssigneeFromList([1, 2], comps, 5), 22);
  });
});
