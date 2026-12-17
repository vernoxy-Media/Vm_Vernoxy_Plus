import { Inject, Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { FileStoragePort, STORAGE_TOKENS } from '../../../storage/public-api';
import {
  EpicChildIssueSummary,
  EpicStatusCategory,
  ProjectEpicDetailEntity,
  ProjectEpicEntity,
  ProjectEpicSummary,
} from '../../domain/entities/project-epic.entity';
import { ProjectEpicValidationError } from '../../domain/errors/task.errors';
import {
  CreateProjectEpicInput,
  ProjectEpicRepositoryPort,
  UpdateProjectEpicInput,
} from '../../domain/ports/project-epic.repository.port';
import { computeEpicRollup } from '../../domain/services/epic-rules';
import { resolveDerivedIssueType } from '../../domain/services/issue-type-rules';

@Injectable()
export class PrismaProjectEpicRepository implements ProjectEpicRepositoryPort {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(STORAGE_TOKENS.FileStoragePort) private readonly storage?: FileStoragePort,
  ) {}

  private signPhotoUrl(raw: string | null | undefined): string | null {
    if (!raw) return null;
    if (this.storage && !raw.startsWith('http') && !raw.startsWith('/')) {
      return this.storage.getSignedUrl(raw);
    }
    return raw;
  }

  private mapEpic(
    row: any,
    tasksForRollup: ReadonlyArray<{ parent_task_id?: number | null; stage: string; story_points?: any }>,
  ): ProjectEpicEntity {
    const rollup = computeEpicRollup(
      tasksForRollup.map((t) => ({
        parent_task_id: t.parent_task_id,
        stage: t.stage,
        story_points: t.story_points != null ? Number(t.story_points) : null,
      })),
    );
    return {
      epic_id: row.epic_id,
      project_id: row.project_id,
      epic_key: row.epic_key,
      name: row.name,
      summary: row.summary ?? null,
      color: row.color || '#6554C0',
      start_date: row.start_date ? row.start_date.toISOString().slice(0, 10) : null,
      due_date: row.due_date ? row.due_date.toISOString().slice(0, 10) : null,
      status_category: (row.status_category || 'todo') as EpicStatusCategory,
      owner_emp_id: row.owner_emp_id ?? null,
      owner_name: row.employees_project_epics_owner_emp_idToemployees?.name ?? null,
      ...rollup,
      created_at: row.created_at,
      updated_at: row.updated_at ?? null,
    };
  }

  async listByProject(projectId: number): Promise<ProjectEpicEntity[]> {
    const epics = await this.prisma.project_epics.findMany({
      where: { project_id: projectId, deleted_at: null },
      include: {
        employees_project_epics_owner_emp_idToemployees: { select: { name: true } },
      },
      orderBy: [{ created_at: 'asc' }, { epic_id: 'asc' }],
    });
    if (!epics.length) return [];

    const epicIds = epics.map((e) => e.epic_id);
    const taskRows = await this.prisma.tasks.findMany({
      where: {
        project_id: projectId,
        deleted_at: null,
        parent_task_id: null,
        epic_id: { in: epicIds },
      },
      select: {
        epic_id: true,
        parent_task_id: true,
        stage: true,
        story_points: true,
      },
    });

    const grouped = new Map<number, typeof taskRows>();
    for (const t of taskRows) {
      if (t.epic_id == null) continue;
      const list = grouped.get(t.epic_id) ?? [];
      list.push(t);
      grouped.set(t.epic_id, list);
    }

    return epics.map((e) => this.mapEpic(e, grouped.get(e.epic_id) ?? []));
  }

  async findById(epicId: number): Promise<ProjectEpicEntity | null> {
    const row = await this.prisma.project_epics.findFirst({
      where: { epic_id: epicId, deleted_at: null },
      include: {
        employees_project_epics_owner_emp_idToemployees: { select: { name: true } },
      },
    });
    if (!row) return null;

    const tasks = await this.prisma.tasks.findMany({
      where: { epic_id: epicId, deleted_at: null, parent_task_id: null },
      select: { parent_task_id: true, stage: true, story_points: true },
    });
    return this.mapEpic(row, tasks);
  }

  async findSummaryById(epicId: number): Promise<ProjectEpicSummary | null> {
    const row = await this.prisma.project_epics.findFirst({
      where: { epic_id: epicId, deleted_at: null },
    });
    if (!row) return null;
    return {
      epic_id: row.epic_id,
      project_id: row.project_id,
      epic_key: row.epic_key,
      name: row.name,
      color: row.color || '#6554C0',
      status_category: (row.status_category || 'todo') as EpicStatusCategory,
      start_date: row.start_date ? row.start_date.toISOString().slice(0, 10) : null,
      due_date: row.due_date ? row.due_date.toISOString().slice(0, 10) : null,
    };
  }

  async getDetail(
    projectId: number,
    epicId: number,
    viewerEmpId: number,
    seesEverything: boolean,
  ): Promise<ProjectEpicDetailEntity | null> {
    const row = await this.prisma.project_epics.findFirst({
      where: { epic_id: epicId, project_id: projectId, deleted_at: null },
      include: {
        employees_project_epics_owner_emp_idToemployees: { select: { name: true } },
      },
    });
    if (!row) return null;

    const allParents = await this.prisma.tasks.findMany({
      where: {
        project_id: projectId,
        epic_id: epicId,
        parent_task_id: null,
        deleted_at: null,
      },
      include: {
        issue_type_lookup: true,
        project_sprints: { select: { sprint_id: true, sprint_name: true } },
        task_assignees: {
          where: { deleted_at: null },
          include: {
            employees_task_assignees_employee_idToemployees: {
              select: { emp_id: true, name: true, profile_picture: true },
            },
          },
        },
      },
      orderBy: [{ created_at: 'desc' }, { task_id: 'desc' }],
    });

    const visibleParents = seesEverything
      ? allParents
      : allParents.filter(
          (t) =>
            t.created_by === viewerEmpId ||
            t.qa_assignee_id === viewerEmpId ||
            t.lead_employee_id === viewerEmpId ||
            t.task_assignees.some((a) => a.employee_id === viewerEmpId),
        );

    const children: EpicChildIssueSummary[] = visibleParents.map((t) => {
      const it = resolveDerivedIssueType({
        parentTaskId: t.parent_task_id,
        issueTypeId: t.issue_type_id,
        lookupCode: t.issue_type_lookup?.code,
        lookupLabel: t.issue_type_lookup?.label,
      });
      return {
        task_id: t.task_id,
        task_code: t.task_code,
        title: t.title,
        priority: t.priority,
        stage: t.stage,
        story_points: t.story_points != null ? Number(t.story_points) : null,
        ...it,
        sprint_id: t.sprint_id ?? null,
        sprint_name: t.project_sprints?.sprint_name ?? null,
        start_date: t.start_date ? t.start_date.toISOString().slice(0, 10) : null,
        due_date: t.due_date ? t.due_date.toISOString().slice(0, 10) : null,
        assignees: t.task_assignees.map((a) => ({
          employee_id: a.employees_task_assignees_employee_idToemployees.emp_id,
          name: a.employees_task_assignees_employee_idToemployees.name,
          avatar_url: this.signPhotoUrl(
            a.employees_task_assignees_employee_idToemployees.profile_picture,
          ),
        })),
      };
    });

    return {
      ...this.mapEpic(row, allParents),
      children,
    };
  }

  async isProjectMemberOrPm(projectId: number, empId: number): Promise<boolean> {
    const project = await this.prisma.projects.findFirst({
      where: { project_id: projectId, deleted_at: null },
      select: { project_manager_id: true },
    });
    if (!project) return false;
    if (project.project_manager_id === empId) return true;
    const member = await this.prisma.project_members.findFirst({
      where: { project_id: projectId, employee_id: empId, deleted_at: null },
      select: { member_id: true },
    });
    return Boolean(member);
  }

  async createEpic(input: CreateProjectEpicInput): Promise<ProjectEpicEntity> {
    const createdId = await this.prisma.$transaction(async (tx) => {
      const project = await tx.projects.findFirst({
        where: { project_id: input.project_id, deleted_at: null },
        select: { project_id: true, project_no: true },
      });
      if (!project) {
        throw new ProjectEpicValidationError(`Project #${input.project_id} not found.`);
      }

      const counterRows: any[] = await tx.$queryRawUnsafe(
        `INSERT INTO entity_counters (entity_type, counter_key, last_number)
         VALUES ('PROJECT_EPIC', $1, 1)
         ON CONFLICT (entity_type, counter_key)
         DO UPDATE SET last_number = entity_counters.last_number + 1
         RETURNING last_number;`,
        String(input.project_id),
      );
      const seq = counterRows[0]?.last_number ?? 1;
      const epicKey = `${project.project_no}-E${seq}`;

      const row = await tx.project_epics.create({
        data: {
          project_id: input.project_id,
          epic_key: epicKey,
          name: input.name,
          summary: input.summary ?? null,
          color: input.color,
          start_date: input.start_date ? new Date(input.start_date) : null,
          due_date: input.due_date ? new Date(input.due_date) : null,
          status_category: input.status_category ?? 'todo',
          owner_emp_id: input.owner_emp_id ?? null,
          created_by: input.actor_emp_id,
        },
      });

      await tx.activity_logs.create({
        data: {
          entity_type: 'PROJECT',
          entity_id: input.project_id,
          event: 'epic_created',
          summary: `Created epic ${epicKey}: ${input.name}`,
          performed_by: input.actor_emp_id,
        },
      });

      return row.epic_id;
    });

    return (await this.findById(createdId))!;
  }

  async updateEpic(epicId: number, input: UpdateProjectEpicInput): Promise<ProjectEpicEntity> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.project_epics.findFirst({
        where: { epic_id: epicId, deleted_at: null },
        select: { project_id: true, epic_key: true, name: true },
      });
      if (!existing) {
        throw new ProjectEpicValidationError(`Epic #${epicId} not found.`);
      }

      const data: any = {
        updated_by: input.actor_emp_id,
        updated_at: new Date(),
      };
      if (input.name !== undefined) data.name = input.name;
      if (input.summary !== undefined) data.summary = input.summary;
      if (input.color !== undefined) data.color = input.color;
      if (input.start_date !== undefined) {
        data.start_date = input.start_date ? new Date(input.start_date) : null;
      }
      if (input.due_date !== undefined) {
        data.due_date = input.due_date ? new Date(input.due_date) : null;
      }
      if (input.status_category !== undefined) data.status_category = input.status_category;
      if (input.owner_emp_id !== undefined) data.owner_emp_id = input.owner_emp_id;

      await tx.project_epics.update({
        where: { epic_id: epicId },
        data,
      });

      await tx.activity_logs.create({
        data: {
          entity_type: 'PROJECT',
          entity_id: existing.project_id,
          event: 'epic_updated',
          summary: `Updated epic ${existing.epic_key}`,
          performed_by: input.actor_emp_id,
        },
      });
    });

    return (await this.findById(epicId))!;
  }

  async deleteEpic(
    projectId: number,
    epicId: number,
    actorEmpId: number,
  ): Promise<{ unlinked_task_ids: number[]; epic_key: string }> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.project_epics.findFirst({
        where: { epic_id: epicId, project_id: projectId, deleted_at: null },
        select: { epic_id: true, epic_key: true, name: true },
      });
      if (!existing) {
        throw new ProjectEpicValidationError(`Epic #${epicId} not found.`);
      }

      const linkedTasks = await tx.tasks.findMany({
        where: { epic_id: epicId, deleted_at: null },
        select: { task_id: true },
      });

      if (linkedTasks.length > 0) {
        await tx.tasks.updateMany({
          where: { epic_id: epicId, deleted_at: null },
          data: {
            epic_id: null,
            updated_by: actorEmpId,
            updated_at: new Date(),
          },
        });

        const note = `Epic removed: ${existing.epic_key} (epic deleted)`;
        await tx.activity_logs.createMany({
          data: linkedTasks.map((t) => ({
            entity_type: 'TASK',
            entity_id: t.task_id,
            event: 'edited',
            summary: note,
            details: { note },
            performed_by: actorEmpId,
          })),
        });
      }

      await tx.project_epics.update({
        where: { epic_id: epicId },
        data: {
          deleted_at: new Date(),
          deleted_by: actorEmpId,
          updated_at: new Date(),
          updated_by: actorEmpId,
        },
      });

      await tx.activity_logs.create({
        data: {
          entity_type: 'PROJECT',
          entity_id: projectId,
          event: 'epic_deleted',
          summary: `Deleted epic ${existing.epic_key}: ${existing.name}`,
          performed_by: actorEmpId,
        },
      });

      return {
        unlinked_task_ids: linkedTasks.map((t) => t.task_id),
        epic_key: existing.epic_key,
      };
    });
  }
}
