import { AccessPolicy } from '../../../auth/public-api';
import { CreateNotificationUseCase } from '../../../notifications/public-api';
import {
  AddSubTaskUseCase,
  AttachTaskLabelUseCase,
  canEditIssueCollaborationFields,
  CreateTaskCommentUseCase,
  DetachTaskLabelUseCase,
  GetTaskDetailUseCase,
  MoveTaskStageUseCase,
  SetTaskCustomFieldsUseCase,
  TaskAutomationContext,
  TaskEmailOutboxService,
  UpdateTaskUseCase,
} from '../../../tasks/public-api';
import {
  AutomationActionDefinition,
  AutomationActionStatus,
  AutomationExecutionEntity,
  AutomationExecutionStatus,
  AutomationRuleEntity,
  AutomationTriggerType,
} from '../../domain/entities/automation-rule.entity';
import {
  AutomationPermissionDeniedError,
  AutomationRuleNotFoundError,
  AutomationValidationError,
} from '../../domain/errors/automation.errors';
import {
  AutomationRepositoryPort,
  IssueExecutionSnapshot,
} from '../../domain/ports/automation.repository.port';
import { computeNextRunAtIst } from '../../domain/services/automation-schedule';
import {
  isThrottled,
  SCHEDULED_MAX_ISSUES_PER_RUN,
  shouldTriggerByLoopRule,
} from '../../domain/services/automation-validation';
import { evaluateConditions } from '../../domain/services/condition-evaluator';
import { renderSmartValues } from '../../domain/services/smart-values';
import { ProjectAccessPort } from './manage-automation-rules.use-cases';

export interface AutomationIssueSearchPort {
  findMatchingTaskIds(projectId: number, criteria: Record<string, any>, limit: number): Promise<number[]>;
  getIssueWatchers(taskId: number): Promise<number[]>;
  getIssueProjectManagerId(projectId: number): Promise<number | null>;
  canUserAccessProject(projectId: number, empId: number): Promise<boolean>;
}

export class ExecuteAutomationUseCase {
  constructor(
    private readonly repo: AutomationRepositoryPort,
    private readonly issueSearch: AutomationIssueSearchPort,
    private readonly accessPolicy: AccessPolicy,
    private readonly projectAccess: ProjectAccessPort,
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly moveTaskStage: MoveTaskStageUseCase,
    private readonly updateTask: UpdateTaskUseCase,
    private readonly attachLabel: AttachTaskLabelUseCase,
    private readonly detachLabel: DetachTaskLabelUseCase,
    private readonly setCustomFields: SetTaskCustomFieldsUseCase,
    private readonly createComment: CreateTaskCommentUseCase,
    private readonly addSubTask: AddSubTaskUseCase,
    private readonly notifications: CreateNotificationUseCase,
    private readonly emailOutbox: TaskEmailOutboxService,
  ) {}

  async processEvents(eventIds: number[]): Promise<void> {
    for (const eventId of eventIds) {
      try {
        const claimed = await this.repo.claimEventById(eventId);
        if (!claimed) continue;
        await this.processClaimedEvent(claimed);
      } catch (err: any) {
        // Inline fire-and-forget; queue retry job handles any uncompleted events
      }
    }
  }

  async processPendingQueueBatch(limit = 20): Promise<number> {
    const claimed = await this.repo.claimPendingEvents(limit);
    for (const evt of claimed) {
      await this.processClaimedEvent(evt);
    }
    return claimed.length;
  }

  private async processClaimedEvent(evt: {
    event_id: number;
    project_id: number;
    task_id: number | null;
    trigger_type: AutomationTriggerType;
    initiator_emp_id: number | null;
    payload: Record<string, any>;
    source_rule_id: number | null;
    chain_depth: number;
    attempts: number;
  }): Promise<void> {
    try {
      const rules = await this.repo.findEnabledRulesForTrigger(evt.project_id, evt.trigger_type);
      const sourceRule = evt.source_rule_id ? await this.repo.findByIdGlobal(evt.source_rule_id) : null;

      for (const rule of rules) {
        if (!this.matchesTriggerConfig(rule, evt.payload)) continue;

        const already = await this.repo.hasExecutionForEventAndRule(evt.event_id, rule.rule_id);
        if (already) continue;

        const loopCheck = shouldTriggerByLoopRule({
          ruleId: rule.rule_id,
          sourceRuleId: evt.source_rule_id,
          sourceAllowOtherRules: Boolean(sourceRule?.allow_other_rules),
          chainDepth: evt.chain_depth,
        });

        if (!loopCheck.proceed) {
          if (loopCheck.loopStopped) {
            const issue = evt.task_id ? await this.repo.getIssueSnapshot(evt.task_id) : null;
            await this.repo.recordExecution({
              rule_id: rule.rule_id,
              project_id: rule.project_id,
              event_id: evt.event_id,
              trigger_type: evt.trigger_type,
              task_id: evt.task_id,
              issue_key: issue?.task_code ?? null,
              initiator_emp_id: evt.initiator_emp_id,
              status: 'LOOP_STOPPED',
              error_message: `Stopped at automation chain depth ${evt.chain_depth}`,
              started_at: new Date(),
              duration_ms: 0,
              chain_depth: evt.chain_depth,
              actions: [],
            });
          }
          continue;
        }

        await this.executeRuleOnIssue({
          rule,
          taskId: evt.task_id,
          triggerType: evt.trigger_type,
          initiatorEmpId: evt.initiator_emp_id,
          eventId: evt.event_id,
          chainDepth: evt.chain_depth,
        });
      }

      await this.repo.markEventCompleted(evt.event_id);
    } catch (err: any) {
      await this.repo.markEventRetryOrFailed(evt.event_id, evt.attempts, err?.message ?? 'Unknown error');
    }
  }

  private matchesTriggerConfig(rule: AutomationRuleEntity, payload: Record<string, any>): boolean {
    const cfg = rule.definition.trigger.config ?? {};
    if (rule.trigger_type === 'status_changed') {
      if (cfg.fromStage && payload.fromStage !== cfg.fromStage) return false;
      if (cfg.toStage && payload.toStage !== cfg.toStage) return false;
    } else if (rule.trigger_type === 'field_changed') {
      if (cfg.fieldKey && payload.fieldKey !== cfg.fieldKey) return false;
    }
    return true;
  }

  async runDueScheduledRules(now = new Date()): Promise<number> {
    const dueRules = await this.repo.findDueScheduledRules(now, 25);
    for (const rule of dueRules) {
      try {
        const nextRun = computeNextRunAtIst(rule.definition.trigger.config as any, now);
        await this.repo.updateRuleScheduleNextRun(rule.rule_id, nextRun);
        await this.executeScheduledRule(rule);
      } catch (err: any) {
        // Individual rule failures are recorded in automation_executions
      }
    }
    return dueRules.length;
  }

  async runScheduledRuleNow(
    projectId: number,
    ruleId: number,
    actorEmpId: number,
  ): Promise<AutomationExecutionEntity[]> {
    await this.projectAccess.assertManagerAccess(projectId, actorEmpId);
    const rule = await this.repo.findById(projectId, ruleId);
    if (!rule) throw new AutomationRuleNotFoundError(ruleId);
    if (rule.trigger_type !== 'scheduled') {
      throw new AutomationValidationError('Only scheduled rules can be triggered with Run now.');
    }
    return this.executeScheduledRule(rule, actorEmpId);
  }

  async runManualRuleOnIssue(
    taskId: number,
    ruleId: number,
    actorEmpId: number,
  ): Promise<AutomationExecutionEntity> {
    const isAdmin = await this.accessPolicy.canManageTasks(actorEmpId);
    const { task } = await this.getTaskDetail.execute(taskId, actorEmpId, isAdmin);
    if (!task.project_id) {
      throw new AutomationValidationError('Manual automation rules only apply to project issues.');
    }

    const projectManagerId = await this.repo.getIssueProjectManagerId(task.project_id);
    const canEdit = canEditIssueCollaborationFields({
      actorEmpId,
      isAdmin,
      projectManagerId,
      assigneeIds: task.assignees.map((a) => a.employee_id),
      leadEmployeeId: task.lead_employee_id,
      qaAssigneeId: task.qa_assignee_id ?? null,
    });
    if (!canEdit) {
      throw new AutomationPermissionDeniedError('You do not have permission to edit this issue.');
    }

    const rule = await this.repo.findById(task.project_id, ruleId);
    if (!rule || !rule.is_enabled || rule.trigger_type !== 'manual') {
      throw new AutomationRuleNotFoundError(ruleId);
    }

    const exec = await this.executeRuleOnIssue({
      rule,
      taskId,
      triggerType: 'manual',
      initiatorEmpId: actorEmpId,
      eventId: null,
      chainDepth: 0,
    });
    if (!exec) {
      throw new AutomationValidationError('Rule execution was skipped.');
    }
    return exec;
  }

  private async executeScheduledRule(
    rule: AutomationRuleEntity,
    initiatorEmpId: number | null = null,
  ): Promise<AutomationExecutionEntity[]> {
    const cfg = rule.definition.trigger.config ?? {};
    const runWithoutIssues = Boolean(cfg.runWithoutIssues);
    if (runWithoutIssues) {
      const res = await this.executeRuleOnIssue({
        rule,
        taskId: null,
        triggerType: 'scheduled',
        initiatorEmpId,
        eventId: null,
        chainDepth: 0,
      });
      return res ? [res] : [];
    }

    const matchingIds = await this.issueSearch.findMatchingTaskIds(
      rule.project_id,
      cfg.issueFilter ?? {},
      SCHEDULED_MAX_ISSUES_PER_RUN + 1,
    );
    const capped = matchingIds.length > SCHEDULED_MAX_ISSUES_PER_RUN;
    const targetIds = capped ? matchingIds.slice(0, SCHEDULED_MAX_ISSUES_PER_RUN) : matchingIds;

    const results: AutomationExecutionEntity[] = [];
    for (let idx = 0; idx < targetIds.length; idx++) {
      const exec = await this.executeRuleOnIssue({
        rule,
        taskId: targetIds[idx],
        triggerType: 'scheduled',
        initiatorEmpId,
        eventId: null,
        chainDepth: 0,
        extraNote:
          capped && idx === targetIds.length - 1
            ? `Scheduled run capped at ${SCHEDULED_MAX_ISSUES_PER_RUN} issues.`
            : undefined,
      });
      if (exec) results.push(exec);
    }
    return results;
  }

  private async executeRuleOnIssue(params: {
    rule: AutomationRuleEntity;
    taskId: number | null;
    triggerType: AutomationTriggerType;
    initiatorEmpId: number | null;
    eventId: number | null;
    chainDepth: number;
    extraNote?: string;
  }): Promise<AutomationExecutionEntity | null> {
    const startedAt = new Date();
    const { rule } = params;
    // Independent look-ups run together: each one is a round trip to the database.
    const oneHourAgo = new Date(Date.now() - 3_600_000);
    const [issue, ownerValid, recentCount] = await Promise.all([
      params.taskId ? this.repo.getIssueSnapshot(params.taskId) : Promise.resolve(null),
      // 1. Validate owner is still active & PM/Admin
      this.repo.isValidRuleOwner(rule.project_id, rule.owner_emp_id),
      this.repo.countRecentExecutions(rule.rule_id, rule.project_id, oneHourAgo),
    ]);
    if (!ownerValid) {
      await this.repo.disableRuleWithReason(rule.rule_id, 'owner_invalid');
      return this.repo.recordExecution({
        rule_id: rule.rule_id,
        project_id: rule.project_id,
        event_id: params.eventId,
        trigger_type: params.triggerType,
        task_id: params.taskId,
        issue_key: issue?.task_code ?? null,
        initiator_emp_id: params.initiatorEmpId,
        status: 'FAILED',
        error_message: 'Rule owner is deactivated or no longer PM/Admin of this project.',
        started_at: startedAt,
        duration_ms: Date.now() - startedAt.getTime(),
        chain_depth: params.chainDepth,
        actions: [],
      });
    }

    // 2. Throttle check (>100 runs in 1h)
    if (isThrottled(recentCount)) {
      await this.repo.disableRuleWithReason(rule.rule_id, 'throttled');
      await this.notifyOwner(
        rule,
        `Automation rule "${rule.name}" was disabled after exceeding 100 runs in 1 hour.`,
      );
      return this.repo.recordExecution({
        rule_id: rule.rule_id,
        project_id: rule.project_id,
        event_id: params.eventId,
        trigger_type: params.triggerType,
        task_id: params.taskId,
        issue_key: issue?.task_code ?? null,
        initiator_emp_id: params.initiatorEmpId,
        status: 'THROTTLED',
        error_message: 'Rule exceeded 100 executions in 1 hour and was disabled.',
        started_at: startedAt,
        duration_ms: Date.now() - startedAt.getTime(),
        chain_depth: params.chainDepth,
        actions: [],
      });
    }

    // 3. Evaluate conditions
    if (!evaluateConditions(rule.definition.conditions, issue, params.initiatorEmpId)) {
      return this.repo.recordExecution({
        rule_id: rule.rule_id,
        project_id: rule.project_id,
        event_id: params.eventId,
        trigger_type: params.triggerType,
        task_id: params.taskId,
        issue_key: issue?.task_code ?? null,
        initiator_emp_id: params.initiatorEmpId,
        status: 'NO_ACTIONS',
        error_message: null,
        started_at: startedAt,
        duration_ms: Date.now() - startedAt.getTime(),
        chain_depth: params.chainDepth,
        actions: [],
      });
    }

    // 4. Execute actions in order
    const [initiatorName, ownerNameRaw, ownerIsAdmin] = await Promise.all([
      params.initiatorEmpId ? this.repo.getEmployeeName(params.initiatorEmpId) : Promise.resolve(null),
      this.repo.getEmployeeName(rule.owner_emp_id),
      this.accessPolicy.canManageTasks(rule.owner_emp_id),
    ]);
    const ownerName = ownerNameRaw ?? 'Automation';
    const autoCtx: TaskAutomationContext = {
      ruleId: rule.rule_id,
      ruleName: rule.name,
      ownerEmpId: rule.owner_emp_id,
      chainDepth: params.chainDepth,
    };

    const actionResults: Array<{
      action_index: number;
      action_type: AutomationActionDefinition['type'];
      status: AutomationActionStatus;
      message: string | null;
      duration_ms: number;
    }> = [];

    let successCount = 0;
    let failCount = 0;
    let firstError: string | null = params.extraNote ?? null;

    for (let i = 0; i < rule.definition.actions.length; i++) {
      const action = rule.definition.actions[i];
      const aStart = Date.now();
      try {
        const msg = await this.executeSingleAction({
          action,
          rule,
          issue,
          initiatorEmpId: params.initiatorEmpId,
          initiatorName,
          ownerName,
          ownerIsAdmin,
          autoCtx,
        });
        successCount++;
        actionResults.push({
          action_index: i,
          action_type: action.type,
          status: 'SUCCESS',
          message: msg,
          duration_ms: Date.now() - aStart,
        });
      } catch (err: any) {
        failCount++;
        const errMsg = err?.message ?? 'Action failed';
        if (!firstError) firstError = errMsg;
        actionResults.push({
          action_index: i,
          action_type: action.type,
          status: 'FAILED',
          message: errMsg,
          duration_ms: Date.now() - aStart,
        });
      }
    }

    let status: AutomationExecutionStatus = 'SUCCESS';
    if (failCount > 0 && successCount === 0) status = 'FAILED';
    else if (failCount > 0 || params.extraNote) status = 'SOME_ERRORS';

    if ((status === 'FAILED' || status === 'SOME_ERRORS') && rule.notify_owner_on_error) {
      await this.notifyOwner(
        rule,
        `Automation rule "${rule.name}" ${status === 'FAILED' ? 'failed' : 'had errors'}: ${firstError ?? ''}`,
      );
    }

    return this.repo.recordExecution({
      rule_id: rule.rule_id,
      project_id: rule.project_id,
      event_id: params.eventId,
      trigger_type: params.triggerType,
      task_id: params.taskId,
      issue_key: issue?.task_code ?? null,
      initiator_emp_id: params.initiatorEmpId,
      status,
      error_message: firstError,
      started_at: startedAt,
      duration_ms: Date.now() - startedAt.getTime(),
      chain_depth: params.chainDepth,
      actions: actionResults,
    });
  }

  private async executeSingleAction(ctx: {
    action: AutomationActionDefinition;
    rule: AutomationRuleEntity;
    issue: IssueExecutionSnapshot | null;
    initiatorEmpId: number | null;
    initiatorName: string | null;
    ownerName: string;
    ownerIsAdmin: boolean;
    autoCtx: TaskAutomationContext;
  }): Promise<string> {
    const { action, rule, issue, autoCtx } = ctx;
    const cfg = action.config ?? {};

    const smartCtx = {
      issue: issue
        ? {
            key: issue.task_code,
            summary: issue.title,
            status: issue.stage,
            assignee: issue.assignee_names.join(', ') || 'Unassigned',
            reporter: issue.reporter_name ?? '',
            priority: issue.priority,
            dueDate: issue.due_date ?? 'None',
          }
        : null,
      initiator: ctx.initiatorName ?? 'System',
      ruleName: rule.name,
      now: new Date(),
    };

    switch (action.type) {
      case 'transition_issue': {
        if (!issue) throw new Error('No issue in context.');
        await this.moveTaskStage.execute({
          taskId: issue.task_id,
          targetStage: cfg.targetStage,
          actorEmpId: rule.owner_emp_id,
          actorName: ctx.ownerName,
          isAdmin: ctx.ownerIsAdmin,
          note: cfg.note ? String(cfg.note) : undefined,
          hold_reason: cfg.hold_reason ? String(cfg.hold_reason) : undefined,
          automationContext: autoCtx,
        });
        return `Transitioned to ${cfg.targetStage}`;
      }

      case 'assign_issue': {
        if (!issue) throw new Error('No issue in context.');
        let targetEmpId: number | null = null;
        if (cfg.mode === 'specific') targetEmpId = Number(cfg.empId);
        else if (cfg.mode === 'reporter') targetEmpId = issue.created_by;
        else if (cfg.mode === 'initiator') targetEmpId = ctx.initiatorEmpId;
        if (!targetEmpId) throw new Error(`Could not resolve assignee for mode "${cfg.mode}".`);

        const hasAccess = await this.issueSearch.canUserAccessProject(issue.project_id, targetEmpId);
        if (!hasAccess) throw new Error(`Employee #${targetEmpId} does not have access to this project.`);

        await this.updateTask.execute({
          taskId: issue.task_id,
          assignee_ids: [targetEmpId],
          actor_emp_id: rule.owner_emp_id,
          automationContext: autoCtx,
        });
        return `Assigned to employee #${targetEmpId}`;
      }

      case 'add_label': {
        if (!issue) throw new Error('No issue in context.');
        await this.attachLabel.execute({
          taskId: issue.task_id,
          labelId: Number(cfg.labelId),
          actorEmpId: rule.owner_emp_id,
          isAdmin: ctx.ownerIsAdmin,
          automationContext: autoCtx,
        });
        return `Added label #${cfg.labelId}`;
      }

      case 'remove_label': {
        if (!issue) throw new Error('No issue in context.');
        await this.detachLabel.execute({
          taskId: issue.task_id,
          labelId: Number(cfg.labelId),
          actorEmpId: rule.owner_emp_id,
          isAdmin: ctx.ownerIsAdmin,
          automationContext: autoCtx,
        });
        return `Removed label #${cfg.labelId}`;
      }

      case 'set_field': {
        if (!issue) throw new Error('No issue in context.');
        const fk = String(cfg.fieldKey ?? '');
        if (fk === 'priority') {
          await this.updateTask.execute({
            taskId: issue.task_id,
            priority: cfg.value,
            actor_emp_id: rule.owner_emp_id,
            automationContext: autoCtx,
          });
          return `Set priority to ${cfg.value}`;
        }
        if (fk === 'story_points') {
          await this.updateTask.execute({
            taskId: issue.task_id,
            story_points: cfg.value === null || cfg.value === '' ? null : Number(cfg.value),
            actor_emp_id: rule.owner_emp_id,
            automationContext: autoCtx,
          });
          return `Set story points to ${cfg.value}`;
        }
        if (fk === 'due_date') {
          let dueStr: string | null = null;
          if (cfg.relativeDays !== undefined && cfg.relativeDays !== null && cfg.relativeDays !== '') {
            const days = Number(cfg.relativeDays);
            const target = new Date(Date.now() + days * 86_400_000 + 330 * 60_000);
            dueStr = target.toISOString().slice(0, 10);
          } else if (cfg.value) {
            dueStr = String(cfg.value);
          }
          await this.updateTask.execute({
            taskId: issue.task_id,
            due_date: dueStr,
            actor_emp_id: rule.owner_emp_id,
            automationContext: autoCtx,
          });
          return `Set due date to ${dueStr ?? 'None'}`;
        }
        if (fk.startsWith('cf:')) {
          const fieldId = Number(fk.slice(3));
          await this.setCustomFields.execute({
            taskId: issue.task_id,
            values: { [String(fieldId)]: cfg.value },
            actorEmpId: rule.owner_emp_id,
          });
          return `Updated custom field #${fieldId}`;
        }
        throw new Error(`Unsupported set_field key: ${fk}`);
      }

      case 'add_comment': {
        if (!issue) throw new Error('No issue in context.');
        const body = renderSmartValues(String(cfg.body ?? ''), smartCtx, 'comment');
        await this.createComment.execute({
          taskId: issue.task_id,
          body,
          actor_emp_id: rule.owner_emp_id,
          is_admin: ctx.ownerIsAdmin,
          automationContext: autoCtx,
        });
        return 'Comment added as Automation';
      }

      case 'send_notification': {
        const recipients = new Set<number>();
        if (cfg.recipientMode === 'assignee' && issue) {
          for (const id of issue.assignee_ids) recipients.add(id);
        } else if (cfg.recipientMode === 'reporter' && issue?.created_by) {
          recipients.add(issue.created_by);
        } else if (cfg.recipientMode === 'watchers' && issue) {
          const watchers = await this.issueSearch.getIssueWatchers(issue.task_id);
          for (const id of watchers) recipients.add(id);
        } else if (cfg.recipientMode === 'specific' && cfg.empId) {
          recipients.add(Number(cfg.empId));
        }
        const ids = Array.from(recipients);
        if (ids.length === 0) return 'No recipients resolved (skipped)';

        const plainMsg = renderSmartValues(String(cfg.message ?? ''), smartCtx, 'plain');
        const channels: string[] = Array.isArray(cfg.channels) ? cfg.channels : ['in_app'];

        if (channels.includes('in_app')) {
          await this.notifications.executeMany(
            ids.map((empId) => ({
              recipient_id: empId,
              kind: 'task',
              title: `Automation: ${rule.name}`,
              body: plainMsg,
              entity_type: issue ? 'task' : 'project',
              entity_id: issue ? issue.task_id : rule.project_id,
              event_key: 'automation_rule',
            })),
          );
        }
        if (channels.includes('email')) {
          await this.emailOutbox.enqueue({
            recipientIds: ids,
            actorId: null,
            eventKey: 'automation_rule',
            taskId: issue?.task_id ?? null,
            taskCode: issue?.task_code ?? null,
            taskTitle: issue?.title ?? null,
            actorName: `Automation (${rule.name})`,
            summaryLine: plainMsg,
          });
        }
        return `Notified ${ids.length} recipient(s)`;
      }

      case 'create_subtask': {
        if (!issue) throw new Error('No issue in context.');
        const title = renderSmartValues(String(cfg.title ?? ''), smartCtx, 'plain').slice(0, 150);
        const assigneeId = cfg.assigneeEmpId ? Number(cfg.assigneeEmpId) : (issue.assignee_ids[0] ?? rule.owner_emp_id);
        await this.addSubTask.execute({
          parentTaskId: issue.task_id,
          title,
          assignee_ids: [assigneeId],
          actor_emp_id: rule.owner_emp_id,
          automationContext: autoCtx,
        });
        return `Created sub-task "${title}"`;
      }

      default:
        throw new Error(`Unsupported action type: ${action.type}`);
    }
  }

  private async notifyOwner(rule: AutomationRuleEntity, message: string): Promise<void> {
    try {
      await this.notifications.execute({
        recipient_id: rule.owner_emp_id,
        kind: 'task',
        title: `Automation notice: ${rule.name}`,
        body: message,
        entity_type: 'project',
        entity_id: rule.project_id,
        event_key: 'automation_rule',
      });
    } catch {
      // Never fail execution due to notification error
    }
  }
}
