import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import type {
  RecurrenceEndType,
  RecurrenceFrequency,
  RecurrenceStatus,
  TaskRecurrenceEntity,
} from '../../domain/entities/task-recurrence.entity';
import { TaskRecurrenceNotFoundError } from '../../domain/errors/task.errors';
import type {
  TaskRecurrenceRepositoryPort,
  UpsertTaskRecurrenceInput,
} from '../../domain/ports/task-recurrence.repository.port';
import { generateBalancedRanks } from '../../domain/services/lexorank';
import { collectAutoWatcherIds } from '../../domain/services/task-watcher-rules';
import { ISSUE_CREATE_TX, nextProjectIssueKeyTx } from './project-issue-key.helper';

function toIsoDate(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  if (typeof d === 'string') return d.slice(0, 10);
  return d.toISOString().slice(0, 10);
}

@Injectable()
export class PrismaTaskRecurrenceRepository implements TaskRecurrenceRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  private mapRow(r: any): TaskRecurrenceEntity {
    return {
      recurrence_id: r.recurrence_id,
      project_id: r.project_id,
      template_task_id: r.template_task_id,
      template_task_code: r.template_task?.task_code ?? undefined,
      template_task_title: r.template_task?.title ?? undefined,
      frequency: r.frequency as RecurrenceFrequency,
      interval_count: r.interval_count,
      days_of_week: r.days_of_week ?? null,
      day_of_month: r.day_of_month ?? null,
      is_last_day_of_month: Boolean(r.is_last_day_of_month),
      start_date: toIsoDate(r.start_date)!,
      end_type: r.end_type as RecurrenceEndType,
      end_date: toIsoDate(r.end_date),
      max_occurrences: r.max_occurrences ?? null,
      occurrences_created: r.occurrences_created ?? 0,
      due_offset_days: r.due_offset_days ?? 0,
      next_run_date: toIsoDate(r.next_run_date),
      status: r.status as RecurrenceStatus,
      pause_reason: r.pause_reason ?? null,
      last_error: r.last_error ?? null,
      last_run_at: r.last_run_at ?? null,
      created_by: r.created_by,
      owner_name: r.created_by_employee?.name ?? null,
    };
  }

  async listByProject(projectId: number): Promise<TaskRecurrenceEntity[]> {
    const rows = await this.prisma.task_recurrences.findMany({
      where: { project_id: projectId, deleted_at: null },
      include: {
        template_task: { select: { task_code: true, title: true } },
        created_by_employee: { select: { name: true } },
      },
      orderBy: [{ status: 'asc' }, { next_run_date: 'asc' }, { recurrence_id: 'desc' }],
    });
    return rows.map((r) => this.mapRow(r));
  }

  async findByTemplateTaskId(taskId: number): Promise<TaskRecurrenceEntity | null> {
    const row = await this.prisma.task_recurrences.findFirst({
      where: { template_task_id: taskId, deleted_at: null },
      include: {
        template_task: { select: { task_code: true, title: true } },
        created_by_employee: { select: { name: true } },
      },
    });
    return row ? this.mapRow(row) : null;
  }

  async upsertForTemplate(input: UpsertTaskRecurrenceInput): Promise<TaskRecurrenceEntity> {
    const existing = await this.prisma.task_recurrences.findFirst({
      where: { template_task_id: input.template_task_id, deleted_at: null },
    });

    const data = {
      project_id: input.project_id,
      template_task_id: input.template_task_id,
      frequency: input.frequency,
      interval_count: input.interval_count,
      days_of_week: input.days_of_week ?? [],
      day_of_month: input.day_of_month,
      is_last_day_of_month: input.is_last_day_of_month,
      start_date: new Date(`${input.start_date}T00:00:00.000Z`),
      end_type: input.end_type,
      end_date: input.end_date ? new Date(`${input.end_date}T00:00:00.000Z`) : null,
      max_occurrences: input.max_occurrences,
      due_offset_days: input.due_offset_days,
      next_run_date: input.next_run_date ? new Date(`${input.next_run_date}T00:00:00.000Z`) : null,
      status: input.next_run_date ? 'active' : 'completed',
      pause_reason: null,
      last_error: null,
    };

    const saved = existing
      ? await this.prisma.task_recurrences.update({
          where: { recurrence_id: existing.recurrence_id },
          data: { ...data, updated_by: input.actor_emp_id, updated_at: new Date() },
          include: {
            template_task: { select: { task_code: true, title: true } },
            created_by_employee: { select: { name: true } },
          },
        })
      : await this.prisma.task_recurrences.create({
          data: { ...data, created_by: input.actor_emp_id },
          include: {
            template_task: { select: { task_code: true, title: true } },
            created_by_employee: { select: { name: true } },
          },
        });

    return this.mapRow(saved);
  }

  async setStatus(
    taskId: number,
    status: RecurrenceStatus,
    pauseReason: string | null,
    actorEmpId: number,
  ): Promise<TaskRecurrenceEntity> {
    const existing = await this.prisma.task_recurrences.findFirst({
      where: { template_task_id: taskId, deleted_at: null },
    });
    if (!existing) throw new TaskRecurrenceNotFoundError(taskId);

    const updated = await this.prisma.task_recurrences.update({
      where: { recurrence_id: existing.recurrence_id },
      data: {
        status,
        pause_reason: pauseReason,
        updated_by: actorEmpId,
        updated_at: new Date(),
      },
      include: {
        template_task: { select: { task_code: true, title: true } },
        created_by_employee: { select: { name: true } },
      },
    });
    return this.mapRow(updated);
  }

  async softDeleteForTemplate(taskId: number, actorEmpId: number): Promise<void> {
    const existing = await this.prisma.task_recurrences.findFirst({
      where: { template_task_id: taskId, deleted_at: null },
    });
    if (!existing) throw new TaskRecurrenceNotFoundError(taskId);
    await this.prisma.task_recurrences.update({
      where: { recurrence_id: existing.recurrence_id },
      data: { deleted_at: new Date(), deleted_by: actorEmpId },
    });
  }

  async findDueActiveRules(todayIso: string): Promise<TaskRecurrenceEntity[]> {
    const rows = await this.prisma.task_recurrences.findMany({
      where: {
        deleted_at: null,
        status: 'active',
        next_run_date: { lte: new Date(`${todayIso}T00:00:00.000Z`) },
      },
      orderBy: { recurrence_id: 'asc' },
    });
    return rows.map((r) => this.mapRow(r));
  }

  async pauseWithReason(recurrenceId: number, reason: string): Promise<void> {
    await this.prisma.task_recurrences.update({
      where: { recurrence_id: recurrenceId },
      data: { status: 'paused', pause_reason: reason.slice(0, 300), updated_at: new Date() },
    });
  }

  async recordRunError(recurrenceId: number, errorMessage: string): Promise<void> {
    await this.prisma.task_recurrences.update({
      where: { recurrence_id: recurrenceId },
      data: { last_error: errorMessage.slice(0, 500), updated_at: new Date() },
    });
  }

  async executeOccurrence(input: {
    recurrence: TaskRecurrenceEntity;
    occurrenceDate: string;
    dueDate: string | null;
    nextRunDate: string | null;
    completed: boolean;
  }): Promise<{ createdTaskId: number | null; skipped: boolean }> {
    const { recurrence, occurrenceDate, dueDate, nextRunDate, completed } = input;

    return this.prisma.$transaction(async (tx) => {
      // Atomic idempotency guard: UNIQUE (recurrence_id, occurrence_date)
      const claimed = await tx.$queryRaw<Array<{ run_id: bigint }>>`
        INSERT INTO task_recurrence_runs (recurrence_id, occurrence_date, status)
        VALUES (${recurrence.recurrence_id}, ${occurrenceDate}::date, 'created')
        ON CONFLICT (recurrence_id, occurrence_date) DO NOTHING
        RETURNING run_id
      `;
      if (claimed.length === 0) {
        return { createdTaskId: null, skipped: true };
      }
      const runId = claimed[0]!.run_id;

      const project = await tx.projects.findFirst({
        where: { project_id: recurrence.project_id, deleted_at: null },
        select: {
          project_id: true,
          project_status: true,
          project_manager_id: true,
          project_members: { where: { deleted_at: null }, select: { employee_id: true } },
        },
      });
      if (!project || project.project_status === 'delivered' || project.project_status === 'cancelled') {
        const reason = !project
          ? 'Project deleted'
          : `Project status is ${project.project_status}`;
        await tx.task_recurrences.update({
          where: { recurrence_id: recurrence.recurrence_id },
          data: { status: 'paused', pause_reason: reason, updated_at: new Date() },
        });
        await tx.task_recurrence_runs.update({
          where: { run_id: runId },
          data: { status: 'skipped', note: reason },
        });
        return { createdTaskId: null, skipped: true };
      }

      const template = await tx.tasks.findFirst({
        where: { task_id: recurrence.template_task_id, deleted_at: null },
        include: {
          task_assignees: {
            where: { deleted_at: null },
            include: {
              employees_task_assignees_employee_idToemployees: {
                select: { emp_id: true, status: true, deleted_at: true },
              },
            },
          },
          task_label_assignments: { where: { deleted_at: null }, select: { label_id: true } },
          task_components: { where: { deleted_at: null }, select: { component_id: true } },
          task_custom_field_values: { where: { deleted_at: null } },
        },
      });
      if (!template) {
        const reason = 'Template issue was deleted';
        await tx.task_recurrences.update({
          where: { recurrence_id: recurrence.recurrence_id },
          data: { status: 'paused', pause_reason: reason, updated_at: new Date() },
        });
        await tx.task_recurrence_runs.update({
          where: { run_id: runId },
          data: { status: 'skipped', note: reason },
        });
        return { createdTaskId: null, skipped: true };
      }

      const memberIds = new Set(project.project_members.map((m) => m.employee_id));
      memberIds.add(project.project_manager_id);

      const activeAssignees = template.task_assignees
        .filter((a) => {
          const emp = a.employees_task_assignees_employee_idToemployees;
          return emp && emp.status === 'Active' && emp.deleted_at === null && memberIds.has(emp.emp_id);
        })
        .map((a) => a.employee_id);

      let pmFallback = false;
      const finalAssignees =
        activeAssignees.length > 0 ? activeAssignees : [project.project_manager_id];
      if (activeAssignees.length === 0) {
        pmFallback = true;
      }

      const nextCode = await nextProjectIssueKeyTx(tx, recurrence.project_id);
      const [rank] = await generateBalancedRanks(1);

      const created = await tx.tasks.create({
        data: {
          task_code: nextCode,
          title: template.title,
          description: template.description,
          priority: template.priority,
          task_type_id: template.task_type_id,
          issue_type_id: template.issue_type_id,
          due_date: dueDate ? new Date(`${dueDate}T00:00:00.000Z`) : null,
          allocated_minutes: template.allocated_minutes,
          remaining_estimate_minutes: template.allocated_minutes,
          story_points: template.story_points,
          stage: 'assigned',
          project_id: recurrence.project_id,
          sprint_id: null,
          source: 'project',
          lead_employee_id:
            template.lead_employee_id && memberIds.has(template.lead_employee_id)
              ? template.lead_employee_id
              : null,
          qa_assignee_id:
            template.qa_assignee_id && memberIds.has(template.qa_assignee_id)
              ? template.qa_assignee_id
              : null,
          rank,
          actual_minutes: 0,
          created_by: recurrence.created_by,
        },
      });

      await tx.task_assignees.createMany({
        data: finalAssignees.map((empId) => ({
          task_id: created.task_id,
          employee_id: empId,
          created_by: recurrence.created_by,
        })),
      });

      const watcherIds = collectAutoWatcherIds({
        createdBy: recurrence.created_by,
        assigneeIds: finalAssignees,
        leadEmployeeId: created.lead_employee_id,
      });
      if (watcherIds.length > 0) {
        await tx.task_watchers.createMany({
          data: watcherIds.map((empId) => ({
            task_id: created.task_id,
            employee_id: empId,
            created_by: recurrence.created_by,
          })),
          skipDuplicates: true,
        });
      }

      if (template.task_label_assignments.length > 0) {
        await tx.task_label_assignments.createMany({
          data: template.task_label_assignments.map((l) => ({
            task_id: created.task_id,
            label_id: l.label_id,
            created_by: recurrence.created_by,
          })),
          skipDuplicates: true,
        });
      }

      if (template.task_components.length > 0) {
        await tx.task_components.createMany({
          data: template.task_components.map((c) => ({
            task_id: created.task_id,
            component_id: c.component_id,
            created_by: recurrence.created_by,
          })),
          skipDuplicates: true,
        });
      }

      // Copy custom field values (system creation skips requiredness check)
      if (template.task_custom_field_values.length > 0) {
        await tx.task_custom_field_values.createMany({
          data: template.task_custom_field_values.map((v) => ({
            task_id: created.task_id,
            field_id: v.field_id,
            value_type: v.value_type,
            text_value: v.text_value,
            number_value: v.number_value,
            date_value: v.date_value,
            option_id: v.option_id,
            employee_id: v.employee_id,
            created_by: recurrence.created_by,
          })),
        });
      }

      // Link new issue -> template with "relates to"
      const relatesLookup = await tx.master_lookup.findFirst({
        where: { lookup_type: 'task_link_type', code: 'relates_to', deleted_at: null, is_active: true },
        select: { lookup_id: true },
      });
      if (relatesLookup) {
        await tx.task_links.create({
          data: {
            source_task_id: created.task_id,
            target_task_id: template.task_id,
            link_type_id: relatesLookup.lookup_id,
            created_by: recurrence.created_by,
          },
        });
      }

      await tx.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: created.task_id,
          event: 'task_created',
          summary: pmFallback
            ? `Created from recurring rule (${template.task_code}) for ${occurrenceDate}; assigned project manager because no template assignee is active`
            : `Created from recurring rule (${template.task_code}) for ${occurrenceDate}`,
          details: {
            recurrence_id: recurrence.recurrence_id,
            template_task_id: template.task_id,
            occurrence_date: occurrenceDate,
            pm_fallback: pmFallback,
          },
          performed_by: recurrence.created_by,
        },
      });

      await tx.task_recurrence_runs.update({
        where: { run_id: runId },
        data: { created_task_id: created.task_id },
      });

      await tx.task_recurrences.update({
        where: { recurrence_id: recurrence.recurrence_id },
        data: {
          occurrences_created: { increment: 1 },
          next_run_date: nextRunDate ? new Date(`${nextRunDate}T00:00:00.000Z`) : null,
          status: completed ? 'completed' : 'active',
          last_run_at: new Date(),
          last_error: null,
          updated_at: new Date(),
        },
      });

      return { createdTaskId: created.task_id, skipped: false };
    }, ISSUE_CREATE_TX);
  }
}
