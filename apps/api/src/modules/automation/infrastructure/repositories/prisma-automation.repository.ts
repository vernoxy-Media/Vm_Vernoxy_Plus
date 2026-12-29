import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { AccessPolicy } from '../../../auth/public-api';
import {
  AutomationExecutionEntity,
  AutomationExecutionStatus,
  AutomationRuleDefinition,
  AutomationRuleEntity,
  AutomationTriggerType,
} from '../../domain/entities/automation-rule.entity';
import { AutomationPermissionDeniedError } from '../../domain/errors/automation.errors';
import {
  AuditLogPage,
  AutomationRepositoryPort,
  ClaimedAutomationEvent,
  CreateAutomationRuleInput,
  IssueExecutionSnapshot,
  RecordExecutionInput,
  UpdateAutomationRuleInput,
} from '../../domain/ports/automation.repository.port';
import { AutomationIssueSearchPort } from '../../application/use-cases/execute-automation.use-case';
import { ProjectAccessPort } from '../../application/use-cases/manage-automation-rules.use-cases';

@Injectable()
export class PrismaAutomationRepository
  implements AutomationRepositoryPort, ProjectAccessPort, AutomationIssueSearchPort
{
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async assertManagerAccess(projectId: number, actorEmpId: number): Promise<void> {
    const isAdmin = await this.accessPolicy.canManageTasks(actorEmpId);
    const project = await this.prisma.projects.findFirst({
      where: { project_id: projectId, deleted_at: null },
      select: {
        project_id: true,
        project_manager_id: true,
        project_members: {
          where: { employee_id: actorEmpId, deleted_at: null },
          select: { employee_id: true },
        },
      },
    });
    if (!project) {
      throw new NotFoundException(`Project #${projectId} not found`);
    }
    const isPm = project.project_manager_id === actorEmpId;
    const isMember = project.project_members.length > 0;
    if (!isAdmin && !isPm && !isMember) {
      throw new NotFoundException(`Project #${projectId} not found`);
    }
    if (!isAdmin && !isPm) {
      throw new AutomationPermissionDeniedError();
    }
  }

  private mapRule(row: any): AutomationRuleEntity {
    return {
      rule_id: row.rule_id,
      project_id: row.project_id,
      name: row.name,
      description: row.description ?? null,
      is_enabled: Boolean(row.is_enabled),
      disabled_reason: row.disabled_reason ?? null,
      owner_emp_id: row.owner_emp_id,
      owner_name: row.owner?.name ?? undefined,
      trigger_type: row.trigger_type as AutomationTriggerType,
      definition_version: row.definition_version ?? 1,
      definition: row.definition as AutomationRuleDefinition,
      allow_other_rules: Boolean(row.allow_other_rules),
      notify_owner_on_error: Boolean(row.notify_owner_on_error),
      next_run_at: row.next_run_at ?? null,
      last_run_at: row.last_run_at ?? null,
      last_run_status: (row.last_run_status as AutomationExecutionStatus) ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at ?? null,
    };
  }

  async listByProject(projectId: number): Promise<AutomationRuleEntity[]> {
    const rows = await this.prisma.automation_rules.findMany({
      where: { project_id: projectId, deleted_at: null },
      include: { owner: { select: { name: true } } },
      orderBy: [{ created_at: 'desc' }, { rule_id: 'desc' }],
    });
    return rows.map((r) => this.mapRule(r));
  }

  async listEnabledManualRules(projectId: number): Promise<AutomationRuleEntity[]> {
    const rows = await this.prisma.automation_rules.findMany({
      where: {
        project_id: projectId,
        trigger_type: 'manual',
        is_enabled: true,
        deleted_at: null,
      },
      include: { owner: { select: { name: true } } },
      orderBy: { name: 'asc' },
    });
    return rows.map((r) => this.mapRule(r));
  }

  async findById(projectId: number, ruleId: number): Promise<AutomationRuleEntity | null> {
    const row = await this.prisma.automation_rules.findFirst({
      where: { project_id: projectId, rule_id: ruleId, deleted_at: null },
      include: { owner: { select: { name: true } } },
    });
    return row ? this.mapRule(row) : null;
  }

  async findByIdGlobal(ruleId: number): Promise<AutomationRuleEntity | null> {
    const row = await this.prisma.automation_rules.findFirst({
      where: { rule_id: ruleId, deleted_at: null },
      include: { owner: { select: { name: true } } },
    });
    return row ? this.mapRule(row) : null;
  }

  async create(input: CreateAutomationRuleInput): Promise<AutomationRuleEntity> {
    const row = await this.prisma.automation_rules.create({
      data: {
        project_id: input.project_id,
        name: input.name,
        description: input.description,
        is_enabled: input.is_enabled,
        owner_emp_id: input.owner_emp_id,
        trigger_type: input.trigger_type,
        definition_version: 1,
        definition: input.definition as any,
        allow_other_rules: input.allow_other_rules,
        notify_owner_on_error: input.notify_owner_on_error,
        next_run_at: input.next_run_at,
        created_by: input.created_by,
      },
      include: { owner: { select: { name: true } } },
    });
    return this.mapRule(row);
  }

  async update(
    projectId: number,
    ruleId: number,
    input: UpdateAutomationRuleInput,
  ): Promise<AutomationRuleEntity> {
    const row = await this.prisma.automation_rules.update({
      where: { rule_id: ruleId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.is_enabled !== undefined ? { is_enabled: input.is_enabled } : {}),
        ...(input.disabled_reason !== undefined ? { disabled_reason: input.disabled_reason } : {}),
        ...(input.owner_emp_id !== undefined ? { owner_emp_id: input.owner_emp_id } : {}),
        ...(input.trigger_type !== undefined ? { trigger_type: input.trigger_type } : {}),
        ...(input.definition !== undefined ? { definition: input.definition as any } : {}),
        ...(input.allow_other_rules !== undefined ? { allow_other_rules: input.allow_other_rules } : {}),
        ...(input.notify_owner_on_error !== undefined
          ? { notify_owner_on_error: input.notify_owner_on_error }
          : {}),
        ...(input.next_run_at !== undefined ? { next_run_at: input.next_run_at } : {}),
        updated_by: input.updated_by,
        updated_at: new Date(),
      },
      include: { owner: { select: { name: true } } },
    });
    return this.mapRule(row);
  }

  async softDelete(projectId: number, ruleId: number, deletedBy: number): Promise<void> {
    await this.prisma.automation_rules.updateMany({
      where: { project_id: projectId, rule_id: ruleId, deleted_at: null },
      data: {
        deleted_at: new Date(),
        deleted_by: deletedBy,
        is_enabled: false,
      },
    });
  }

  async claimEventById(eventId: number): Promise<ClaimedAutomationEvent | null> {
    const rows: any[] = await this.prisma.$queryRaw`
      UPDATE automation_event_queue
      SET status = 'processing', claimed_at = clock_timestamp(), attempts = attempts + 1
      WHERE event_id = ${BigInt(eventId)} AND status = 'pending'
      RETURNING event_id, project_id, task_id, trigger_type, initiator_emp_id, payload, source_rule_id, chain_depth, attempts;
    `;
    return rows[0] ? this.mapClaimedEvent(rows[0]) : null;
  }

  async claimPendingEvents(limit: number): Promise<ClaimedAutomationEvent[]> {
    const rows: any[] = await this.prisma.$queryRaw`
      WITH picked AS (
        SELECT event_id
        FROM automation_event_queue
        WHERE (status = 'pending' AND next_attempt_at <= clock_timestamp())
           OR (status = 'processing' AND claimed_at < clock_timestamp() - interval '5 minutes')
        ORDER BY next_attempt_at ASC, event_id ASC
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE automation_event_queue q
      SET status = 'processing', claimed_at = clock_timestamp(), attempts = q.attempts + 1
      FROM picked
      WHERE q.event_id = picked.event_id
      RETURNING q.event_id, q.project_id, q.task_id, q.trigger_type, q.initiator_emp_id, q.payload, q.source_rule_id, q.chain_depth, q.attempts;
    `;
    return rows.map((r) => this.mapClaimedEvent(r));
  }

  private mapClaimedEvent(r: any): ClaimedAutomationEvent {
    return {
      event_id: Number(r.event_id),
      project_id: Number(r.project_id),
      task_id: r.task_id !== null ? Number(r.task_id) : null,
      trigger_type: r.trigger_type as AutomationTriggerType,
      initiator_emp_id: r.initiator_emp_id !== null ? Number(r.initiator_emp_id) : null,
      payload: (r.payload as Record<string, any>) ?? {},
      source_rule_id: r.source_rule_id !== null ? Number(r.source_rule_id) : null,
      chain_depth: Number(r.chain_depth ?? 0),
      attempts: Number(r.attempts ?? 1),
    };
  }

  async markEventCompleted(eventId: number): Promise<void> {
    await this.prisma.automation_event_queue.update({
      where: { event_id: BigInt(eventId) },
      data: { status: 'completed', last_error: null },
    });
  }

  async markEventRetryOrFailed(eventId: number, attempts: number, error: string): Promise<void> {
    if (attempts >= 3) {
      await this.prisma.automation_event_queue.update({
        where: { event_id: BigInt(eventId) },
        data: { status: 'failed', last_error: error.slice(0, 2000) },
      });
      return;
    }
    const backoffSeconds = Math.pow(2, attempts) * 15;
    await this.prisma.automation_event_queue.update({
      where: { event_id: BigInt(eventId) },
      data: {
        status: 'pending',
        next_attempt_at: new Date(Date.now() + backoffSeconds * 1000),
        last_error: error.slice(0, 2000),
      },
    });
  }

  async findEnabledRulesForTrigger(
    projectId: number,
    triggerType: AutomationTriggerType,
  ): Promise<AutomationRuleEntity[]> {
    const rows = await this.prisma.automation_rules.findMany({
      where: {
        project_id: projectId,
        trigger_type: triggerType,
        is_enabled: true,
        deleted_at: null,
      },
      include: { owner: { select: { name: true } } },
      orderBy: { rule_id: 'asc' },
    });
    return rows.map((r) => this.mapRule(r));
  }

  async findDueScheduledRules(now: Date, limit: number): Promise<AutomationRuleEntity[]> {
    const rows = await this.prisma.automation_rules.findMany({
      where: {
        trigger_type: 'scheduled',
        is_enabled: true,
        deleted_at: null,
        next_run_at: { lte: now },
      },
      include: { owner: { select: { name: true } } },
      orderBy: { next_run_at: 'asc' },
      take: limit,
    });
    return rows.map((r) => this.mapRule(r));
  }

  async updateRuleScheduleNextRun(ruleId: number, nextRunAt: Date | null): Promise<void> {
    await this.prisma.automation_rules.update({
      where: { rule_id: ruleId },
      data: { next_run_at: nextRunAt },
    });
  }

  async disableRuleWithReason(ruleId: number, reason: string): Promise<void> {
    await this.prisma.automation_rules.update({
      where: { rule_id: ruleId },
      data: { is_enabled: false, disabled_reason: reason, updated_at: new Date() },
    });
  }

  async countRecentExecutions(ruleId: number, projectId: number, since: Date): Promise<number> {
    return this.prisma.automation_executions.count({
      where: {
        rule_id: ruleId,
        project_id: projectId,
        started_at: { gte: since },
      },
    });
  }

  async hasExecutionForEventAndRule(eventId: number, ruleId: number): Promise<boolean> {
    const existing = await this.prisma.automation_executions.findFirst({
      where: { event_id: BigInt(eventId), rule_id: ruleId },
      select: { execution_id: true },
    });
    return Boolean(existing);
  }

  async recordExecution(input: RecordExecutionInput): Promise<AutomationExecutionEntity | null> {
    try {
      const exec = await this.prisma.$transaction(async (tx) => {
        const created = await tx.automation_executions.create({
          data: {
            rule_id: input.rule_id,
            project_id: input.project_id,
            event_id: input.event_id !== null ? BigInt(input.event_id) : null,
            trigger_type: input.trigger_type,
            task_id: input.task_id,
            issue_key: input.issue_key,
            initiator_emp_id: input.initiator_emp_id,
            status: input.status,
            error_message: input.error_message,
            started_at: input.started_at,
            duration_ms: input.duration_ms,
            chain_depth: input.chain_depth,
          },
        });

        if (input.actions.length > 0) {
          await tx.automation_execution_actions.createMany({
            data: input.actions.map((a) => ({
              execution_id: created.execution_id,
              action_index: a.action_index,
              action_type: a.action_type,
              status: a.status,
              message: a.message,
              duration_ms: a.duration_ms,
            })),
          });
        }

        await tx.automation_rules.update({
          where: { rule_id: input.rule_id },
          data: {
            last_run_at: input.started_at,
            last_run_status: input.status,
          },
        });

        return tx.automation_executions.findUnique({
          where: { execution_id: created.execution_id },
          include: {
            automation_rules: { select: { name: true } },
            initiator: { select: { name: true } },
            automation_execution_actions: { orderBy: { action_index: 'asc' } },
          },
        });
      });

      return exec ? this.mapExecution(exec) : null;
    } catch (err: any) {
      if (err?.code === 'P2002') return null; // idempotent duplicate
      throw err;
    }
  }

  private mapExecution(row: any): AutomationExecutionEntity {
    return {
      execution_id: Number(row.execution_id),
      rule_id: row.rule_id,
      rule_name: row.automation_rules?.name ?? undefined,
      project_id: row.project_id,
      event_id: row.event_id !== null ? Number(row.event_id) : null,
      trigger_type: row.trigger_type as AutomationTriggerType,
      task_id: row.task_id ?? null,
      issue_key: row.issue_key ?? null,
      initiator_emp_id: row.initiator_emp_id ?? null,
      initiator_name: row.initiator?.name ?? null,
      status: row.status as AutomationExecutionStatus,
      error_message: row.error_message ?? null,
      started_at: row.started_at,
      duration_ms: row.duration_ms,
      chain_depth: row.chain_depth,
      actions: (row.automation_execution_actions ?? []).map((a: any) => ({
        action_exec_id: Number(a.action_exec_id),
        execution_id: Number(a.execution_id),
        action_index: a.action_index,
        action_type: a.action_type,
        status: a.status,
        message: a.message ?? null,
        duration_ms: a.duration_ms,
      })),
    };
  }

  async listAuditLogs(params: {
    projectId: number;
    ruleId?: number;
    status?: AutomationExecutionStatus;
    page: number;
    limit: number;
  }): Promise<AuditLogPage> {
    const where: any = {
      project_id: params.projectId,
      ...(params.ruleId !== undefined ? { rule_id: params.ruleId } : {}),
      ...(params.status ? { status: params.status } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.automation_executions.count({ where }),
      this.prisma.automation_executions.findMany({
        where,
        include: {
          automation_rules: { select: { name: true } },
          initiator: { select: { name: true } },
          automation_execution_actions: { orderBy: { action_index: 'asc' } },
        },
        orderBy: [{ started_at: 'desc' }, { execution_id: 'desc' }],
        skip: (params.page - 1) * params.limit,
        take: params.limit,
      }),
    ]);

    return {
      items: rows.map((r) => this.mapExecution(r)),
      total,
      page: params.page,
      limit: params.limit,
    };
  }

  async getIssueSnapshot(taskId: number): Promise<IssueExecutionSnapshot | null> {
    const t = await this.prisma.tasks.findFirst({
      where: { task_id: taskId, deleted_at: null },
      include: {
        issue_type_lookup: { select: { label: true, code: true } },
        employees_tasks_created_byToemployees: { select: { name: true } },
        task_assignees: {
          where: { deleted_at: null },
          include: { employees_task_assignees_employee_idToemployees: { select: { name: true } } },
        },
        task_label_assignments: {
          where: { deleted_at: null },
          select: { label_id: true },
        },
        task_custom_field_values: {
          where: { deleted_at: null },
        },
      },
    });
    if (!t || !t.project_id) return null;

    const cfMap: IssueExecutionSnapshot['custom_fields'] = {};
    for (const v of t.task_custom_field_values) {
      const entry = cfMap[v.field_id] ?? {
        field_type: v.value_type,
        value_text: null,
        value_number: null,
        value_date: null,
        value_option_id: null,
        value_user_id: null,
        multi_option_ids: [],
      };
      if (v.value_type === 'multi_select' && v.option_id !== null) {
        entry.multi_option_ids.push(v.option_id);
      } else if (v.value_type === 'single_select') {
        entry.value_option_id = v.option_id;
      } else if (v.value_type === 'user') {
        entry.value_user_id = v.employee_id;
      } else if (v.value_type === 'number') {
        entry.value_number = v.number_value !== null ? Number(v.number_value) : null;
      } else if (v.value_type === 'date') {
        entry.value_date = v.date_value ? v.date_value.toISOString().slice(0, 10) : null;
      } else {
        entry.value_text = v.text_value;
      }
      cfMap[v.field_id] = entry;
    }

    return {
      task_id: t.task_id,
      task_code: t.task_code,
      title: t.title,
      project_id: t.project_id,
      stage: t.stage,
      priority: t.priority,
      issue_type_id: t.issue_type_id ?? null,
      issue_type_name: t.issue_type_lookup?.label ?? t.issue_type_lookup?.code ?? null,
      due_date: t.due_date ? t.due_date.toISOString().slice(0, 10) : null,
      created_by: t.created_by ?? null,
      reporter_name: t.employees_tasks_created_byToemployees?.name ?? null,
      assignee_ids: t.task_assignees.map((a) => a.employee_id),
      assignee_names: t.task_assignees
        .map((a) => a.employees_task_assignees_employee_idToemployees?.name)
        .filter((n): n is string => Boolean(n)),
      label_ids: t.task_label_assignments.map((l) => l.label_id),
      custom_fields: cfMap,
      qa_assignee_id: t.qa_assignee_id ?? null,
      parent_task_id: t.parent_task_id ?? null,
      story_points: t.story_points !== null ? Number(t.story_points) : null,
    };
  }

  async getEmployeeName(empId: number): Promise<string | null> {
    const emp = await this.prisma.employees.findUnique({
      where: { emp_id: empId },
      select: { name: true },
    });
    return emp?.name ?? null;
  }

  async isValidRuleOwner(projectId: number, empId: number): Promise<boolean> {
    const emp = await this.prisma.employees.findFirst({
      where: { emp_id: empId, status: 'Active', deleted_at: null },
      select: { emp_id: true },
    });
    if (!emp) return false;
    const isAdmin = await this.accessPolicy.canManageTasks(empId);
    if (isAdmin) return true;
    const proj = await this.prisma.projects.findFirst({
      where: { project_id: projectId, deleted_at: null },
      select: { project_manager_id: true },
    });
    return proj?.project_manager_id === empId;
  }

  async validateRuleReferences(
    projectId: number,
    definition: AutomationRuleDefinition,
  ): Promise<{ valid: boolean; error?: string; warning?: string }> {
    const labelIds = new Set<number>();
    const fieldIds = new Set<number>();
    const empIds = new Set<number>();

    if (definition.trigger.type === 'field_changed' && String(definition.trigger.config?.fieldKey ?? '').startsWith('cf:')) {
      fieldIds.add(Number(String(definition.trigger.config.fieldKey).slice(3)));
    }
    for (const c of definition.conditions) {
      if (c.type === 'label_contains' && c.config?.labelId) labelIds.add(Number(c.config.labelId));
      if ((c.type === 'custom_field_equals' || c.type === 'custom_field_is_empty') && c.config?.fieldId) {
        fieldIds.add(Number(c.config.fieldId));
      }
      if ((c.type === 'assignee_is' || c.type === 'initiator_is' || c.type === 'initiator_is_not') && c.config?.empId) {
        empIds.add(Number(c.config.empId));
      }
    }
    for (const a of definition.actions) {
      if ((a.type === 'add_label' || a.type === 'remove_label') && a.config?.labelId) {
        labelIds.add(Number(a.config.labelId));
      }
      if (a.type === 'set_field' && String(a.config?.fieldKey ?? '').startsWith('cf:')) {
        fieldIds.add(Number(String(a.config.fieldKey).slice(3)));
      }
      if ((a.type === 'assign_issue' || a.type === 'send_notification') && a.config?.empId) {
        empIds.add(Number(a.config.empId));
      }
    }

    if (labelIds.size > 0) {
      const found = await this.prisma.project_labels.count({
        where: { project_id: projectId, label_id: { in: Array.from(labelIds) }, deleted_at: null },
      });
      if (found !== labelIds.size) return { valid: false, error: 'Referenced label does not exist in this project.' };
    }
    if (fieldIds.size > 0) {
      const found = await this.prisma.project_custom_fields.count({
        where: { project_id: projectId, field_id: { in: Array.from(fieldIds) }, deleted_at: null, is_archived: false },
      });
      if (found !== fieldIds.size) return { valid: false, error: 'Referenced custom field does not exist or is archived.' };
    }
    for (const empId of empIds) {
      const ok = await this.canUserAccessProject(projectId, empId);
      if (!ok) return { valid: false, error: `Employee #${empId} does not have access to this project.` };
    }
    return { valid: true };
  }

  async findMatchingTaskIds(
    projectId: number,
    criteria: Record<string, any>,
    limit: number,
  ): Promise<number[]> {
    const where: any = {
      project_id: projectId,
      deleted_at: null,
      parent_task_id: null,
    };
    if (Array.isArray(criteria.statuses) && criteria.statuses.length > 0) {
      where.stage = { in: criteria.statuses };
    }
    if (Array.isArray(criteria.priorities) && criteria.priorities.length > 0) {
      where.priority = { in: criteria.priorities };
    }
    if (Array.isArray(criteria.assigneeIds) && criteria.assigneeIds.length > 0) {
      where.task_assignees = { some: { employee_id: { in: criteria.assigneeIds.map(Number) }, deleted_at: null } };
    }
    if (Array.isArray(criteria.labelIds) && criteria.labelIds.length > 0) {
      where.task_label_assignments = { some: { label_id: { in: criteria.labelIds.map(Number) }, deleted_at: null } };
    }
    if (criteria.overdueOnly) {
      const istToday = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
      where.due_date = { lt: new Date(`${istToday}T00:00:00.000Z`) };
      where.stage = where.stage ?? { not: 'completed' };
    }
    if (typeof criteria.q === 'string' && criteria.q.trim()) {
      const q = criteria.q.trim();
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { task_code: { contains: q, mode: 'insensitive' } },
      ];
    }

    const rows = await this.prisma.tasks.findMany({
      where,
      select: { task_id: true },
      orderBy: { task_id: 'asc' },
      take: limit,
    });
    return rows.map((r) => r.task_id);
  }

  async getIssueWatchers(taskId: number): Promise<number[]> {
    const rows = await this.prisma.task_watchers.findMany({
      where: { task_id: taskId, deleted_at: null },
      select: { employee_id: true },
    });
    return rows.map((r) => r.employee_id);
  }

  async getIssueProjectManagerId(projectId: number): Promise<number | null> {
    const p = await this.prisma.projects.findUnique({
      where: { project_id: projectId },
      select: { project_manager_id: true },
    });
    return p?.project_manager_id ?? null;
  }

  async canUserAccessProject(projectId: number, empId: number): Promise<boolean> {
    const emp = await this.prisma.employees.findFirst({
      where: { emp_id: empId, status: 'Active', deleted_at: null },
      select: { emp_id: true },
    });
    if (!emp) return false;
    const isAdmin = await this.accessPolicy.canManageTasks(empId);
    if (isAdmin) return true;
    const proj = await this.prisma.projects.findFirst({
      where: {
        project_id: projectId,
        deleted_at: null,
        OR: [
          { project_manager_id: empId },
          { project_members: { some: { employee_id: empId, deleted_at: null } } },
        ],
      },
      select: { project_id: true },
    });
    return Boolean(proj);
  }

  async pruneOldRecords(
    execBefore: Date,
    queueBefore: Date,
  ): Promise<{ executionsDeleted: number; queueDeleted: number }> {
    const [execRes, queueRes] = await Promise.all([
      this.prisma.automation_executions.deleteMany({
        where: { started_at: { lt: execBefore } },
      }),
      this.prisma.automation_event_queue.deleteMany({
        where: {
          status: { in: ['completed', 'failed'] },
          created_at: { lt: queueBefore },
        },
      }),
    ]);
    return {
      executionsDeleted: execRes.count,
      queueDeleted: queueRes.count,
    };
  }
}
