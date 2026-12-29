import { AutomationConditionDefinition } from '../entities/automation-rule.entity';

export interface IssueConditionSnapshot {
  task_id: number;
  stage: string;
  priority: string;
  issue_type_id: number | null;
  issue_type_name?: string | null;
  assignee_ids: number[];
  label_ids: number[];
  custom_fields: Record<
    number,
    {
      field_type: string;
      value_text: string | null;
      value_number: number | null;
      value_date: string | null;
      value_option_id: number | null;
      value_user_id: number | null;
      multi_option_ids: number[];
    }
  >;
}

export function evaluateConditions(
  conditions: AutomationConditionDefinition[],
  issue: IssueConditionSnapshot | null,
  initiatorEmpId: number | null,
): boolean {
  if (!conditions || conditions.length === 0) return true;
  for (const cond of conditions) {
    if (!evaluateSingleCondition(cond, issue, initiatorEmpId)) {
      return false;
    }
  }
  return true;
}

function evaluateSingleCondition(
  cond: AutomationConditionDefinition,
  issue: IssueConditionSnapshot | null,
  initiatorEmpId: number | null,
): boolean {
  const cfg = cond.config ?? {};

  if (cond.type === 'initiator_is') {
    return initiatorEmpId !== null && initiatorEmpId === Number(cfg.empId);
  }
  if (cond.type === 'initiator_is_not') {
    return initiatorEmpId === null || initiatorEmpId !== Number(cfg.empId);
  }

  if (!issue) return false;

  switch (cond.type) {
    case 'issue_type_is':
      return matchesIssueType(issue, cfg.value);
    case 'issue_type_is_not':
      return !matchesIssueType(issue, cfg.value);
    case 'status_is':
      return issue.stage === String(cfg.value);
    case 'status_is_not':
      return issue.stage !== String(cfg.value);
    case 'priority_is':
      return issue.priority === String(cfg.value);
    case 'priority_is_not':
      return issue.priority !== String(cfg.value);
    case 'assignee_is':
      return issue.assignee_ids.includes(Number(cfg.empId));
    case 'assignee_is_empty':
      return issue.assignee_ids.length === 0;
    case 'assignee_is_not_empty':
      return issue.assignee_ids.length > 0;
    case 'label_contains':
      return issue.label_ids.includes(Number(cfg.labelId));
    case 'custom_field_is_empty': {
      const cf = issue.custom_fields[Number(cfg.fieldId)];
      if (!cf) return true;
      return (
        (cf.value_text === null || cf.value_text === '') &&
        cf.value_number === null &&
        cf.value_date === null &&
        cf.value_option_id === null &&
        cf.value_user_id === null &&
        cf.multi_option_ids.length === 0
      );
    }
    case 'custom_field_equals': {
      const cf = issue.custom_fields[Number(cfg.fieldId)];
      if (!cf) return false;
      const target = cfg.value;
      if (cf.field_type === 'single_select') return cf.value_option_id === Number(target);
      if (cf.field_type === 'multi_select') return cf.multi_option_ids.includes(Number(target));
      if (cf.field_type === 'user') return cf.value_user_id === Number(target);
      if (cf.field_type === 'number') return cf.value_number === Number(target);
      if (cf.field_type === 'date') return cf.value_date === String(target);
      return (cf.value_text ?? '') === String(target ?? '');
    }
    default:
      return false;
  }
}

function matchesIssueType(issue: IssueConditionSnapshot, target: unknown): boolean {
  if (target === null || target === undefined) return false;
  const num = Number(target);
  if (Number.isInteger(num) && num > 0 && issue.issue_type_id === num) return true;
  if (issue.issue_type_name && issue.issue_type_name.toLowerCase() === String(target).toLowerCase()) {
    return true;
  }
  return false;
}
