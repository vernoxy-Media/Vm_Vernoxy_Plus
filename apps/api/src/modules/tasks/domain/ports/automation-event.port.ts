export interface TaskAutomationContext {
  ruleId: number;
  ruleName: string;
  ownerEmpId: number;
  chainDepth: number;
}

export type AutomationQueueTriggerType =
  | 'issue_created'
  | 'status_changed'
  | 'field_changed'
  | 'all_subtasks_done';

export interface EnqueueAutomationEventInput {
  projectId: number;
  taskId: number | null;
  triggerType: AutomationQueueTriggerType;
  initiatorEmpId: number | null;
  payload?: Record<string, any>;
  sourceRuleId?: number | null;
  chainDepth?: number;
}

export interface AutomationEventQueuePort {
  enqueueTx(tx: any, input: EnqueueAutomationEventInput): Promise<number>;
}

export interface AutomationDispatchPort {
  dispatch(eventIds: number[]): void;
}
