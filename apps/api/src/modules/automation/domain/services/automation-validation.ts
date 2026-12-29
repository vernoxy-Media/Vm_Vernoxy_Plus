import {
  AutomationActionType,
  AutomationConditionType,
  AutomationRuleDefinition,
  AutomationTriggerType,
} from '../entities/automation-rule.entity';

export const MAX_AUTOMATION_CHAIN_DEPTH = 3;
export const AUTOMATION_THROTTLE_PER_HOUR = 100;
export const SCHEDULED_MAX_ISSUES_PER_RUN = 500;

const VALID_TRIGGERS: ReadonlySet<AutomationTriggerType> = new Set([
  'issue_created',
  'status_changed',
  'field_changed',
  'all_subtasks_done',
  'scheduled',
  'manual',
]);

const VALID_CONDITIONS: ReadonlySet<AutomationConditionType> = new Set([
  'issue_type_is',
  'issue_type_is_not',
  'status_is',
  'status_is_not',
  'priority_is',
  'priority_is_not',
  'assignee_is',
  'assignee_is_empty',
  'assignee_is_not_empty',
  'label_contains',
  'custom_field_equals',
  'custom_field_is_empty',
  'initiator_is',
  'initiator_is_not',
]);

const VALID_ACTIONS: ReadonlySet<AutomationActionType> = new Set([
  'transition_issue',
  'assign_issue',
  'add_label',
  'remove_label',
  'set_field',
  'add_comment',
  'send_notification',
  'create_subtask',
]);

const VALID_STAGES = new Set(['assigned', 'in_progress', 'hold', 'in_qa', 'requested', 'completed']);
const VALID_FIELD_KEYS = new Set([
  'assignee',
  'priority',
  'labels',
  'sprint',
  'due_date',
  'story_points',
  'issue_type',
]);

const ISSUE_REQUIRING_ACTIONS: ReadonlySet<AutomationActionType> = new Set([
  'transition_issue',
  'assign_issue',
  'add_label',
  'remove_label',
  'set_field',
  'add_comment',
  'create_subtask',
]);

export function isValidFieldKey(key: string): boolean {
  if (VALID_FIELD_KEYS.has(key)) return true;
  return /^cf:\d+$/.test(key);
}

export function validateRuleDefinition(def: unknown): string | null {
  if (!def || typeof def !== 'object') return 'Rule definition is required.';
  const d = def as AutomationRuleDefinition;

  if (!d.trigger || typeof d.trigger !== 'object' || !VALID_TRIGGERS.has(d.trigger.type)) {
    return 'A valid trigger type is required.';
  }
  const tCfg = (d.trigger.config ?? {}) as Record<string, any>;

  if (d.trigger.type === 'status_changed') {
    if (tCfg.fromStage && !VALID_STAGES.has(String(tCfg.fromStage))) {
      return `Invalid trigger fromStage: ${tCfg.fromStage}`;
    }
    if (tCfg.toStage && !VALID_STAGES.has(String(tCfg.toStage))) {
      return `Invalid trigger toStage: ${tCfg.toStage}`;
    }
  } else if (d.trigger.type === 'field_changed') {
    if (!tCfg.fieldKey || !isValidFieldKey(String(tCfg.fieldKey))) {
      return 'field_changed trigger requires a valid fieldKey.';
    }
  } else if (d.trigger.type === 'scheduled') {
    if (tCfg.frequency !== 'daily' && tCfg.frequency !== 'weekly') {
      return 'Scheduled trigger frequency must be daily or weekly.';
    }
    if (!/^\d{2}:\d{2}$/.test(String(tCfg.timeIst ?? ''))) {
      return 'Scheduled trigger requires timeIst in HH:mm format.';
    }
    const [hh, mm] = String(tCfg.timeIst).split(':').map(Number);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
      return 'Scheduled trigger timeIst is out of range.';
    }
    if (tCfg.frequency === 'weekly') {
      if (!Array.isArray(tCfg.daysOfWeek) || tCfg.daysOfWeek.length === 0) {
        return 'Weekly scheduled trigger requires at least one day of week.';
      }
      for (const day of tCfg.daysOfWeek) {
        if (!Number.isInteger(day) || day < 0 || day > 6) {
          return 'daysOfWeek entries must be integers 0..6.';
        }
      }
    }
  }

  if (!Array.isArray(d.conditions)) {
    return 'conditions must be an array.';
  }
  for (let i = 0; i < d.conditions.length; i++) {
    const c = d.conditions[i];
    if (!c || !VALID_CONDITIONS.has(c.type)) {
      return `Condition #${i + 1} has an invalid type.`;
    }
    const cfg = (c.config ?? {}) as Record<string, any>;
    if (
      (c.type === 'custom_field_equals' || c.type === 'custom_field_is_empty') &&
      (!Number.isInteger(Number(cfg.fieldId)) || Number(cfg.fieldId) <= 0)
    ) {
      return `Condition #${i + 1} requires a valid fieldId.`;
    }
    if (c.type === 'label_contains' && (!Number.isInteger(Number(cfg.labelId)) || Number(cfg.labelId) <= 0)) {
      return `Condition #${i + 1} requires a valid labelId.`;
    }
  }

  if (!Array.isArray(d.actions) || d.actions.length === 0) {
    return 'At least one action is required.';
  }

  const runWithoutIssues = d.trigger.type === 'scheduled' && Boolean(tCfg.runWithoutIssues);

  for (let i = 0; i < d.actions.length; i++) {
    const a = d.actions[i];
    if (!a || !VALID_ACTIONS.has(a.type)) {
      return `Action #${i + 1} has an invalid type.`;
    }
    if (runWithoutIssues && ISSUE_REQUIRING_ACTIONS.has(a.type)) {
      return `Action #${i + 1} (${a.type}) requires an issue and cannot be used with "Run without issues".`;
    }
    const cfg = (a.config ?? {}) as Record<string, any>;

    if (a.type === 'transition_issue') {
      if (!cfg.targetStage || !VALID_STAGES.has(String(cfg.targetStage))) {
        return `Action #${i + 1} requires a valid targetStage.`;
      }
      if (String(cfg.targetStage) === 'in_progress' && cfg.allowStartWork !== true) {
        // Note: MoveTaskStageUseCase also enforces that automation never starts work (assigned -> in_progress).
      }
    } else if (a.type === 'assign_issue') {
      if (!['specific', 'reporter', 'initiator'].includes(String(cfg.mode))) {
        return `Action #${i + 1} assign_issue mode must be specific, reporter, or initiator.`;
      }
      if (cfg.mode === 'specific' && (!Number.isInteger(Number(cfg.empId)) || Number(cfg.empId) <= 0)) {
        return `Action #${i + 1} requires a valid empId for specific assignee.`;
      }
    } else if (a.type === 'add_label' || a.type === 'remove_label') {
      if (!Number.isInteger(Number(cfg.labelId)) || Number(cfg.labelId) <= 0) {
        return `Action #${i + 1} requires a valid labelId.`;
      }
    } else if (a.type === 'set_field') {
      const fk = String(cfg.fieldKey ?? '');
      if (!['priority', 'due_date', 'story_points'].includes(fk) && !/^cf:\d+$/.test(fk)) {
        return `Action #${i + 1} set_field requires priority, due_date, story_points, or cf:<id>.`;
      }
    } else if (a.type === 'add_comment') {
      if (!String(cfg.body ?? '').trim()) {
        return `Action #${i + 1} add_comment requires a non-empty body.`;
      }
    } else if (a.type === 'send_notification') {
      if (!Array.isArray(cfg.channels) || cfg.channels.length === 0) {
        return `Action #${i + 1} send_notification requires at least one channel (in_app or email).`;
      }
      if (!['assignee', 'reporter', 'watchers', 'specific'].includes(String(cfg.recipientMode))) {
        return `Action #${i + 1} send_notification requires a valid recipientMode.`;
      }
      if (cfg.recipientMode === 'specific' && (!Number.isInteger(Number(cfg.empId)) || Number(cfg.empId) <= 0)) {
        return `Action #${i + 1} send_notification requires a valid empId for specific recipient.`;
      }
      if (!String(cfg.message ?? '').trim()) {
        return `Action #${i + 1} send_notification requires a message.`;
      }
    } else if (a.type === 'create_subtask') {
      if (!String(cfg.title ?? '').trim()) {
        return `Action #${i + 1} create_subtask requires a non-empty title.`;
      }
    }
  }

  return null;
}

export function shouldTriggerByLoopRule(params: {
  ruleId: number;
  sourceRuleId: number | null;
  sourceAllowOtherRules: boolean;
  chainDepth: number;
}): { proceed: boolean; loopStopped: boolean } {
  if (params.sourceRuleId === null) {
    return { proceed: true, loopStopped: false };
  }
  if (params.sourceRuleId === params.ruleId) {
    return { proceed: false, loopStopped: false };
  }
  if (!params.sourceAllowOtherRules) {
    return { proceed: false, loopStopped: false };
  }
  if (params.chainDepth >= MAX_AUTOMATION_CHAIN_DEPTH) {
    return { proceed: false, loopStopped: true };
  }
  return { proceed: true, loopStopped: false };
}

export function isThrottled(recentExecutionsInLastHour: number): boolean {
  return recentExecutionsInLastHour >= AUTOMATION_THROTTLE_PER_HOUR;
}
