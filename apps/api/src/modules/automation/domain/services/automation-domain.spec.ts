import { renderSmartValues } from './smart-values';
import {
  isThrottled,
  shouldTriggerByLoopRule,
  validateRuleDefinition,
} from './automation-validation';
import { computeNextRunAtIst } from './automation-schedule';
import { evaluateConditions, IssueConditionSnapshot } from './condition-evaluator';

describe('Automation Domain Services', () => {
  describe('smart-values', () => {
    const ctx = {
      issue: {
        key: 'PRJ-12',
        summary: 'Fix <script> & *markdown* [link]',
        status: 'in_progress',
        assignee: 'Alice',
        reporter: 'Bob',
        priority: 'high',
        dueDate: '2026-12-31',
      },
      initiator: 'Charlie',
      ruleName: 'Auto Escalate',
      now: new Date('2026-12-24T03:30:00.000Z'), // 09:00 IST
    };

    it('replaces known tokens in plain mode and leaves unknown tokens verbatim', () => {
      const out = renderSmartValues(
        '{{issue.key}}: {{issue.status}} by {{initiator}} ({{rule.name}}) at {{now}} | {{unknown.token}}',
        ctx,
        'plain',
      );
      expect(out).toBe('PRJ-12: in_progress by Charlie (Auto Escalate) at 2026-12-24 09:00 IST | {{unknown.token}}');
    });

    it('escapes HTML in html mode', () => {
      const out = renderSmartValues('Title: {{issue.summary}}', ctx, 'html');
      expect(out).toContain('&lt;script&gt;');
      expect(out).toContain('&amp;');
    });

    it('escapes markdown/HTML in comment mode', () => {
      const out = renderSmartValues('Issue: {{issue.summary}}', ctx, 'comment');
      expect(out).toContain('&lt;script&gt;');
      expect(out).toContain('\\*markdown\\*');
      expect(out).toContain('\\[link\\]');
    });
  });

  describe('condition-evaluator', () => {
    const baseIssue: IssueConditionSnapshot = {
      task_id: 1,
      stage: 'in_progress',
      priority: 'high',
      issue_type_id: 2,
      issue_type_name: 'Story',
      assignee_ids: [10],
      label_ids: [5, 7],
      custom_fields: {
        20: {
          field_type: 'single_select',
          value_text: null,
          value_number: null,
          value_date: null,
          value_option_id: 99,
          value_user_id: null,
          multi_option_ids: [],
        },
      },
    };

    it('evaluates multiple AND conditions', () => {
      expect(
        evaluateConditions(
          [
            { type: 'status_is', config: { value: 'in_progress' } },
            { type: 'priority_is_not', config: { value: 'low' } },
            { type: 'assignee_is_not_empty', config: {} },
            { type: 'label_contains', config: { labelId: 7 } },
            { type: 'custom_field_equals', config: { fieldId: 20, value: 99 } },
            { type: 'initiator_is', config: { empId: 42 } },
          ],
          baseIssue,
          42,
        ),
      ).toBe(true);
    });

    it('returns false when any condition fails', () => {
      expect(
        evaluateConditions(
          [
            { type: 'status_is', config: { value: 'in_progress' } },
            { type: 'custom_field_is_empty', config: { fieldId: 20 } },
          ],
          baseIssue,
          42,
        ),
      ).toBe(false);
    });
  });

  describe('loop & throttle rules', () => {
    it('prevents self-triggering', () => {
      expect(
        shouldTriggerByLoopRule({
          ruleId: 5,
          sourceRuleId: 5,
          sourceAllowOtherRules: true,
          chainDepth: 1,
        }),
      ).toEqual({ proceed: false, loopStopped: false });
    });

    it('blocks other rules unless allow_other_rules is true and stops at depth 3', () => {
      expect(
        shouldTriggerByLoopRule({
          ruleId: 6,
          sourceRuleId: 5,
          sourceAllowOtherRules: false,
          chainDepth: 1,
        }),
      ).toEqual({ proceed: false, loopStopped: false });

      expect(
        shouldTriggerByLoopRule({
          ruleId: 6,
          sourceRuleId: 5,
          sourceAllowOtherRules: true,
          chainDepth: 2,
        }),
      ).toEqual({ proceed: true, loopStopped: false });

      expect(
        shouldTriggerByLoopRule({
          ruleId: 6,
          sourceRuleId: 5,
          sourceAllowOtherRules: true,
          chainDepth: 3,
        }),
      ).toEqual({ proceed: false, loopStopped: true });
    });

    it('throttles at 100 executions per hour', () => {
      expect(isThrottled(99)).toBe(false);
      expect(isThrottled(100)).toBe(true);
    });
  });

  describe('computeNextRunAtIst', () => {
    it('computes next daily run in IST', () => {
      // 2026-12-24 03:00 UTC = 08:30 IST -> next 09:00 IST is same day 03:30 UTC
      const next = computeNextRunAtIst(
        { frequency: 'daily', timeIst: '09:00' },
        new Date('2026-12-24T03:00:00.000Z'),
      );
      expect(next.toISOString()).toBe('2026-12-24T03:30:00.000Z');
    });

    it('computes next weekly run in IST', () => {
      // 2026-12-24 is Thursday (day 4). Next Monday (day 1) at 09:00 IST is 2026-12-28 03:30 UTC
      const next = computeNextRunAtIst(
        { frequency: 'weekly', daysOfWeek: [1], timeIst: '09:00' },
        new Date('2026-12-24T04:00:00.000Z'),
      );
      expect(next.toISOString()).toBe('2026-12-28T03:30:00.000Z');
    });
  });

  describe('validateRuleDefinition', () => {
    it('rejects runWithoutIssues with issue-requiring actions', () => {
      const err = validateRuleDefinition({
        trigger: {
          type: 'scheduled',
          config: { frequency: 'daily', timeIst: '09:00', runWithoutIssues: true },
        },
        conditions: [],
        actions: [{ type: 'add_comment', config: { body: 'hi' } }],
      });
      expect(err).toContain('requires an issue');
    });

    it('rejects assign_issue with unassign mode', () => {
      const err = validateRuleDefinition({
        trigger: { type: 'issue_created', config: {} },
        conditions: [],
        actions: [{ type: 'assign_issue', config: { mode: 'unassign' } }],
      });
      expect(err).toContain('specific, reporter, or initiator');
    });
  });
});
