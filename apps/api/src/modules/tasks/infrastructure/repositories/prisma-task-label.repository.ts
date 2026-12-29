import { Inject, Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import type {
  AutomationDispatchPort,
  AutomationEventQueuePort,
  TaskAutomationContext,
} from '../../domain/ports/automation-event.port';
import { TASK_TOKENS } from '../../domain/ports/tokens';
import { TaskLabelEntity } from '../../domain/entities/task-label.entity';
import {
  TaskLabelConflictError,
  TaskLabelNotFoundError,
} from '../../domain/errors/task.errors';
import {
  CreateProjectLabelRepoInput,
  TaskLabelRepositoryPort,
  UpdateProjectLabelRepoInput,
} from '../../domain/ports/task-label.repository.port';

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

@Injectable()
export class PrismaTaskLabelRepository implements TaskLabelRepositoryPort {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(TASK_TOKENS.AutomationEventQueuePort)
    private readonly automationQueue?: AutomationEventQueuePort,
    @Optional()
    @Inject(TASK_TOKENS.AutomationDispatchPort)
    private readonly automationDispatch?: AutomationDispatchPort,
  ) {}

  private mapLabel(row: any): TaskLabelEntity {
    return {
      label_id: row.label_id,
      project_id: row.project_id,
      name: row.name,
      color: row.color,
      description: row.description ?? null,
    };
  }

  async listProjectLabels(projectId: number): Promise<TaskLabelEntity[]> {
    const rows = await this.prisma.project_labels.findMany({
      where: { project_id: projectId, deleted_at: null },
      orderBy: [{ name: 'asc' }, { label_id: 'asc' }],
    });
    return rows.map((r) => this.mapLabel(r));
  }

  async findLabelById(labelId: number): Promise<TaskLabelEntity | null> {
    const row = await this.prisma.project_labels.findFirst({
      where: { label_id: labelId, deleted_at: null },
    });
    return row ? this.mapLabel(row) : null;
  }

  async createProjectLabel(input: CreateProjectLabelRepoInput): Promise<TaskLabelEntity> {
    try {
      const created = await this.prisma.project_labels.create({
        data: {
          project_id: input.project_id,
          name: input.name,
          color: input.color,
          description: input.description,
          created_by: input.actor_emp_id,
        },
      });
      return this.mapLabel(created);
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new TaskLabelConflictError(
          `A label named "${input.name}" already exists in this project`,
        );
      }
      throw err;
    }
  }

  async updateProjectLabel(
    labelId: number,
    input: UpdateProjectLabelRepoInput,
  ): Promise<TaskLabelEntity> {
    const data: Record<string, unknown> = { updated_by: input.actor_emp_id };
    if (input.name !== undefined) data.name = input.name;
    if (input.color !== undefined) data.color = input.color;
    if (input.description !== undefined) data.description = input.description;

    try {
      const updated = await this.prisma.project_labels.update({
        where: { label_id: labelId },
        data,
      });
      return this.mapLabel(updated);
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new TaskLabelConflictError(
          `A label named "${input.name}" already exists in this project`,
        );
      }
      throw err;
    }
  }

  async softDeleteProjectLabel(labelId: number, actorEmpId: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.project_labels.findFirst({
        where: { label_id: labelId, deleted_at: null },
        select: { label_id: true },
      });
      if (!existing) {
        throw new TaskLabelNotFoundError(labelId);
      }

      const now = new Date();
      await tx.task_label_assignments.updateMany({
        where: { label_id: labelId, deleted_at: null },
        data: { deleted_at: now, deleted_by: actorEmpId, updated_by: actorEmpId },
      });

      await tx.project_labels.update({
        where: { label_id: labelId },
        data: { deleted_at: now, deleted_by: actorEmpId, updated_by: actorEmpId },
      });
    });
  }

  async listTaskLabels(taskId: number): Promise<TaskLabelEntity[]> {
    const rows = await this.prisma.task_label_assignments.findMany({
      where: {
        task_id: taskId,
        deleted_at: null,
        project_labels: { deleted_at: null },
      },
      include: { project_labels: true },
      orderBy: [{ project_labels: { name: 'asc' } }, { label_id: 'asc' }],
    });
    return rows
      .filter((r) => r.project_labels && r.project_labels.deleted_at === null)
      .map((r) => this.mapLabel(r.project_labels));
  }

  async attachLabelToTask(
    taskId: number,
    labelId: number,
    actorEmpId: number,
    automationContext?: TaskAutomationContext,
  ): Promise<TaskLabelEntity[]> {
    const label = await this.prisma.project_labels.findFirst({
      where: { label_id: labelId, deleted_at: null },
      select: { label_id: true, name: true, project_id: true },
    });
    if (!label) {
      throw new TaskLabelNotFoundError(labelId);
    }

    const existing = await this.prisma.task_label_assignments.findFirst({
      where: { task_id: taskId, label_id: labelId, deleted_at: null },
      select: { assignment_id: true },
    });

    if (!existing) {
      let createdNew = false;
      try {
        await this.prisma.task_label_assignments.create({
          data: {
            task_id: taskId,
            label_id: labelId,
            created_by: actorEmpId,
          },
        });
        createdNew = true;
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
      }

      if (createdNew) {
        await this.prisma.activity_logs.create({
          data: {
            entity_type: 'TASK',
            entity_id: taskId,
            event: 'label_added',
            summary: `Label added: ${label.name}`,
            details: {
              label_id: labelId,
              label_name: label.name,
              ...(automationContext
                ? {
                    actor_type: 'automation',
                    automation_rule_id: automationContext.ruleId,
                    automation_rule_name: automationContext.ruleName,
                  }
                : {}),
            },
            performed_by: actorEmpId,
          },
        });
        if (this.automationQueue && label.project_id) {
          const eid = await this.automationQueue.enqueueTx(this.prisma, {
            projectId: label.project_id,
            taskId,
            triggerType: 'field_changed',
            initiatorEmpId: actorEmpId,
            payload: { fieldKey: 'labels', labelId },
            sourceRuleId: automationContext?.ruleId ?? null,
            chainDepth: automationContext ? automationContext.chainDepth + 1 : 0,
          });
          this.automationDispatch?.dispatch([eid]);
        }
      }
    }

    return this.listTaskLabels(taskId);
  }

  async detachLabelFromTask(
    taskId: number,
    labelId: number,
    actorEmpId: number,
    automationContext?: TaskAutomationContext,
  ): Promise<TaskLabelEntity[]> {
    const existing = await this.prisma.task_label_assignments.findFirst({
      where: { task_id: taskId, label_id: labelId, deleted_at: null },
      include: { project_labels: { select: { name: true, project_id: true } } },
    });

    if (existing) {
      await this.prisma.task_label_assignments.updateMany({
        where: { assignment_id: existing.assignment_id, deleted_at: null },
        data: {
          deleted_at: new Date(),
          deleted_by: actorEmpId,
          updated_by: actorEmpId,
        },
      });

      await this.prisma.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: taskId,
          event: 'label_removed',
          summary: `Label removed: ${existing.project_labels?.name ?? labelId}`,
          details: {
            label_id: labelId,
            label_name: existing.project_labels?.name ?? null,
            ...(automationContext
              ? {
                  actor_type: 'automation',
                  automation_rule_id: automationContext.ruleId,
                  automation_rule_name: automationContext.ruleName,
                }
              : {}),
          },
          performed_by: actorEmpId,
        },
      });
      if (this.automationQueue && existing.project_labels?.project_id) {
        const eid = await this.automationQueue.enqueueTx(this.prisma, {
          projectId: existing.project_labels.project_id,
          taskId,
          triggerType: 'field_changed',
          initiatorEmpId: actorEmpId,
          payload: { fieldKey: 'labels', labelId },
          sourceRuleId: automationContext?.ruleId ?? null,
          chainDepth: automationContext ? automationContext.chainDepth + 1 : 0,
        });
        this.automationDispatch?.dispatch([eid]);
      }
    }

    return this.listTaskLabels(taskId);
  }

  async listVisibleLabelNamesForEmployee(
    empId: number,
    isAdmin: boolean,
  ): Promise<string[]> {
    if (isAdmin) {
      const rows = await this.prisma.project_labels.findMany({
        where: { deleted_at: null, projects: { deleted_at: null } },
        select: { name: true },
        orderBy: { name: 'asc' },
      });
      return Array.from(new Set(rows.map((r) => r.name)));
    }

    const rows = await this.prisma.$queryRaw<Array<{ name: string }>>`
      SELECT DISTINCT pl.name
      FROM project_labels pl
      JOIN projects p ON p.project_id = pl.project_id AND p.deleted_at IS NULL
      WHERE pl.deleted_at IS NULL
        AND (
          p.project_manager_id = ${empId}
          OR EXISTS (
            SELECT 1 FROM project_members pm
            WHERE pm.project_id = p.project_id AND pm.employee_id = ${empId} AND pm.deleted_at IS NULL
          )
          OR EXISTS (
            SELECT 1
            FROM task_label_assignments tla
            JOIN tasks t ON t.task_id = tla.task_id AND t.deleted_at IS NULL
            WHERE tla.label_id = pl.label_id
              AND tla.deleted_at IS NULL
              AND (
                t.lead_employee_id = ${empId}
                OR t.qa_assignee_id = ${empId}
                OR EXISTS (
                  SELECT 1 FROM task_assignees ta
                  WHERE ta.task_id = t.task_id AND ta.employee_id = ${empId} AND ta.deleted_at IS NULL
                )
              )
          )
        )
      ORDER BY pl.name ASC
    `;
    return rows.map((r) => r.name);
  }
}
