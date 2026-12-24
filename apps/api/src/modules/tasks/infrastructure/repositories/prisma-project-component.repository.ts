import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import {
  DefaultAssigneeRule,
  ProjectComponentEntity,
  TaskComponentSummary,
} from '../../domain/entities/project-component.entity';
import {
  ProjectComponentConflictError,
  ProjectComponentNotFoundError,
} from '../../domain/errors/task.errors';
import { ProjectComponentRepositoryPort } from '../../domain/ports/project-component.repository.port';

type ComponentRow = {
  component_id: number;
  project_id: number;
  name: string;
  description: string | null;
  lead_emp_id: number | null;
  default_assignee: string;
  created_at: Date;
  updated_at: Date | null;
  employees_project_components_lead_emp_idToemployees: {
    emp_id: number;
    name: string;
    profile_picture: string | null;
  } | null;
  _count: {
    task_components: number;
  };
};

@Injectable()
export class PrismaProjectComponentRepository
  implements ProjectComponentRepositoryPort
{
  constructor(private readonly prisma: PrismaService) {}

  private includeShape() {
    return {
      employees_project_components_lead_emp_idToemployees: {
        select: { emp_id: true, name: true, profile_picture: true },
      },
      _count: {
        select: {
          task_components: {
            where: { deleted_at: null, tasks: { deleted_at: null } },
          },
        },
      },
    };
  }

  private mapComponent(row: ComponentRow): ProjectComponentEntity {
    const rule = (
      row.default_assignee === 'component_lead' ||
      row.default_assignee === 'project_lead'
        ? row.default_assignee
        : 'none'
    ) as DefaultAssigneeRule;

    return {
      component_id: row.component_id,
      project_id: row.project_id,
      name: row.name,
      description: row.description ?? null,
      lead_emp_id: row.lead_emp_id ?? null,
      lead_name:
        row.employees_project_components_lead_emp_idToemployees?.name ?? null,
      lead_avatar:
        row.employees_project_components_lead_emp_idToemployees
          ?.profile_picture ?? null,
      default_assignee: rule,
      issue_count: row._count?.task_components ?? 0,
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at ? row.updated_at.toISOString() : null,
    };
  }

  async listByProject(projectId: number): Promise<ProjectComponentEntity[]> {
    const rows = await this.prisma.project_components.findMany({
      where: { project_id: projectId, deleted_at: null },
      include: this.includeShape(),
      orderBy: [{ name: 'asc' }, { component_id: 'asc' }],
    });
    return rows.map((r) => this.mapComponent(r as ComponentRow));
  }

  async findById(componentId: number): Promise<ProjectComponentEntity | null> {
    const row = await this.prisma.project_components.findFirst({
      where: { component_id: componentId, deleted_at: null },
      include: this.includeShape(),
    });
    return row ? this.mapComponent(row as ComponentRow) : null;
  }

  async findManyByIds(componentIds: number[]): Promise<ProjectComponentEntity[]> {
    if (!componentIds.length) return [];
    const rows = await this.prisma.project_components.findMany({
      where: { component_id: { in: componentIds }, deleted_at: null },
      include: this.includeShape(),
    });
    const map = new Map(
      rows.map((r) => [r.component_id, this.mapComponent(r as ComponentRow)]),
    );
    return componentIds
      .map((id) => map.get(id))
      .filter((c): c is ProjectComponentEntity => Boolean(c));
  }

  private async ensureUniqueName(
    projectId: number,
    name: string,
    excludeId?: number,
  ): Promise<void> {
    const existing = await this.prisma.project_components.findFirst({
      where: {
        project_id: projectId,
        deleted_at: null,
        name: { equals: name.trim(), mode: 'insensitive' },
        ...(excludeId ? { component_id: { not: excludeId } } : {}),
      },
      select: { component_id: true },
    });
    if (existing) {
      throw new ProjectComponentConflictError(
        `A component named "${name.trim()}" already exists in this project.`,
      );
    }
  }

  async create(input: {
    projectId: number;
    name: string;
    description: string | null;
    leadEmpId: number | null;
    defaultAssignee: DefaultAssigneeRule;
    actorEmpId: number;
  }): Promise<ProjectComponentEntity> {
    await this.ensureUniqueName(input.projectId, input.name);

    const created = await this.prisma.project_components.create({
      data: {
        project_id: input.projectId,
        name: input.name,
        description: input.description,
        lead_emp_id: input.leadEmpId,
        default_assignee: input.defaultAssignee,
        created_by: input.actorEmpId,
      },
      include: this.includeShape(),
    });

    await this.prisma.activity_logs.create({
      data: {
        entity_type: 'PROJECT',
        entity_id: input.projectId,
        event: 'component_created',
        summary: `Component "${created.name}" created.`,
        details: {
          component_id: created.component_id,
          name: created.name,
          default_assignee: created.default_assignee,
          lead_emp_id: created.lead_emp_id,
        },
        performed_by: input.actorEmpId,
      },
    });

    return this.mapComponent(created as ComponentRow);
  }

  async update(input: {
    componentId: number;
    name?: string;
    description?: string | null;
    leadEmpId?: number | null;
    defaultAssignee?: DefaultAssigneeRule;
    actorEmpId: number;
  }): Promise<ProjectComponentEntity> {
    const existing = await this.prisma.project_components.findFirst({
      where: { component_id: input.componentId, deleted_at: null },
    });
    if (!existing) {
      throw new ProjectComponentNotFoundError(input.componentId);
    }

    if (input.name !== undefined) {
      await this.ensureUniqueName(existing.project_id, input.name, existing.component_id);
    }

    const updated = await this.prisma.project_components.update({
      where: { component_id: input.componentId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.leadEmpId !== undefined ? { lead_emp_id: input.leadEmpId } : {}),
        ...(input.defaultAssignee !== undefined
          ? { default_assignee: input.defaultAssignee }
          : {}),
        updated_by: input.actorEmpId,
      },
      include: this.includeShape(),
    });

    await this.prisma.activity_logs.create({
      data: {
        entity_type: 'PROJECT',
        entity_id: existing.project_id,
        event: 'component_updated',
        summary: `Component "${updated.name}" updated.`,
        details: {
          component_id: updated.component_id,
          name: updated.name,
          default_assignee: updated.default_assignee,
          lead_emp_id: updated.lead_emp_id,
        },
        performed_by: input.actorEmpId,
      },
    });

    return this.mapComponent(updated as ComponentRow);
  }

  async softDelete(componentId: number, actorEmpId: number): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.project_components.findFirst({
        where: { component_id: componentId, deleted_at: null },
      });
      if (!existing) {
        throw new ProjectComponentNotFoundError(componentId);
      }

      await tx.task_components.updateMany({
        where: { component_id: componentId, deleted_at: null },
        data: { deleted_at: now, deleted_by: actorEmpId },
      });

      await tx.project_components.update({
        where: { component_id: componentId },
        data: { deleted_at: now, deleted_by: actorEmpId },
      });

      await tx.activity_logs.create({
        data: {
          entity_type: 'PROJECT',
          entity_id: existing.project_id,
          event: 'component_deleted',
          summary: `Component "${existing.name}" deleted.`,
          details: { component_id: existing.component_id, name: existing.name },
          performed_by: actorEmpId,
        },
      });
    });
  }

  async setTaskComponents(input: {
    taskId: number;
    componentIds: number[];
    actorEmpId: number;
  }): Promise<{
    previous_components: TaskComponentSummary[];
    next_components: TaskComponentSummary[];
  }> {
    return this.prisma.$transaction(async (tx) => {
      const existingLinks = await tx.task_components.findMany({
        where: {
          task_id: input.taskId,
          deleted_at: null,
          project_components: { deleted_at: null },
        },
        include: {
          project_components: { select: { component_id: true, name: true } },
        },
        orderBy: { project_components: { name: 'asc' } },
      });

      const previous_components: TaskComponentSummary[] = existingLinks.map((l) => ({
        component_id: l.project_components.component_id,
        name: l.project_components.name,
      }));

      const prevSet = new Set(previous_components.map((c) => c.component_id));
      const nextSet = new Set(input.componentIds);

      const toRemove = Array.from(prevSet).filter((id) => !nextSet.has(id));
      const toAdd = Array.from(nextSet).filter((id) => !prevSet.has(id));

      if (toRemove.length > 0) {
        await tx.task_components.updateMany({
          where: {
            task_id: input.taskId,
            component_id: { in: toRemove },
            deleted_at: null,
          },
          data: { deleted_at: new Date(), deleted_by: input.actorEmpId },
        });
      }

      if (toAdd.length > 0) {
        await tx.task_components.createMany({
          data: toAdd.map((componentId) => ({
            task_id: input.taskId,
            component_id: componentId,
            created_by: input.actorEmpId,
          })),
        });
      }

      const nextLinks =
        input.componentIds.length > 0
          ? await tx.task_components.findMany({
              where: {
                task_id: input.taskId,
                deleted_at: null,
                project_components: { deleted_at: null },
              },
              include: {
                project_components: { select: { component_id: true, name: true } },
              },
              orderBy: { project_components: { name: 'asc' } },
            })
          : [];

      const next_components: TaskComponentSummary[] = nextLinks.map((l) => ({
        component_id: l.project_components.component_id,
        name: l.project_components.name,
      }));

      const changed =
        toRemove.length > 0 || toAdd.length > 0;
      if (changed) {
        const nextLabel = next_components.map((c) => c.name).join(', ');
        await tx.activity_logs.create({
          data: {
            entity_type: 'TASK',
            entity_id: input.taskId,
            event: 'components_updated',
            summary: nextLabel
              ? `Components set to ${nextLabel}`
              : 'Components cleared',
            details: {
              from: previous_components,
              to: next_components,
            } as any,
            performed_by: input.actorEmpId,
          },
        });
      }

      return { previous_components, next_components };
    });
  }
}
