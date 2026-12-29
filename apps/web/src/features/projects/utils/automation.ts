import type {
  AutomationActionType,
  AutomationConditionType,
  AutomationExecutionStatus,
  AutomationRuleDefinition,
  AutomationTriggerType,
} from '../api/automation.api';

export const JIRA_SELECT_BTN =
  'h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D] hover:bg-[#EBECF0]';

export const STAGE_OPTIONS = [
  { value: 'assigned', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'hold', label: 'Hold' },
  { value: 'in_qa', label: 'In QA' },
  { value: 'requested', label: 'Submitted / Requested' },
  { value: 'completed', label: 'Approved / Done' },
];

export const PRIORITY_OPTIONS = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

export const TRIGGER_OPTIONS: Array<{ value: AutomationTriggerType; label: string }> = [
  { value: 'issue_created', label: 'Issue created' },
  { value: 'status_changed', label: 'Status changed' },
  { value: 'field_changed', label: 'Field value changed' },
  { value: 'all_subtasks_done', label: 'All sub-tasks done' },
  { value: 'scheduled', label: 'Scheduled (IST)' },
  { value: 'manual', label: 'Manual trigger' },
];

export const CONDITION_OPTIONS: Array<{ value: AutomationConditionType; label: string }> = [
  { value: 'status_is', label: 'Status is' },
  { value: 'status_is_not', label: 'Status is not' },
  { value: 'priority_is', label: 'Priority is' },
  { value: 'priority_is_not', label: 'Priority is not' },
  { value: 'issue_type_is', label: 'Issue type is' },
  { value: 'issue_type_is_not', label: 'Issue type is not' },
  { value: 'assignee_is', label: 'Assignee is' },
  { value: 'assignee_is_empty', label: 'Assignee is empty' },
  { value: 'assignee_is_not_empty', label: 'Assignee is not empty' },
  { value: 'label_contains', label: 'Label contains' },
  { value: 'custom_field_equals', label: 'Custom field equals' },
  { value: 'custom_field_is_empty', label: 'Custom field is empty' },
  { value: 'initiator_is', label: 'Initiator is' },
  { value: 'initiator_is_not', label: 'Initiator is not' },
];

export const ACTION_OPTIONS: Array<{ value: AutomationActionType; label: string }> = [
  { value: 'transition_issue', label: 'Transition issue' },
  { value: 'assign_issue', label: 'Assign issue' },
  { value: 'add_label', label: 'Add label' },
  { value: 'remove_label', label: 'Remove label' },
  { value: 'set_field', label: 'Set field value' },
  { value: 'add_comment', label: 'Add comment' },
  { value: 'send_notification', label: 'Send notification' },
  { value: 'create_subtask', label: 'Create sub-task' },
];

export const SMART_VALUE_TOKENS = [
  '{{issue.key}}',
  '{{issue.summary}}',
  '{{issue.status}}',
  '{{issue.assignee}}',
  '{{issue.reporter}}',
  '{{issue.priority}}',
  '{{issue.dueDate}}',
  '{{initiator}}',
  '{{rule.name}}',
  '{{now}}',
];

export const STATUS_LOZENGE: Record<
  AutomationExecutionStatus,
  { label: string; className: string }
> = {
  SUCCESS: { label: 'SUCCESS', className: 'bg-[#E3FCEF] text-[#006644]' },
  NO_ACTIONS: { label: 'NO ACTIONS', className: 'bg-[#DFE1E6] text-[#42526E]' },
  SOME_ERRORS: { label: 'SOME ERRORS', className: 'bg-[#FFFAE6] text-[#FF8B00]' },
  FAILED: { label: 'FAILED', className: 'bg-[#FFEBE6] text-[#BF2600]' },
  THROTTLED: { label: 'THROTTLED', className: 'bg-[#FFEBE6] text-[#BF2600]' },
  LOOP_STOPPED: { label: 'LOOP STOPPED', className: 'bg-[#EAE6FF] text-[#403294]' },
};

export interface AutomationTemplate {
  id: string;
  title: string;
  description: string;
  definition: AutomationRuleDefinition;
}

export function buildAutomationTemplates(defaultAssigneeEmpId?: number): AutomationTemplate[] {
  return [
    {
      id: 'subtasks-done-submit',
      title: 'When all sub-tasks are done -> move parent to Requested (submit for approval) and add a comment',
      description: 'Submits the parent issue for approval once every child sub-task reaches Done.',
      definition: {
        trigger: { type: 'all_subtasks_done', config: {} },
        conditions: [{ type: 'status_is', config: { value: 'in_progress' } }],
        actions: [
          { type: 'transition_issue', config: { targetStage: 'requested' } },
          {
            type: 'add_comment',
            config: {
              body: 'All sub-tasks are complete. {{issue.key}} has been submitted for approval by {{rule.name}}.',
            },
          },
        ],
      },
    },
    {
      id: 'high-priority-assign-comment',
      title: 'When an issue is created with priority High -> assign to lead/PM and add a comment',
      description: 'Automatically triages newly created High priority issues.',
      definition: {
        trigger: { type: 'issue_created', config: {} },
        conditions: [{ type: 'priority_is', config: { value: 'high' } }],
        actions: [
          {
            type: 'assign_issue',
            config: defaultAssigneeEmpId
              ? { mode: 'specific', empId: defaultAssigneeEmpId }
              : { mode: 'reporter' },
          },
          {
            type: 'add_comment',
            config: {
              body: 'High priority issue {{issue.key}} was triaged automatically at {{now}}.',
            },
          },
        ],
      },
    },
    {
      id: 'monday-overdue-reminder',
      title: 'Every Monday 09:00 IST -> comment on overdue issues and notify the assignee',
      description: 'Weekly digest comment and notification for overdue open issues.',
      definition: {
        trigger: {
          type: 'scheduled',
          config: {
            frequency: 'weekly',
            daysOfWeek: [1],
            timeIst: '09:00',
            issueFilter: { overdueOnly: true },
            runWithoutIssues: false,
          },
        },
        conditions: [],
        actions: [
          {
            type: 'add_comment',
            config: {
              body: 'Reminder: {{issue.key}} ({{issue.summary}}) is past its due date ({{issue.dueDate}}).',
            },
          },
          {
            type: 'send_notification',
            config: {
              channels: ['in_app'],
              recipientMode: 'assignee',
              message: 'Overdue issue reminder: {{issue.key}} — {{issue.summary}}',
            },
          },
        ],
      },
    },
  ];
}

export function formatTriggerLabel(def: AutomationRuleDefinition): string {
  const t = def?.trigger;
  if (!t) return 'Unknown';
  const base = TRIGGER_OPTIONS.find((o) => o.value === t.type)?.label ?? t.type;
  if (t.type === 'status_changed') {
    const from = t.config?.fromStage || 'Any';
    const to = t.config?.toStage || 'Any';
    return `${base} (${from} → ${to})`;
  }
  if (t.type === 'field_changed' && t.config?.fieldKey) {
    return `${base} (${t.config.fieldKey})`;
  }
  if (t.type === 'scheduled' && t.config?.timeIst) {
    return `${base} (${t.config.frequency ?? 'daily'} ${t.config.timeIst})`;
  }
  return base;
}

export function validateRuleClient(name: string, def: AutomationRuleDefinition): string | null {
  if (!name.trim()) return 'Rule name is required.';
  if (!def.actions || def.actions.length === 0) return 'Add at least one action.';
  if (
    def.trigger.type === 'scheduled' &&
    def.trigger.config?.runWithoutIssues &&
    def.actions.some((a) => a.type !== 'send_notification')
  ) {
    return 'Actions that modify an issue cannot be used with "Run without issues".';
  }
  return null;
}

/** Human label for a trigger type stored on an audit-log row ("manual" -> "Manual trigger"). */
export function triggerTypeLabel(type: string): string {
  return TRIGGER_OPTIONS.find((o) => o.value === type)?.label ?? type;
}

/** Jira-style run duration: "850 ms", "9.3 s", "2 min 5 s". */
export function formatRunDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '-';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const min = Math.floor(ms / 60_000);
  const sec = Math.round((ms % 60_000) / 1000);
  return sec ? `${min} min ${sec} s` : `${min} min`;
}

/** Jira-style run time in IST: "24 Dec 2026, 6:02 pm". */
export function formatRunTime(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
