import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLinkDirectionOptions,
  filterBlockedTasks,
  formatBlockedTooltip,
  formatBlockerWarning,
} from './task-links';

describe('task-links helpers', () => {
  it('builds outward and inward choices without splitting symmetric types', () => {
    const options = buildLinkDirectionOptions([
      { link_type_id: 1, code: 'blocks', label: 'blocks', label_inward: 'is blocked by', is_symmetric: false },
      { link_type_id: 2, code: 'relates_to', label: 'relates to', label_inward: null, is_symmetric: true },
    ]);
    assert.deepEqual(
      options.map((o) => ({ id: o.link_type_id, dir: o.direction, label: o.label })),
      [
        { id: 1, dir: 'outward', label: 'blocks' },
        { id: 1, dir: 'inward', label: 'is blocked by' },
        { id: 2, dir: 'outward', label: 'relates to' },
      ],
    );
  });

  it('formats blocked tooltips and stage-change warnings', () => {
    assert.equal(formatBlockedTooltip(['VNX-12', 'VNX-15']), 'Blocked by VNX-12, VNX-15');
    assert.equal(formatBlockedTooltip([]), 'Blocked by another open issue');
    assert.equal(formatBlockerWarning([]), null);
    assert.equal(formatBlockerWarning(['VNX-12']), 'This issue is blocked by VNX-12.');
  });

  it('filters blocked tasks cleanly when Blocked chip is active', () => {
    const tasks = [
      { id: 1, is_blocked: true },
      { id: 2, is_blocked: false },
      { id: 3 },
    ];
    assert.deepEqual(
      filterBlockedTasks(tasks, true).map((t) => t.id),
      [1],
    );
    assert.deepEqual(
      filterBlockedTasks(tasks, false).map((t) => t.id),
      [1, 2, 3],
    );
  });
});
