import { Inject, Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import type {
  AutomationDispatchPort,
  AutomationEventQueuePort,
} from '../../domain/ports/automation-event.port';
import { TASK_TOKENS } from '../../domain/ports/tokens';
import type {
  CustomFieldOptionEntity,
  CustomFieldType,
  ProjectCustomFieldEntity,
  TaskCustomFieldValueEntity,
} from '../../domain/entities/custom-field.entity';
import {
  CustomFieldConflictError,
  CustomFieldNotFoundError,
} from '../../domain/errors/task.errors';
import type {
  CreateCustomFieldInput,
  CustomFieldRepositoryPort,
  UpdateCustomFieldInput,
} from '../../domain/ports/custom-field.repository.port';
import { formatCustomFieldDisplayValue } from '../../domain/services/custom-field-rules';

@Injectable()
export class PrismaCustomFieldRepository implements CustomFieldRepositoryPort {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(TASK_TOKENS.AutomationEventQueuePort)
    private readonly automationQueue?: AutomationEventQueuePort,
    @Optional()
    @Inject(TASK_TOKENS.AutomationDispatchPort)
    private readonly automationDispatch?: AutomationDispatchPort,
  ) {}

  private mapField(row: any, usedCount = 0): ProjectCustomFieldEntity {
    return {
      field_id: row.field_id,
      project_id: row.project_id,
      name: row.name,
      field_type: row.field_type as CustomFieldType,
      description: row.description ?? null,
      is_required: Boolean(row.is_required),
      position: row.position,
      is_archived: Boolean(row.is_archived),
      used_count: usedCount,
      created_at: row.created_at,
      updated_at: row.updated_at ?? null,
      options: (row.options ?? []).map((o: any) => ({
        option_id: o.option_id,
        field_id: o.field_id,
        label: o.label,
        color: o.color ?? null,
        position: o.position,
        is_archived: Boolean(o.is_archived),
      })),
    };
  }

  async listByProject(projectId: number, includeArchived = false): Promise<ProjectCustomFieldEntity[]> {
    const rows = await this.prisma.project_custom_fields.findMany({
      where: {
        project_id: projectId,
        deleted_at: null,
        ...(includeArchived ? {} : { is_archived: false }),
      },
      orderBy: [{ position: 'asc' }, { field_id: 'asc' }],
      include: {
        options: {
          where: { deleted_at: null },
          orderBy: [{ position: 'asc' }, { option_id: 'asc' }],
        },
      },
    });

    if (rows.length === 0) return [];
    const fieldIds = rows.map((r) => r.field_id);
    const counts = await this.prisma.$queryRaw<Array<{ field_id: number; used_count: bigint }>>`
      SELECT v.field_id, COUNT(DISTINCT v.task_id)::bigint AS used_count
      FROM task_custom_field_values v
      JOIN tasks t ON t.task_id = v.task_id AND t.deleted_at IS NULL
      WHERE v.deleted_at IS NULL
        AND v.field_id = ANY(${fieldIds}::int[])
      GROUP BY v.field_id
    `;
    const countMap = new Map(counts.map((c) => [c.field_id, Number(c.used_count)]));
    return rows.map((r) => this.mapField(r, countMap.get(r.field_id) ?? 0));
  }

  async findById(fieldId: number): Promise<ProjectCustomFieldEntity | null> {
    const row = await this.prisma.project_custom_fields.findFirst({
      where: { field_id: fieldId, deleted_at: null },
      include: {
        options: {
          where: { deleted_at: null },
          orderBy: [{ position: 'asc' }, { option_id: 'asc' }],
        },
      },
    });
    if (!row) return null;
    const used = await this.countUsedIssues(fieldId);
    return this.mapField(row, used);
  }

  async create(input: CreateCustomFieldInput): Promise<ProjectCustomFieldEntity> {
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const agg = await tx.project_custom_fields.aggregate({
          where: { project_id: input.project_id, deleted_at: null },
          _max: { position: true },
        });
        const nextPos = (agg._max.position ?? -1) + 1;

        const field = await tx.project_custom_fields.create({
          data: {
            project_id: input.project_id,
            name: input.name,
            field_type: input.field_type,
            description: input.description,
            is_required: input.is_required,
            position: nextPos,
            created_by: input.actor_emp_id,
          },
        });

        if (input.options.length > 0) {
          await tx.project_custom_field_options.createMany({
            data: input.options.map((opt, idx) => ({
              field_id: field.field_id,
              label: opt.label,
              color: opt.color ?? null,
              position: idx,
            })),
          });
        }

        return tx.project_custom_fields.findUniqueOrThrow({
          where: { field_id: field.field_id },
          include: {
            options: {
              where: { deleted_at: null },
              orderBy: [{ position: 'asc' }, { option_id: 'asc' }],
            },
          },
        });
      });

      return this.mapField(created, 0);
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new CustomFieldConflictError(`A custom field named "${input.name}" already exists in this project.`);
      }
      throw err;
    }
  }

  async update(fieldId: number, input: UpdateCustomFieldInput): Promise<ProjectCustomFieldEntity> {
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.project_custom_fields.findFirst({
          where: { field_id: fieldId, deleted_at: null },
        });
        if (!existing) throw new CustomFieldNotFoundError(fieldId);

        await tx.project_custom_fields.update({
          where: { field_id: fieldId },
          data: {
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.is_required !== undefined ? { is_required: input.is_required } : {}),
            ...(input.is_archived !== undefined ? { is_archived: input.is_archived } : {}),
            updated_by: input.actor_emp_id,
            updated_at: new Date(),
          },
        });

        if (input.options !== undefined) {
          const existingOpts = await tx.project_custom_field_options.findMany({
            where: { field_id: fieldId, deleted_at: null },
          });
          const existingMap = new Map(existingOpts.map((o) => [o.option_id, o]));
          const keptIds = new Set<number>();

          for (const opt of input.options) {
            if (opt.option_id && existingMap.has(opt.option_id)) {
              keptIds.add(opt.option_id);
              await tx.project_custom_field_options.update({
                where: { option_id: opt.option_id },
                data: {
                  label: opt.label,
                  color: opt.color ?? null,
                  is_archived: Boolean(opt.is_archived),
                  position: opt.position,
                },
              });
            } else {
              const createdOpt = await tx.project_custom_field_options.create({
                data: {
                  field_id: fieldId,
                  label: opt.label,
                  color: opt.color ?? null,
                  is_archived: Boolean(opt.is_archived),
                  position: opt.position,
                },
              });
              keptIds.add(createdOpt.option_id);
            }
          }

          // Archive removed options if they have historical values; soft-delete if unused
          const removedIds = existingOpts
            .map((o) => o.option_id)
            .filter((id) => !keptIds.has(id));
          for (const remId of removedIds) {
            const valCount = await tx.task_custom_field_values.count({
              where: { option_id: remId, deleted_at: null },
            });
            if (valCount > 0) {
              await tx.project_custom_field_options.update({
                where: { option_id: remId },
                data: { is_archived: true },
              });
            } else {
              await tx.project_custom_field_options.update({
                where: { option_id: remId },
                data: { deleted_at: new Date() },
              });
            }
          }
        }

        return tx.project_custom_fields.findUniqueOrThrow({
          where: { field_id: fieldId },
          include: {
            options: {
              where: { deleted_at: null },
              orderBy: [{ position: 'asc' }, { option_id: 'asc' }],
            },
          },
        });
      });

      const used = await this.countUsedIssues(fieldId);
      return this.mapField(updated, used);
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new CustomFieldConflictError(`A custom field or option with that name already exists.`);
      }
      throw err;
    }
  }

  async reorder(projectId: number, fieldIds: number[], actorEmpId: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      for (let i = 0; i < fieldIds.length; i++) {
        await tx.project_custom_fields.updateMany({
          where: { field_id: fieldIds[i], project_id: projectId, deleted_at: null },
          data: { position: i, updated_by: actorEmpId, updated_at: now },
        });
      }
    });
  }

  async softDelete(fieldId: number, actorEmpId: number): Promise<void> {
    await this.prisma.project_custom_fields.update({
      where: { field_id: fieldId },
      data: { deleted_at: new Date(), deleted_by: actorEmpId },
    });
  }

  async countUsedIssues(fieldId: number): Promise<number> {
    const rows = await this.prisma.$queryRaw<Array<{ cnt: bigint }>>`
      SELECT COUNT(DISTINCT v.task_id)::bigint AS cnt
      FROM task_custom_field_values v
      JOIN tasks t ON t.task_id = v.task_id AND t.deleted_at IS NULL
      WHERE v.field_id = ${fieldId} AND v.deleted_at IS NULL
    `;
    return Number(rows[0]?.cnt ?? 0);
  }

  async getTaskValues(taskId: number, projectId: number): Promise<TaskCustomFieldValueEntity[]> {
    const [fields, valueRows] = await Promise.all([
      this.prisma.project_custom_fields.findMany({
        where: { project_id: projectId, deleted_at: null },
        orderBy: [{ position: 'asc' }, { field_id: 'asc' }],
        include: {
          options: {
            where: { deleted_at: null },
            orderBy: [{ position: 'asc' }, { option_id: 'asc' }],
          },
        },
      }),
      this.prisma.task_custom_field_values.findMany({
        where: { task_id: taskId, deleted_at: null },
        include: {
          employee: { select: { emp_id: true, name: true, profile_picture: true } },
        },
        orderBy: { value_id: 'asc' },
      }),
    ]);

    const valuesByField = new Map<number, typeof valueRows>();
    for (const v of valueRows) {
      const list = valuesByField.get(v.field_id) ?? [];
      list.push(v);
      valuesByField.set(v.field_id, list);
    }

    const result: TaskCustomFieldValueEntity[] = [];
    for (const field of fields) {
      const rows = valuesByField.get(field.field_id) ?? [];
      // Archived fields only appear if this task already has a stored value for them
      if (field.is_archived && rows.length === 0) continue;

      const options: CustomFieldOptionEntity[] = field.options.map((o) => ({
        option_id: o.option_id,
        field_id: o.field_id,
        label: o.label,
        color: o.color ?? null,
        position: o.position,
        is_archived: Boolean(o.is_archived),
      }));

      let value: string | number | number[] | null = null;
      let user: TaskCustomFieldValueEntity['user'] = null;
      const first = rows[0];

      if (first) {
        switch (field.field_type) {
          case 'short_text':
          case 'paragraph':
            value = first.text_value ?? null;
            break;
          case 'number':
            value = first.number_value != null ? Number(first.number_value) : null;
            break;
          case 'date':
            value = first.date_value ? first.date_value.toISOString().slice(0, 10) : null;
            break;
          case 'single_select':
            value = first.option_id ?? null;
            break;
          case 'multi_select':
            value = rows.map((r) => r.option_id).filter((id): id is number => id != null);
            break;
          case 'user':
            value = first.employee_id ?? null;
            if (first.employee) {
              user = {
                emp_id: first.employee.emp_id,
                name: first.employee.name,
                profile_picture: first.employee.profile_picture ?? null,
              };
            }
            break;
        }
      }

      const display_value = formatCustomFieldDisplayValue(
        field.field_type as CustomFieldType,
        value,
        options,
        user?.name ?? null,
      );

      result.push({
        field_id: field.field_id,
        name: field.name,
        field_type: field.field_type as CustomFieldType,
        description: field.description ?? null,
        is_required: Boolean(field.is_required),
        is_archived: Boolean(field.is_archived),
        position: field.position,
        options,
        value,
        display_value,
        user,
      });
    }

    return result;
  }

  async setTaskValues(input: {
    taskId: number;
    projectId: number;
    writes: Array<{
      fieldId: number;
      normalized: {
        field_id: number;
        value_type: CustomFieldType;
        text_value: string | null;
        number_value: number | null;
        date_value: Date | null;
        option_ids: number[];
        employee_id: number | null;
      } | null;
    }>;
    actorEmpId: number;
    historyEntries: Array<{
      fieldName: string;
      oldDisplay: string | null;
      newDisplay: string | null;
    }>;
  }): Promise<TaskCustomFieldValueEntity[]> {
    const now = new Date();
    const eventIds = await this.prisma.$transaction(async (tx) => {
      for (const w of input.writes) {
        await tx.task_custom_field_values.updateMany({
          where: { task_id: input.taskId, field_id: w.fieldId, deleted_at: null },
          data: { deleted_at: now, deleted_by: input.actorEmpId },
        });

        if (!w.normalized) continue;
        const n = w.normalized;

        if (n.value_type === 'multi_select') {
          if (n.option_ids.length > 0) {
            await tx.task_custom_field_values.createMany({
              data: n.option_ids.map((optId) => ({
                task_id: input.taskId,
                field_id: w.fieldId,
                value_type: 'multi_select',
                option_id: optId,
                created_by: input.actorEmpId,
              })),
            });
          }
        } else {
          await tx.task_custom_field_values.create({
            data: {
              task_id: input.taskId,
              field_id: w.fieldId,
              value_type: n.value_type,
              text_value: n.text_value,
              number_value: n.number_value,
              date_value: n.date_value,
              option_id: n.option_ids[0] ?? null,
              employee_id: n.employee_id,
              created_by: input.actorEmpId,
            },
          });
        }
      }

      for (const h of input.historyEntries) {
        await tx.activity_logs.create({
          data: {
            entity_type: 'TASK',
            entity_id: input.taskId,
            event: 'updated',
            summary: `Updated custom field "${h.fieldName}": ${h.oldDisplay ?? 'None'} -> ${h.newDisplay ?? 'None'}`,
            details: {
              field: h.fieldName,
              from: h.oldDisplay,
              to: h.newDisplay,
            },
            performed_by: input.actorEmpId,
          },
        });
      }

      if (this.automationQueue && input.historyEntries.length > 0) {
        const eventIds: number[] = [];
        for (const w of input.writes) {
          const eid = await this.automationQueue.enqueueTx(tx, {
            projectId: input.projectId,
            taskId: input.taskId,
            triggerType: 'field_changed',
            initiatorEmpId: input.actorEmpId,
            payload: { fieldKey: `cf:${w.fieldId}` },
          });
          eventIds.push(eid);
        }
        return eventIds;
      }
      return [] as number[];
    });

    this.automationDispatch?.dispatch(eventIds);

    return this.getTaskValues(input.taskId, input.projectId);
  }

  async listClearedPreviewForTask(
    taskId: number,
  ): Promise<Array<{ field_id: number; name: string; display_value: string }>> {
    const taskIdsRows = await this.prisma.tasks.findMany({
      where: {
        OR: [{ task_id: taskId }, { parent_task_id: taskId }],
        deleted_at: null,
      },
      select: { task_id: true, project_id: true },
    });
    const projectId = taskIdsRows.find((t) => t.task_id === taskId)?.project_id;
    if (!projectId) return [];

    const seen = new Map<number, { field_id: number; name: string; display_value: string }>();
    for (const t of taskIdsRows) {
      const vals = await this.getTaskValues(t.task_id, projectId);
      for (const v of vals) {
        if (v.display_value && !seen.has(v.field_id)) {
          seen.set(v.field_id, {
            field_id: v.field_id,
            name: v.name,
            display_value: v.display_value,
          });
        }
      }
    }
    return Array.from(seen.values());
  }
}
