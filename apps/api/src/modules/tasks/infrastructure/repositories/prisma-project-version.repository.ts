import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import {
  ProjectVersionEntity,
  ProjectVersionStatus,
  ReleaseNoteIssueItem,
} from '../../domain/entities/project-version.entity';
import {
  ProjectVersionConflictError,
  ProjectVersionNotFoundError,
} from '../../domain/errors/task.errors';
import { ProjectVersionRepositoryPort } from '../../domain/ports/project-version.repository.port';
import {
  computeIsVersionOverdue,
  computeVersionProgress,
} from '../../domain/services/project-version-rules';

type VersionRow = {
  version_id: number;
  project_id: number;
  name: string;
  description: string | null;
  start_date: Date | null;
  release_date: Date | null;
  status: string;
  released_at: Date | null;
  released_by: number | null;
  created_at: Date;
  updated_at: Date | null;
  employees_project_versions_released_byToemployees: { name: string } | null;
  tasks: Array<{
    parent_task_id: number | null;
    stage: string;
    story_points: Prisma.Decimal | number | null;
  }>;
};

@Injectable()
export class PrismaProjectVersionRepository
  implements ProjectVersionRepositoryPort
{
  constructor(private readonly prisma: PrismaService) {}

  private mapVersion(row: VersionRow): ProjectVersionEntity {
    const todayIso = new Date().toISOString().slice(0, 10);
    const status = (
      row.status === 'released' || row.status === 'archived'
        ? row.status
        : 'unreleased'
    ) as ProjectVersionStatus;
    const releaseDate = row.release_date
      ? row.release_date.toISOString().slice(0, 10)
      : null;

    const progress = computeVersionProgress(
      row.tasks.map((t) => ({
        parent_task_id: t.parent_task_id,
        stage: String(t.stage),
        story_points:
          t.story_points !== null && t.story_points !== undefined
            ? Number(t.story_points)
            : null,
      })),
    );

    return {
      version_id: row.version_id,
      project_id: row.project_id,
      name: row.name,
      description: row.description ?? null,
      start_date: row.start_date
        ? row.start_date.toISOString().slice(0, 10)
        : null,
      release_date: releaseDate,
      status,
      released_at: row.released_at ? row.released_at.toISOString() : null,
      released_by: row.released_by ?? null,
      released_by_name:
        row.employees_project_versions_released_byToemployees?.name ?? null,
      is_overdue: computeIsVersionOverdue(status, releaseDate, todayIso),
      progress,
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at ? row.updated_at.toISOString() : null,
    };
  }

  private includeShape() {
    return {
      employees_project_versions_released_byToemployees: {
        select: { name: true },
      },
      tasks: {
        where: { deleted_at: null, parent_task_id: null },
        select: {
          parent_task_id: true,
          stage: true,
          story_points: true,
        },
      },
    } as const;
  }

  private handleUniqueError(err: unknown, name: string): never {
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code === 'P2002'
    ) {
      throw new ProjectVersionConflictError(
        `A version named "${name}" already exists in this project.`,
      );
    }
    throw err;
  }

  async listByProject(projectId: number): Promise<ProjectVersionEntity[]> {
    const rows = await this.prisma.project_versions.findMany({
      where: { project_id: projectId, deleted_at: null },
      include: this.includeShape(),
      orderBy: [
        { status: 'desc' }, // unreleased before released before archived roughly; sorted in JS cleanly below
        { release_date: 'asc' },
        { created_at: 'desc' },
      ],
    });

    const mapped = rows.map((r) => this.mapVersion(r));
    const rankOrder: Record<ProjectVersionStatus, number> = {
      unreleased: 0,
      released: 1,
      archived: 2,
    };
    mapped.sort((a, b) => {
      if (rankOrder[a.status] !== rankOrder[b.status]) {
        return rankOrder[a.status] - rankOrder[b.status];
      }
      if (a.release_date && b.release_date) {
        return a.status === 'released'
          ? b.release_date.localeCompare(a.release_date)
          : a.release_date.localeCompare(b.release_date);
      }
      if (a.release_date) return -1;
      if (b.release_date) return 1;
      return b.version_id - a.version_id;
    });
    return mapped;
  }

  async findById(versionId: number): Promise<ProjectVersionEntity | null> {
    const row = await this.prisma.project_versions.findFirst({
      where: { version_id: versionId, deleted_at: null },
      include: this.includeShape(),
    });
    return row ? this.mapVersion(row) : null;
  }

  async create(input: {
    projectId: number;
    name: string;
    description: string | null;
    startDate: string | null;
    releaseDate: string | null;
    actorEmpId: number;
  }): Promise<ProjectVersionEntity> {
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const row = await tx.project_versions.create({
          data: {
            project_id: input.projectId,
            name: input.name,
            description: input.description,
            start_date: input.startDate ? new Date(`${input.startDate}T00:00:00.000Z`) : null,
            release_date: input.releaseDate ? new Date(`${input.releaseDate}T00:00:00.000Z`) : null,
            status: 'unreleased',
            created_by: input.actorEmpId,
          },
          include: this.includeShape(),
        });
        await tx.activity_logs.create({
          data: {
            entity_type: 'PROJECT',
            entity_id: input.projectId,
            event: 'version_created',
            summary: `Created version ${input.name}`,
            performed_by: input.actorEmpId,
          },
        });
        return row;
      });
      return this.mapVersion(created);
    } catch (err) {
      this.handleUniqueError(err, input.name);
    }
  }

  async update(input: {
    versionId: number;
    name?: string;
    description?: string | null;
    startDate?: string | null;
    releaseDate?: string | null;
    status?: ProjectVersionStatus;
    actorEmpId: number;
  }): Promise<ProjectVersionEntity> {
    const data: Prisma.project_versionsUncheckedUpdateInput = {
      updated_at: new Date(),
      updated_by: input.actorEmpId,
      row_version: { increment: 1 },
    };
    if (input.name !== undefined) data.name = input.name;
    if (input.description !== undefined) data.description = input.description;
    if (input.startDate !== undefined) {
      data.start_date = input.startDate
        ? new Date(`${input.startDate}T00:00:00.000Z`)
        : null;
    }
    if (input.releaseDate !== undefined) {
      data.release_date = input.releaseDate
        ? new Date(`${input.releaseDate}T00:00:00.000Z`)
        : null;
    }
    if (input.status !== undefined) {
      data.status = input.status;
      if (input.status === 'released') {
        data.released_at = new Date();
        data.released_by = input.actorEmpId;
      } else if (input.status === 'unreleased') {
        data.released_at = null;
        data.released_by = null;
      }
    }

    try {
      const updated = await this.prisma.project_versions.updateMany({
        where: { version_id: input.versionId, deleted_at: null },
        data,
      });
      if (updated.count === 0) {
        throw new ProjectVersionNotFoundError(input.versionId);
      }
      const fresh = await this.findById(input.versionId);
      if (!fresh) throw new ProjectVersionNotFoundError(input.versionId);
      return fresh;
    } catch (err) {
      this.handleUniqueError(err, input.name ?? '');
    }
  }

  async releaseVersion(input: {
    versionId: number;
    releaseDate?: string | null;
    moveUnresolvedToVersionId?: number | null;
    actorEmpId: number;
  }): Promise<{
    version: ProjectVersionEntity;
    moved_count: number;
    moved_task_ids: number[];
  }> {
    const now = new Date();
    const { projectId, movedTaskIds } = await this.prisma.$transaction(
      async (tx) => {
        const current = await tx.project_versions.findFirst({
          where: { version_id: input.versionId, deleted_at: null },
        });
        if (!current) throw new ProjectVersionNotFoundError(input.versionId);

        let movedIds: number[] = [];
        if (input.moveUnresolvedToVersionId) {
          const target = await tx.project_versions.findFirst({
            where: {
              version_id: input.moveUnresolvedToVersionId,
              deleted_at: null,
            },
            select: { name: true },
          });
          const unresolvedTasks = await tx.tasks.findMany({
            where: {
              fix_version_id: input.versionId,
              parent_task_id: null,
              deleted_at: null,
              stage: { not: 'completed' },
            },
            select: { task_id: true },
          });
          movedIds = unresolvedTasks.map((t) => t.task_id);
          if (movedIds.length > 0) {
            await tx.tasks.updateMany({
              where: { task_id: { in: movedIds }, deleted_at: null },
              data: {
                fix_version_id: input.moveUnresolvedToVersionId,
                updated_at: now,
                updated_by: input.actorEmpId,
              },
            });
            await tx.activity_logs.createMany({
              data: movedIds.map((tid) => ({
                entity_type: 'TASK',
                entity_id: tid,
                event: 'edited',
                summary: `Fix version moved from ${current.name} to ${target?.name ?? input.moveUnresolvedToVersionId} upon release`,
                details: {
                  fix_version_id: input.moveUnresolvedToVersionId,
                  from_version_id: input.versionId,
                },
                performed_by: input.actorEmpId,
              })),
            });
          }
        }

        await tx.project_versions.update({
          where: { version_id: input.versionId },
          data: {
            status: 'released',
            released_at: now,
            released_by: input.actorEmpId,
            updated_at: now,
            updated_by: input.actorEmpId,
            row_version: { increment: 1 },
            ...(input.releaseDate !== undefined
              ? {
                  release_date: input.releaseDate
                    ? new Date(`${input.releaseDate}T00:00:00.000Z`)
                    : null,
                }
              : current.release_date === null
                ? { release_date: new Date(now.toISOString().slice(0, 10) + 'T00:00:00.000Z') }
                : {}),
          },
        });

        await tx.activity_logs.create({
          data: {
            entity_type: 'PROJECT',
            entity_id: current.project_id,
            event: 'version_released',
            summary: `Released version ${current.name}`,
            details: {
              version_id: input.versionId,
              moved_unresolved_count: movedIds.length,
              move_to_version_id: input.moveUnresolvedToVersionId ?? null,
            },
            performed_by: input.actorEmpId,
          },
        });

        return { projectId: current.project_id, movedTaskIds: movedIds };
      },
    );

    const version = await this.findById(input.versionId);
    if (!version) throw new ProjectVersionNotFoundError(input.versionId);
    void projectId;
    return {
      version,
      moved_count: movedTaskIds.length,
      moved_task_ids: movedTaskIds,
    };
  }

  async softDelete(versionId: number, actorEmpId: number): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.project_versions.findFirst({
        where: { version_id: versionId, deleted_at: null },
      });
      if (!current) throw new ProjectVersionNotFoundError(versionId);

      // Clear fix_version_id on tasks (including completed tasks; allowed by fn_tasks_integrity)
      await tx.tasks.updateMany({
        where: { fix_version_id: versionId, deleted_at: null },
        data: {
          fix_version_id: null,
          updated_at: now,
          updated_by: actorEmpId,
        },
      });

      await tx.project_versions.update({
        where: { version_id: versionId },
        data: {
          deleted_at: now,
          deleted_by: actorEmpId,
          updated_at: now,
          updated_by: actorEmpId,
        },
      });

      await tx.activity_logs.create({
        data: {
          entity_type: 'PROJECT',
          entity_id: current.project_id,
          event: 'version_deleted',
          summary: `Deleted version ${current.name}`,
          performed_by: actorEmpId,
        },
      });
    });
  }

  async listReleaseNotesIssues(
    versionId: number,
  ): Promise<ReleaseNoteIssueItem[]> {
    const rows = await this.prisma.tasks.findMany({
      where: {
        fix_version_id: versionId,
        parent_task_id: null,
        deleted_at: null,
      },
      select: {
        task_id: true,
        task_code: true,
        title: true,
        stage: true,
        priority: true,
        story_points: true,
        issue_type_lookup: {
          select: { code: true, label: true },
        },
        project_epics: {
          select: { epic_key: true, name: true, deleted_at: true },
        },
        task_assignees: {
          where: { deleted_at: null },
          select: {
            employees_task_assignees_employee_idToemployees: {
              select: { emp_id: true, name: true },
            },
          },
          orderBy: { task_assignee_id: 'asc' },
        },
      },
      orderBy: [{ task_id: 'asc' }],
    });

    return rows.map((r) => ({
      task_id: r.task_id,
      task_code: r.task_code,
      title: r.title,
      stage: String(r.stage),
      priority: String(r.priority),
      issue_type_code: (r.issue_type_lookup?.code ?? 'task').toLowerCase(),
      issue_type_label: r.issue_type_lookup?.label ?? 'Task',
      story_points:
        r.story_points !== null && r.story_points !== undefined
          ? Number(r.story_points)
          : null,
      assignees: r.task_assignees.map((a) => ({
        emp_id: a.employees_task_assignees_employee_idToemployees.emp_id,
        name: a.employees_task_assignees_employee_idToemployees.name,
      })),
      epic_key:
        r.project_epics && r.project_epics.deleted_at === null
          ? r.project_epics.epic_key
          : null,
      epic_name:
        r.project_epics && r.project_epics.deleted_at === null
          ? r.project_epics.name
          : null,
    }));
  }

  async setTaskFixVersion(input: {
    taskId: number;
    fixVersionId: number | null;
    actorEmpId: number;
  }): Promise<{
    previous_version_id: number | null;
    previous_version_name: string | null;
    next_version_id: number | null;
    next_version_name: string | null;
  }> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.tasks.findFirst({
        where: { task_id: input.taskId, deleted_at: null },
        select: {
          fix_version_id: true,
          project_versions: { select: { name: true, deleted_at: true } },
        },
      });
      const prevId = current?.fix_version_id ?? null;
      const prevName =
        current?.project_versions && current.project_versions.deleted_at === null
          ? current.project_versions.name
          : null;

      let nextName: string | null = null;
      if (input.fixVersionId !== null) {
        const nextVer = await tx.project_versions.findFirst({
          where: { version_id: input.fixVersionId, deleted_at: null },
          select: { name: true },
        });
        nextName = nextVer?.name ?? null;
      }

      if (prevId === input.fixVersionId) {
        return {
          previous_version_id: prevId,
          previous_version_name: prevName,
          next_version_id: input.fixVersionId,
          next_version_name: nextName,
        };
      }

      await tx.tasks.update({
        where: { task_id: input.taskId },
        data: {
          fix_version_id: input.fixVersionId,
          updated_at: new Date(),
          updated_by: input.actorEmpId,
        },
      });

      const summary =
        prevName && nextName
          ? `Fix version changed from "${prevName}" to "${nextName}"`
          : nextName
            ? `Fix version set to "${nextName}"`
            : `Fix version "${prevName ?? prevId}" cleared`;

      await tx.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: input.taskId,
          event: 'edited',
          summary,
          details: {
            from_fix_version_id: prevId,
            to_fix_version_id: input.fixVersionId,
          },
          performed_by: input.actorEmpId,
        },
      });

      return {
        previous_version_id: prevId,
        previous_version_name: prevName,
        next_version_id: input.fixVersionId,
        next_version_name: nextName,
      };
    });
  }
}
