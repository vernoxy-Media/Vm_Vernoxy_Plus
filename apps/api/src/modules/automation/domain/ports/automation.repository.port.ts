import {
  AutomationActionStatus,
  AutomationActionType,
  AutomationExecutionEntity,
  AutomationExecutionStatus,
  AutomationRuleDefinition,
  AutomationRuleEntity,
  AutomationTriggerType,
} from '../entities/automation-rule.entity';
import { IssueConditionSnapshot } from '../services/condition-evaluator';

export interface CreateAutomationRuleInput {
  project_id: number;
  name: string;
  description: string | null;
  is_enabled: boolean;
  owner_emp_id: number;
  trigger_type: AutomationTriggerType;
  definition: AutomationRuleDefinition;
  allow_other_rules: boolean;
  notify_owner_on_error: boolean;
  next_run_at: Date | null;
  created_by: number;
}

export interface UpdateAutomationRuleInput {
  name?: string;
  description?: string | null;
  is_enabled?: boolean;
  disabled_reason?: string | null;
  owner_emp_id?: number;
  trigger_type?: AutomationTriggerType;
  definition?: AutomationRuleDefinition;
  allow_other_rules?: boolean;
  notify_owner_on_error?: boolean;
  next_run_at?: Date | null;
  updated_by: number;
}

export interface ClaimedAutomationEvent {
  event_id: number;
  project_id: number;
  task_id: number | null;
  trigger_type: AutomationTriggerType;
  initiator_emp_id: number | null;
  payload: Record<string, any>;
  source_rule_id: number | null;
  chain_depth: number;
  attempts: number;
}

export interface IssueExecutionSnapshot extends IssueConditionSnapshot {
  task_code: string;
  title: string;
  project_id: number;
  due_date: string | null;
  created_by: number | null;
  reporter_name: string | null;
  assignee_names: string[];
  qa_assignee_id: number | null;
  parent_task_id: number | null;
  story_points: number | null;
}

export interface RecordExecutionInput {
  rule_id: number;
  project_id: number;
  event_id: number | null;
  trigger_type: AutomationTriggerType;
  task_id: number | null;
  issue_key: string | null;
  initiator_emp_id: number | null;
  status: AutomationExecutionStatus;
  error_message: string | null;
  started_at: Date;
  duration_ms: number;
  chain_depth: number;
  actions: Array<{
    action_index: number;
    action_type: AutomationActionType;
    status: AutomationActionStatus;
    message: string | null;
    duration_ms: number;
  }>;
}

export interface AuditLogPage {
  items: AutomationExecutionEntity[];
  total: number;
  page: number;
  limit: number;
}

export interface AutomationRepositoryPort {
  listByProject(projectId: number): Promise<AutomationRuleEntity[]>;
  listEnabledManualRules(projectId: number): Promise<AutomationRuleEntity[]>;
  findById(projectId: number, ruleId: number): Promise<AutomationRuleEntity | null>;
  findByIdGlobal(ruleId: number): Promise<AutomationRuleEntity | null>;
  create(input: CreateAutomationRuleInput): Promise<AutomationRuleEntity>;
  update(projectId: number, ruleId: number, input: UpdateAutomationRuleInput): Promise<AutomationRuleEntity>;
  softDelete(projectId: number, ruleId: number, deletedBy: number): Promise<void>;

  claimEventById(eventId: number): Promise<ClaimedAutomationEvent | null>;
  claimPendingEvents(limit: number): Promise<ClaimedAutomationEvent[]>;
  markEventCompleted(eventId: number): Promise<void>;
  markEventRetryOrFailed(eventId: number, attempts: number, error: string): Promise<void>;

  findEnabledRulesForTrigger(
    projectId: number,
    triggerType: AutomationTriggerType,
  ): Promise<AutomationRuleEntity[]>;
  findDueScheduledRules(now: Date, limit: number): Promise<AutomationRuleEntity[]>;
  updateRuleScheduleNextRun(ruleId: number, nextRunAt: Date | null): Promise<void>;
  disableRuleWithReason(ruleId: number, reason: string): Promise<void>;

  countRecentExecutions(ruleId: number, projectId: number, since: Date): Promise<number>;
  hasExecutionForEventAndRule(eventId: number, ruleId: number): Promise<boolean>;
  recordExecution(input: RecordExecutionInput): Promise<AutomationExecutionEntity | null>;

  listAuditLogs(params: {
    projectId: number;
    ruleId?: number;
    status?: AutomationExecutionStatus;
    page: number;
    limit: number;
  }): Promise<AuditLogPage>;

  getIssueSnapshot(taskId: number): Promise<IssueExecutionSnapshot | null>;
  getIssueProjectManagerId(projectId: number): Promise<number | null>;
  getEmployeeName(empId: number): Promise<string | null>;
  isValidRuleOwner(projectId: number, empId: number): Promise<boolean>;
  validateRuleReferences(
    projectId: number,
    definition: AutomationRuleDefinition,
  ): Promise<{ valid: boolean; error?: string; warning?: string }>;
  pruneOldRecords(execBefore: Date, queueBefore: Date): Promise<{ executionsDeleted: number; queueDeleted: number }>;
}
