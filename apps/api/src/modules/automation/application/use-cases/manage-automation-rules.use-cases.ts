import { AccessPolicy } from '../../../auth/public-api';
import {
  canEditIssueCollaborationFields,
  GetTaskDetailUseCase,
} from '../../../tasks/public-api';
import {
  AutomationExecutionStatus,
  AutomationRuleDefinition,
  AutomationRuleEntity,
} from '../../domain/entities/automation-rule.entity';
import {
  AutomationPermissionDeniedError,
  AutomationRuleNotFoundError,
  AutomationValidationError,
} from '../../domain/errors/automation.errors';
import {
  AuditLogPage,
  AutomationRepositoryPort,
} from '../../domain/ports/automation.repository.port';
import { computeNextRunAtIst } from '../../domain/services/automation-schedule';
import { validateRuleDefinition } from '../../domain/services/automation-validation';

export interface ProjectAccessPort {
  assertManagerAccess(projectId: number, actorEmpId: number): Promise<void>;
}

export class ListAutomationRulesUseCase {
  constructor(
    private readonly repo: AutomationRepositoryPort,
    private readonly access: ProjectAccessPort,
  ) {}

  async execute(projectId: number, actorEmpId: number): Promise<AutomationRuleEntity[]> {
    await this.access.assertManagerAccess(projectId, actorEmpId);
    const rules = await this.repo.listByProject(projectId);
    return Promise.all(
      rules.map(async (r) => {
        if (r.disabled_reason === 'owner_invalid') {
          return { ...r, has_warning: true, warning_message: 'Rule owner is no longer an active PM/Admin' };
        }
        const refCheck = await this.repo.validateRuleReferences(projectId, r.definition);
        if (!refCheck.valid || refCheck.warning) {
          return {
            ...r,
            has_warning: true,
            warning_message: refCheck.error || refCheck.warning || 'Referenced item no longer exists',
          };
        }
        return r;
      }),
    );
  }
}

export class GetAutomationRuleUseCase {
  constructor(
    private readonly repo: AutomationRepositoryPort,
    private readonly access: ProjectAccessPort,
  ) {}

  async execute(projectId: number, ruleId: number, actorEmpId: number): Promise<AutomationRuleEntity> {
    await this.access.assertManagerAccess(projectId, actorEmpId);
    const rule = await this.repo.findById(projectId, ruleId);
    if (!rule) throw new AutomationRuleNotFoundError(ruleId);
    return rule;
  }
}

export class CreateAutomationRuleUseCase {
  constructor(
    private readonly repo: AutomationRepositoryPort,
    private readonly access: ProjectAccessPort,
  ) {}

  async execute(input: {
    projectId: number;
    actorEmpId: number;
    name: string;
    description?: string | null;
    is_enabled?: boolean;
    owner_emp_id?: number;
    definition: AutomationRuleDefinition;
    allow_other_rules?: boolean;
    notify_owner_on_error?: boolean;
  }): Promise<AutomationRuleEntity> {
    await this.access.assertManagerAccess(input.projectId, input.actorEmpId);

    const name = (input.name ?? '').trim();
    if (!name || name.length > 150) {
      throw new AutomationValidationError('Rule name is required (max 150 chars).');
    }

    const defErr = validateRuleDefinition(input.definition);
    if (defErr) throw new AutomationValidationError(defErr);

    const ownerEmpId = input.owner_emp_id ?? input.actorEmpId;
    const ownerValid = await this.repo.isValidRuleOwner(input.projectId, ownerEmpId);
    if (!ownerValid) {
      throw new AutomationValidationError('Rule owner must be an active Project Manager of this project or Admin.');
    }

    const refCheck = await this.repo.validateRuleReferences(input.projectId, input.definition);
    if (!refCheck.valid) {
      throw new AutomationValidationError(refCheck.error || 'Invalid project reference in rule.');
    }

    const isEnabled = input.is_enabled ?? true;
    const nextRunAt =
      isEnabled && input.definition.trigger.type === 'scheduled'
        ? computeNextRunAtIst(input.definition.trigger.config as any)
        : null;

    return this.repo.create({
      project_id: input.projectId,
      name,
      description: input.description?.trim() || null,
      is_enabled: isEnabled,
      owner_emp_id: ownerEmpId,
      trigger_type: input.definition.trigger.type,
      definition: input.definition,
      allow_other_rules: Boolean(input.allow_other_rules),
      notify_owner_on_error: input.notify_owner_on_error ?? true,
      next_run_at: nextRunAt,
      created_by: input.actorEmpId,
    });
  }
}

export class UpdateAutomationRuleUseCase {
  constructor(
    private readonly repo: AutomationRepositoryPort,
    private readonly access: ProjectAccessPort,
  ) {}

  async execute(input: {
    projectId: number;
    ruleId: number;
    actorEmpId: number;
    name?: string;
    description?: string | null;
    is_enabled?: boolean;
    owner_emp_id?: number;
    definition?: AutomationRuleDefinition;
    allow_other_rules?: boolean;
    notify_owner_on_error?: boolean;
  }): Promise<AutomationRuleEntity> {
    await this.access.assertManagerAccess(input.projectId, input.actorEmpId);
    const existing = await this.repo.findById(input.projectId, input.ruleId);
    if (!existing) throw new AutomationRuleNotFoundError(input.ruleId);

    const nextDef = input.definition ?? existing.definition;
    if (input.definition) {
      const defErr = validateRuleDefinition(input.definition);
      if (defErr) throw new AutomationValidationError(defErr);
      const refCheck = await this.repo.validateRuleReferences(input.projectId, input.definition);
      if (!refCheck.valid) {
        throw new AutomationValidationError(refCheck.error || 'Invalid project reference in rule.');
      }
    }

    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextName || nextName.length > 150) {
      throw new AutomationValidationError('Rule name is required (max 150 chars).');
    }

    const nextOwner = input.owner_emp_id ?? existing.owner_emp_id;
    if (input.owner_emp_id !== undefined) {
      const ownerValid = await this.repo.isValidRuleOwner(input.projectId, nextOwner);
      if (!ownerValid) {
        throw new AutomationValidationError('Rule owner must be an active Project Manager of this project or Admin.');
      }
    }

    const nextEnabled = input.is_enabled ?? existing.is_enabled;
    const nextRunAt =
      nextEnabled && nextDef.trigger.type === 'scheduled'
        ? computeNextRunAtIst(nextDef.trigger.config as any)
        : null;

    return this.repo.update(input.projectId, input.ruleId, {
      name: nextName,
      description: input.description !== undefined ? (input.description?.trim() || null) : undefined,
      is_enabled: nextEnabled,
      disabled_reason: nextEnabled ? null : existing.disabled_reason,
      owner_emp_id: nextOwner,
      trigger_type: nextDef.trigger.type,
      definition: nextDef,
      allow_other_rules: input.allow_other_rules,
      notify_owner_on_error: input.notify_owner_on_error,
      next_run_at: nextRunAt,
      updated_by: input.actorEmpId,
    });
  }
}

export class ToggleAutomationRuleUseCase {
  constructor(
    private readonly repo: AutomationRepositoryPort,
    private readonly access: ProjectAccessPort,
  ) {}

  async execute(
    projectId: number,
    ruleId: number,
    isEnabled: boolean,
    actorEmpId: number,
  ): Promise<AutomationRuleEntity> {
    await this.access.assertManagerAccess(projectId, actorEmpId);
    const existing = await this.repo.findById(projectId, ruleId);
    if (!existing) throw new AutomationRuleNotFoundError(ruleId);

    if (isEnabled) {
      const ownerValid = await this.repo.isValidRuleOwner(projectId, existing.owner_emp_id);
      if (!ownerValid) {
        throw new AutomationValidationError('Cannot enable rule: owner is no longer an active PM/Admin.');
      }
    }

    const nextRunAt =
      isEnabled && existing.trigger_type === 'scheduled'
        ? computeNextRunAtIst(existing.definition.trigger.config as any)
        : null;

    return this.repo.update(projectId, ruleId, {
      is_enabled: isEnabled,
      disabled_reason: isEnabled ? null : existing.disabled_reason,
      next_run_at: nextRunAt,
      updated_by: actorEmpId,
    });
  }
}

export class DuplicateAutomationRuleUseCase {
  constructor(
    private readonly repo: AutomationRepositoryPort,
    private readonly access: ProjectAccessPort,
  ) {}

  async execute(projectId: number, ruleId: number, actorEmpId: number): Promise<AutomationRuleEntity> {
    await this.access.assertManagerAccess(projectId, actorEmpId);
    const existing = await this.repo.findById(projectId, ruleId);
    if (!existing) throw new AutomationRuleNotFoundError(ruleId);

    return this.repo.create({
      project_id: projectId,
      name: `${existing.name} (Copy)`.slice(0, 150),
      description: existing.description,
      is_enabled: false,
      owner_emp_id: actorEmpId,
      trigger_type: existing.trigger_type,
      definition: existing.definition,
      allow_other_rules: existing.allow_other_rules,
      notify_owner_on_error: existing.notify_owner_on_error,
      next_run_at: null,
      created_by: actorEmpId,
    });
  }
}

export class DeleteAutomationRuleUseCase {
  constructor(
    private readonly repo: AutomationRepositoryPort,
    private readonly access: ProjectAccessPort,
  ) {}

  async execute(projectId: number, ruleId: number, actorEmpId: number): Promise<void> {
    await this.access.assertManagerAccess(projectId, actorEmpId);
    const existing = await this.repo.findById(projectId, ruleId);
    if (!existing) throw new AutomationRuleNotFoundError(ruleId);
    await this.repo.softDelete(projectId, ruleId, actorEmpId);
  }
}

export class ListAutomationAuditLogsUseCase {
  constructor(
    private readonly repo: AutomationRepositoryPort,
    private readonly access: ProjectAccessPort,
  ) {}

  async execute(input: {
    projectId: number;
    ruleId?: number;
    status?: AutomationExecutionStatus;
    page: number;
    limit: number;
    actorEmpId: number;
  }): Promise<AuditLogPage> {
    await this.access.assertManagerAccess(input.projectId, input.actorEmpId);
    if (input.ruleId !== undefined) {
      const rule = await this.repo.findById(input.projectId, input.ruleId);
      if (!rule) throw new AutomationRuleNotFoundError(input.ruleId);
    }
    return this.repo.listAuditLogs({
      projectId: input.projectId,
      ruleId: input.ruleId,
      status: input.status,
      page: Math.max(1, input.page),
      limit: Math.min(100, Math.max(1, input.limit)),
    });
  }
}

export class ListManualAutomationsForIssueUseCase {
  constructor(
    private readonly repo: AutomationRepositoryPort,
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly accessPolicy: AccessPolicy,
  ) {}

  async execute(taskId: number, actorEmpId: number): Promise<AutomationRuleEntity[]> {
    const isAdmin = await this.accessPolicy.canManageTasks(actorEmpId);
    const { task } = await this.getTaskDetail.execute(taskId, actorEmpId, isAdmin);
    if (!task.project_id) return [];

    const projectManagerId = await this.repo.getIssueProjectManagerId(task.project_id);
    const canEdit = canEditIssueCollaborationFields({
      actorEmpId,
      isAdmin,
      projectManagerId,
      assigneeIds: task.assignees.map((a) => a.employee_id),
      leadEmployeeId: task.lead_employee_id,
      qaAssigneeId: task.qa_assignee_id ?? null,
    });
    if (!canEdit) return [];

    return this.repo.listEnabledManualRules(task.project_id);
  }
}
