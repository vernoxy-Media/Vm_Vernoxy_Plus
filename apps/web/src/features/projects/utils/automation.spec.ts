import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAutomationTemplates,
  formatRunDuration,
  formatRunTime,
  formatTriggerLabel,
  triggerTypeLabel,
  validateRuleClient,
} from './automation';

test('buildAutomationTemplates returns 3 valid templates', () => {
  const templates = buildAutomationTemplates(42);
  assert.equal(templates.length, 3);
  assert.equal(templates[0].definition.trigger.type, 'all_subtasks_done');
  assert.equal(templates[0].definition.actions[0].config.targetStage, 'requested');
  assert.equal(templates[1].definition.actions[0].config.empId, 42);
  assert.equal(templates[2].definition.trigger.config.timeIst, '09:00');
});

test('formatTriggerLabel formats status_changed and scheduled triggers', () => {
  assert.equal(
    formatTriggerLabel({
      trigger: { type: 'status_changed', config: { fromStage: 'in_progress', toStage: 'requested' } },
      conditions: [],
      actions: [],
    }),
    'Status changed (in_progress → requested)',
  );
  assert.equal(
    formatTriggerLabel({
      trigger: { type: 'scheduled', config: { frequency: 'weekly', timeIst: '09:00' } },
      conditions: [],
      actions: [],
    }),
    'Scheduled (IST) (weekly 09:00)',
  );
});

test('validateRuleClient enforces name, actions, and runWithoutIssues', () => {
  assert.ok(
    validateRuleClient('', {
      trigger: { type: 'issue_created', config: {} },
      conditions: [],
      actions: [{ type: 'add_comment', config: { body: 'hi' } }],
    }),
  );
  assert.ok(
    validateRuleClient('Rule A', {
      trigger: {
        type: 'scheduled',
        config: { frequency: 'daily', timeIst: '09:00', runWithoutIssues: true },
      },
      conditions: [],
      actions: [{ type: 'add_comment', config: { body: 'hi' } }],
    }),
  );
  assert.equal(
    validateRuleClient('Rule B', {
      trigger: {
        type: 'scheduled',
        config: { frequency: 'daily', timeIst: '09:00', runWithoutIssues: true },
      },
      conditions: [],
      actions: [{ type: 'send_notification', config: { channels: ['in_app'], recipientMode: 'specific', empId: 1, message: 'hi' } }],
    }),
    null,
  );
});

test('triggerTypeLabel turns stored trigger types into readable labels', () => {
  assert.equal(triggerTypeLabel('manual'), 'Manual trigger');
  assert.equal(triggerTypeLabel('field_changed'), 'Field value changed');
  assert.equal(triggerTypeLabel('unknown_type'), 'unknown_type');
});

test('formatRunDuration uses ms, seconds and minutes', () => {
  assert.equal(formatRunDuration(850), '850 ms');
  assert.equal(formatRunDuration(9269), '9.3 s');
  assert.equal(formatRunDuration(125_000), '2 min 5 s');
  assert.equal(formatRunDuration(120_000), '2 min');
  assert.equal(formatRunDuration(-1), '-');
});

test('formatRunTime shows the date and time in IST', () => {
  const out = formatRunTime('2026-12-24T12:32:00.000Z');
  assert.match(out, /24 Dec 2026/);
  assert.match(out, /6:02/);
  assert.equal(formatRunTime('not a date'), '-');
});
