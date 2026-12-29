import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAssigneeOptions } from './assignee-filter';

const asha = { emp_id: 1, name: 'Asha' };
const ravi = { emp_id: 2, name: 'Ravi' };

test('members without issues are listed, and people with the most issues come first', () => {
  const list = buildAssigneeOptions([{ assignees: [ravi] }, { assignees: [ravi, asha] }], [
    { employee_id: 1, name: 'Asha' },
    { employee_id: 2, name: 'Ravi' },
    { employee_id: 3, name: 'Zoya' },
  ]);
  assert.deepEqual(list.map((p) => [p.name, p.count]), [['Ravi', 2], ['Asha', 1], ['Zoya', 0]]);
});

test('somebody who left the project but still has issues can be picked', () => {
  assert.deepEqual(buildAssigneeOptions([{ assignees: [ravi] }, {}], []).map((p) => p.emp_id), [2]);
});

test('a member who is listed twice appears once', () => {
  const twice = { employee_id: 1, name: 'Asha' };
  assert.equal(buildAssigneeOptions([], [twice, twice]).length, 1);
});
