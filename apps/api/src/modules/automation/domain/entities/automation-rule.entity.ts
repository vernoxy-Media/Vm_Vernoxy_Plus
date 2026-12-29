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

export type AutomationActionStatus = 'SUCCESS' | 'FAILED' | 'SKIPPED';

export interface AutomationTriggerDefinition {
  type: AutomationTriggerType;
  config: Record<string, any>;
}

export interface AutomationConditionDefinition {
  type: AutomationConditionType;
  config: Record<string, any>;
}

export interface AutomationActionDefinition {
  type: AutomationActionType;
  config: Record<string, any>;
}

export interface AutomationRuleDefinition {
  trigger: AutomationTriggerDefinition;
  conditions: AutomationConditionDefinition[];
  actions: AutomationActionDefinition[];
}

export interface AutomationRuleEntity {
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
  next_run_at: Date | null;
  last_run_at: Date | null;
  last_run_status: AutomationExecutionStatus | null;
  has_warning?: boolean;
  warning_message?: string | null;
  created_at: Date;
  updated_at: Date | null;
}

export interface AutomationExecutionActionEntity {
  action_exec_id: number;
  execution_id: number;
  action_index: number;
  action_type: AutomationActionType;
  status: AutomationActionStatus;
  message: string | null;
  duration_ms: number;
}

export interface AutomationExecutionEntity {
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
  started_at: Date;
  duration_ms: number;
  chain_depth: number;
  actions: AutomationExecutionActionEntity[];
}

export interface AutomationContext {
  ruleId: number;
  ruleName: string;
  ownerEmpId: number;
  chainDepth: number;
}
