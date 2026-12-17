import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { applyRangeSelection, toggleGroupSelection } from './bulk-selection';

describe('bulk-selection helpers', () => {
  it('supports single toggle and Shift+click range selection across ordered rows', () => {
    const ordered = [10, 20, 30, 40, 50];

    const r1 = applyRangeSelection(ordered, new Set(), null, 20, false);
    assert.deepEqual(Array.from(r1.next), [20]);
    assert.equal(r1.anchor, 20);

    // Shift-click row 50 -> selects 20, 30, 40, 50
    const r2 = applyRangeSelection(ordered, r1.next, r1.anchor, 50, true);
    assert.deepEqual(Array.from(r2.next), [20, 30, 40, 50]);
    assert.equal(r2.truncatedToLimit, false);

    // Clicking single item removes just that item
    const r3 = applyRangeSelection(ordered, r2.next, r2.anchor, 30, false);
    assert.deepEqual(Array.from(r3.next), [20, 40, 50]);
  });

  it('enforces the 200-item selection cap cleanly on range and select-all actions', () => {
    const bigList = Array.from({ length: 210 }, (_, i) => i + 1);
    const res = toggleGroupSelection(bigList, new Set(), 200);
    assert.equal(res.next.size, 200);
    assert.equal(res.truncatedToLimit, true);

    const toggledOff = toggleGroupSelection(bigList.slice(0, 200), res.next, 200);
    assert.equal(toggledOff.next.size, 0);
  });
});
