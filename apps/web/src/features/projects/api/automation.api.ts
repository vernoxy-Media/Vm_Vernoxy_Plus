import { customFetch } from '@vernoxy-pulse/api-client';

export type AutomationTriggerType =
  | 'issue_created'
  | 'status_changed'
  | 'field_changed'
  | 'all_subtasks_done'
  | 'scheduled'
  | 'manual';

export type AutomationConditionType =
  | 'issue_type_is'
  | 'issue_type_is_not'
  | 'status_is'
  | 'status_is_not'
  | 'priority_is'
  | 'priority_is_not'
  | 'assignee_is'
  | 'assignee_is_empty'
  | 'assignee_is_not_empty'
  | 'label_contains'
  | 'custom_field_equals'
  | 'custom_field_is_empty'
  | 'initiator_is'
  | 'initiator_is_not';

export type AutomationActionType =
  | 'transition_issue'
  | 'assign_issue'
  | 'add_label'
  | 'remove_label'
  | 'set_field'
  | 'add_comment'
  | 'send_notification'
  | 'create_subtask';

export type AutomationExecutionStatus =
  | 'SUCCESS'
  | 'NO_ACTIONS'
  | 'SOME_ERRORS'
  | 'FAILED'
  | 'LOOP_STOPPED'
  | 'THROTTLED';

export interface AutomationRuleDefinition {
  trigger: { type: AutomationTriggerType; config: Record<string, any> };
  conditions: Array<{ type: AutomationConditionType; config: Record<string, any> }>;
  actions: Array<{ type: AutomationActionType; config: Record<string, any> }>;
}

export interface AutomationRuleItem {
  rule_id: number;
  project_id: number;
  name: string;
  description: string | null;
  is_enabled: boolean;
  disabled_reason: string | null;
  owner_emp_id: number;
  owner_name?: string;
  trigger_type: AutomationTriggerType;
  definition_version: number;
  definition: AutomationRuleDefinition;
  allow_other_rules: boolean;
  notify_owner_on_error: boolean;
  next_run_at: string | null;
  last_run_at: string | null;
  last_run_status: AutomationExecutionStatus | null;
  has_warning?: boolean;
  warning_message?: string | null;
  created_at: string;
  updated_at: string | null;
}

export interface AutomationExecutionActionItem {
  action_exec_id: number;
  execution_id: number;
  action_index: number;
  action_type: AutomationActionType;
  status: 'SUCCESS' | 'FAILED' | 'SKIPPED';
  message: string | null;
  duration_ms: number;
}

export interface AutomationExecutionItem {
  execution_id: number;
  rule_id: number;
  rule_name?: string;
  project_id: number;
  event_id: number | null;
  trigger_type: AutomationTriggerType;
  task_id: number | null;
  issue_key: string | null;
  initiator_emp_id: number | null;
  initiator_name?: string | null;
  status: AutomationExecutionStatus;
  error_message: string | null;
  started_at: string;
  duration_ms: number;
  chain_depth: number;
  actions: AutomationExecutionActionItem[];
}

export interface AutomationAuditLogPage {
  items: AutomationExecutionItem[];
  total: number;
  page: number;
  limit: number;
}

export function listAutomationRules(projectId: number): Promise<AutomationRuleItem[]> {
  return customFetch<AutomationRuleItem[]>(`/api/v1/projects/${projectId}/automations`, { method: 'GET' });
}

export function createAutomationRule(
  projectId: number,
  body: {
    name: string;
    description?: string | null;
    is_enabled?: boolean;
    owner_emp_id?: number;
    definition: AutomationRuleDefinition;
    allow_other_rules?: boolean;
    notify_owner_on_error?: boolean;
  },
): Promise<AutomationRuleItem> {
  return customFetch<AutomationRuleItem>(`/api/v1/projects/${projectId}/automations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function updateAutomationRule(
  projectId: number,
  ruleId: number,
  body: Partial<{
    name: string;
    description: string | null;
    is_enabled: boolean;
    owner_emp_id: number;
    definition: AutomationRuleDefinition;
    allow_other_rules: boolean;
    notify_owner_on_error: boolean;
  }>,
): Promise<AutomationRuleItem> {
  return customFetch<AutomationRuleItem>(`/api/v1/projects/${projectId}/automations/${ruleId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function toggleAutomationRule(
  projectId: number,
  ruleId: number,
  is_enabled: boolean,
): Promise<AutomationRuleItem> {
  return customFetch<AutomationRuleItem>(`/api/v1/projects/${projectId}/automations/${ruleId}/toggle`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ is_enabled }),
  });
}

export function duplicateAutomationRule(
  projectId: number,
  ruleId: number,
): Promise<AutomationRuleItem> {
  return customFetch<AutomationRuleItem>(`/api/v1/projects/${projectId}/automations/${ruleId}/duplicate`, {
    method: 'POST',
  });
}

export function deleteAutomationRule(projectId: number, ruleId: number): Promise<void> {
  return customFetch<void>(`/api/v1/projects/${projectId}/automations/${ruleId}`, {
    method: 'DELETE',
  });
}

export function runScheduledAutomationNow(
  projectId: number,
  ruleId: number,
): Promise<AutomationExecutionItem[]> {
  return customFetch<AutomationExecutionItem[]>(
    `/api/v1/projects/${projectId}/automations/${ruleId}/run-now`,
    { method: 'POST' },
  );
}

export function listAutomationAuditLogs(
  projectId: number,
  params: { ruleId?: number; status?: string; page?: number; limit?: number },
): Promise<AutomationAuditLogPage> {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.status) qs.set('status', params.status);
  const path = params.ruleId
    ? `/api/v1/projects/${projectId}/automations/${params.ruleId}/logs`
    : `/api/v1/projects/${projectId}/automations/logs`;
  const q = qs.toString();
  return customFetch<AutomationAuditLogPage>(q ? `${path}?${q}` : path, { method: 'GET' });
}

export function listManualAutomationsForTask(taskId: number): Promise<AutomationRuleItem[]> {
  return customFetch<AutomationRuleItem[]>(`/api/v1/tasks/${taskId}/automations/manual`, {
    method: 'GET',
  });
}

export function runManualAutomationOnTask(
  taskId: number,
  ruleId: number,
): Promise<AutomationExecutionItem> {
  return customFetch<AutomationExecutionItem>(`/api/v1/tasks/${taskId}/automations/${ruleId}/run`, {
    method: 'POST',
  });
}
