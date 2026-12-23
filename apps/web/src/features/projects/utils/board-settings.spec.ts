import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  countByStage,
  groupTasksIntoSwimlanes,
  isWipExceeded,
  matchesQuickFilter,
  parseDroppableColumnId,
} from './board-settings';
import type { ProjectTaskItem } from '../types';

const makeTask = (overrides: Partial<ProjectTaskItem>): ProjectTaskItem =>
  ({
    task_id: 1,
    task_code: 'PRJ-1',
    title: 'Sample task',
    stage: 'assigned',
    priority: 'medium',
    assignees: [],
    ...overrides,
  }) as ProjectTaskItem;

describe('board-settings helpers', () => {
  it('evaluates WIP limit threshold cleanly', () => {
    assert.equal(isWipExceeded(2, 2), false);
    assert.equal(isWipExceeded(3, 2), true);
    assert.equal(isWipExceeded(5, null), false);
    assert.equal(isWipExceeded(5, undefined), false);
  });

  it('parses both flat and swimlane droppable column IDs', () => {
    const stages = ['assigned', 'in_progress', 'in_qa', 'hold', 'requested', 'completed'];
    assert.equal(parseDroppableColumnId('col:in_progress', stages), 'in_progress');
    assert.equal(parseDroppableColumnId('col:epic_12:in_qa', stages), 'in_qa');
    assert.equal(parseDroppableColumnId('col:no_epic:completed', stages), 'completed');
    assert.equal(parseDroppableColumnId('invalid:in_progress', stages), null);
    assert.equal(parseDroppableColumnId('col:unknown_stage', stages), null);
  });

  it('groups tasks into swimlanes with No epic / Unassigned at the bottom', () => {
    const tasks = [
      makeTask({ task_id: 1, epic_id: null, epic_name: null }),
      makeTask({ task_id: 2, epic_id: 10, epic_key: 'EP-1', epic_name: 'Auth', assignees: [{ emp_id: 7, name: 'Zara' }] as any }),
      makeTask({ task_id: 3, epic_id: 11, epic_key: 'EP-2', epic_name: 'Billing', assignees: [] }),
    ];

    const byEpic = groupTasksIntoSwimlanes(tasks, 'epic');
    assert.equal(byEpic.length, 3);
    assert.equal(byEpic[0]!.key, 'epic_10');
    assert.equal(byEpic[1]!.key, 'epic_11');
    assert.equal(byEpic[2]!.key, 'no_epic');

    const byAssignee = groupTasksIntoSwimlanes(tasks, 'assignee');
    assert.equal(byAssignee.length, 2);
    assert.equal(byAssignee[0]!.label, 'Zara');
    assert.equal(byAssignee[1]!.key, 'unassigned');
  });

  it('matches tasks against custom quick filter criteria', () => {
    const t = makeTask({
      task_id: 5,
      task_code: 'PRJ-55',
      title: 'Fix OAuth redirect',
      priority: 'high',
      issue_type_code: 'bug',
      assignees: [{ emp_id: 9, name: 'Ali' }] as any,
    });
    assert.equal(matchesQuickFilter(t, { priority: 'high', issue_type: 'bug' }), true);
    assert.equal(matchesQuickFilter(t, { priority: 'low' }), false);
    assert.equal(matchesQuickFilter(t, { assignee_id: 9, q: 'oauth' }), true);
    assert.equal(matchesQuickFilter(t, { assignee_id: 10 }), false);
  });

  it('counts WIP per column across every swimlane, not per lane', () => {
    const tasks = [
      makeTask({ task_id: 1, stage: 'assigned', assignees: [{ emp_id: 1, name: 'A' }] as ProjectTaskItem['assignees'] }),
      makeTask({ task_id: 2, stage: 'assigned', assignees: [{ emp_id: 2, name: 'B' }] as ProjectTaskItem['assignees'] }),
      makeTask({ task_id: 3, stage: 'in_progress' }),
      makeTask({ task_id: 4, stage: undefined }),
    ];
    const totals = countByStage(tasks, ['assigned', 'in_progress', 'completed']);
    assert.deepEqual(totals, { assigned: 3, in_progress: 1, completed: 0 });
    // Two lanes hold one To Do card each, but the column total (3) is what a WIP limit of 2 is checked against.
    const lanes = groupTasksIntoSwimlanes(tasks, 'assignee');
    assert.ok(lanes.every((l) => l.tasks.filter((t) => (t.stage ?? 'assigned') === 'assigned').length <= 2));
    assert.equal(isWipExceeded(totals.assigned, 2), true);
  });

  it('gives assignee lanes the person and priority lanes the priority code', () => {
    const lanes = groupTasksIntoSwimlanes(
      [makeTask({ task_id: 1, assignees: [{ emp_id: 7, name: 'Asha' }] as ProjectTaskItem['assignees'] }), makeTask({ task_id: 2 })],
      'assignee',
    );
    assert.equal(lanes[0]?.person?.emp_id, 7);
    assert.equal(lanes[lanes.length - 1]?.key, 'unassigned');
    const prio = groupTasksIntoSwimlanes([makeTask({ task_id: 3, priority: 'high' })], 'priority');
    assert.equal(prio[0]?.priority, 'high');
  });
});
