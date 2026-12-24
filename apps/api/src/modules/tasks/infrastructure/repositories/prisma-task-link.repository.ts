import { Inject, Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { FileStoragePort, STORAGE_TOKENS } from '../../../storage/public-api';
import {
  TaskLinkDirection,
  TaskLinkGroupEntity,
  TaskLinkItemEntity,
  TaskLinkTypeEntity,
  TaskSearchResultEntity,
} from '../../domain/entities/task-link.entity';
import { TaskLinkConflictError } from '../../domain/errors/task.errors';
import {
  StoredTaskLinkRecord,
  TaskLinkRepositoryPort,
  TaskLinkTaskMeta,
} from '../../domain/ports/task-link.repository.port';
import {
  isSymmetricLinkType,
  resolveLinkDirectionLabel,
} from '../../domain/services/task-link-rules';
import { resolveDerivedIssueType } from '../../domain/services/issue-type-rules';

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

@Injectable()
export class PrismaTaskLinkRepository implements TaskLinkRepositoryPort {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(STORAGE_TOKENS.FileStoragePort)
    private readonly fileStorage?: FileStoragePort,
  ) {}

  private signPhotoUrl(key: string | null | undefined): string | null {
    if (!key) return null;
    if (key.startsWith('http')) return key;
    if (this.fileStorage) {
      try {
        return this.fileStorage.getSignedUrlIfExists(key);
      } catch {
        return key;
      }
    }
    return key;
  }

  async listLinkTypes(): Promise<TaskLinkTypeEntity[]> {
    const rows = await this.prisma.master_lookup.findMany({
      where: {
        lookup_type: 'task_link_type',
        deleted_at: null,
        is_active: true,
      },
      orderBy: [{ sort_order: 'asc' }, { lookup_id: 'asc' }],
    });
    return rows.map((r) => ({
      link_type_id: r.lookup_id,
      code: r.code,
      label: r.label,
      label_inward: r.label_inward ?? null,
      is_symmetric: isSymmetricLinkType({ label: r.label, label_inward: r.label_inward ?? null }),
    }));
  }

  async findLinkTypeById(linkTypeId: number): Promise<TaskLinkTypeEntity | null> {
    const r = await this.prisma.master_lookup.findFirst({
      where: {
        lookup_id: linkTypeId,
        lookup_type: 'task_link_type',
        deleted_at: null,
        is_active: true,
      },
    });
    if (!r) return null;
    return {
      link_type_id: r.lookup_id,
      code: r.code,
      label: r.label,
      label_inward: r.label_inward ?? null,
      is_symmetric: isSymmetricLinkType({ label: r.label, label_inward: r.label_inward ?? null }),
    };
  }

  async findById(taskLinkId: number): Promise<StoredTaskLinkRecord | null> {
    const row = await this.prisma.task_links.findFirst({
      where: { task_link_id: taskLinkId, deleted_at: null },
      include: { master_lookup: true },
    });
    if (!row || !row.master_lookup) return null;
    return {
      task_link_id: row.task_link_id,
      source_task_id: row.source_task_id,
      target_task_id: row.target_task_id,
      link_type_id: row.link_type_id,
      link_type_code: row.master_lookup.code,
      label: row.master_lookup.label,
      label_inward: row.master_lookup.label_inward ?? null,
    };
  }

  async hasDuplicateLink(input: {
    sourceTaskId: number;
    targetTaskId: number;
    linkTypeId: number;
    isSymmetric: boolean;
  }): Promise<boolean> {
    const found = await this.prisma.task_links.findFirst({
      where: {
        deleted_at: null,
        link_type_id: input.linkTypeId,
        OR: input.isSymmetric
          ? [
              { source_task_id: input.sourceTaskId, target_task_id: input.targetTaskId },
              { source_task_id: input.targetTaskId, target_task_id: input.sourceTaskId },
            ]
          : [{ source_task_id: input.sourceTaskId, target_task_id: input.targetTaskId }],
      },
      select: { task_link_id: true },
    });
    return Boolean(found);
  }

  async getTaskMeta(taskId: number): Promise<TaskLinkTaskMeta | null> {
    const row = await this.prisma.tasks.findFirst({
      where: { task_id: taskId, deleted_at: null },
      include: {
        projects: { select: { project_manager_id: true } },
        task_assignees: { where: { deleted_at: null }, select: { employee_id: true } },
        other_tasks: {
          where: { deleted_at: null },
          include: {
            task_assignees: { where: { deleted_at: null }, select: { employee_id: true } },
          },
        },
        tasks: {
          include: {
            projects: { select: { project_manager_id: true } },
          },
        },
      },
    });
    if (!row) return null;

    const projectId = row.project_id ?? row.tasks?.project_id ?? null;
    const pmId =
      row.projects?.project_manager_id ?? row.tasks?.projects?.project_manager_id ?? null;
    const ids = new Set<number>();
    if (row.created_by) ids.add(row.created_by);
    if (row.lead_employee_id) ids.add(row.lead_employee_id);
    if (row.qa_assignee_id) ids.add(row.qa_assignee_id);
    if (pmId) ids.add(pmId);
    for (const a of row.task_assignees) ids.add(a.employee_id);
    for (const st of row.other_tasks) {
      for (const sta of st.task_assignees) ids.add(sta.employee_id);
    }

    return {
      task_id: row.task_id,
      task_code: row.task_code,
      title: row.title,
      project_id: projectId,
      project_manager_id: pmId,
      participant_ids: Array.from(ids),
    };
  }

  async canUserSeeTask(taskId: number, actorEmpId: number, isAdmin: boolean): Promise<boolean> {
    if (isAdmin) {
      const row = await this.prisma.tasks.findFirst({
        where: { task_id: taskId, deleted_at: null },
        select: { task_id: true },
      });
      return Boolean(row);
    }

    const rows = await this.prisma.$queryRawUnsafe<Array<{ ok: number }>>(
      `
      SELECT 1 AS ok
      FROM tasks t
      LEFT JOIN tasks tp ON t.parent_task_id = tp.task_id AND tp.deleted_at IS NULL
      LEFT JOIN projects proj ON proj.project_id = COALESCE(t.project_id, tp.project_id) AND proj.deleted_at IS NULL
      WHERE t.task_id = $1
        AND t.deleted_at IS NULL
        AND (
          (proj.project_id IS NOT NULL AND (
            proj.project_manager_id = $2
            OR EXISTS (
              SELECT 1 FROM project_members pm
              WHERE pm.project_id = proj.project_id
                AND pm.employee_id = $2
                AND pm.deleted_at IS NULL
            )
          ))
          OR EXISTS (
            SELECT 1 FROM task_assignees ta
            WHERE ta.task_id = t.task_id AND ta.employee_id = $2 AND ta.deleted_at IS NULL
          )
          OR EXISTS (
            SELECT 1 FROM tasks st
            JOIN task_assignees sta ON sta.task_id = st.task_id AND sta.deleted_at IS NULL
            WHERE st.parent_task_id = t.task_id AND st.deleted_at IS NULL AND sta.employee_id = $2
          )
          OR t.lead_employee_id = $2
          OR t.qa_assignee_id = $2
          OR (COALESCE(t.project_id, tp.project_id) IS NULL AND t.created_by = $2)
        )
      LIMIT 1
      `,
      taskId,
      actorEmpId,
    );
    return rows.length > 0;
  }

  async listByTaskId(input: {
    taskId: number;
    actorEmpId: number;
    isAdmin: boolean;
  }): Promise<TaskLinkGroupEntity[]> {
    const visibilitySql = input.isAdmin
      ? ''
      : `AND (
          (proj.project_id IS NOT NULL AND (
            proj.project_manager_id = $2
            OR EXISTS (
              SELECT 1 FROM project_members pm
              WHERE pm.project_id = proj.project_id
                AND pm.employee_id = $2
                AND pm.deleted_at IS NULL
            )
          ))
          OR EXISTS (
            SELECT 1 FROM task_assignees ta_v
            WHERE ta_v.task_id = other.task_id AND ta_v.employee_id = $2 AND ta_v.deleted_at IS NULL
          )
          OR EXISTS (
            SELECT 1 FROM tasks st_v
            JOIN task_assignees sta_v ON sta_v.task_id = st_v.task_id AND sta_v.deleted_at IS NULL
            WHERE st_v.parent_task_id = other.task_id AND st_v.deleted_at IS NULL AND sta_v.employee_id = $2
          )
          OR other.lead_employee_id = $2
          OR other.qa_assignee_id = $2
          OR (COALESCE(other.project_id, other_p.project_id) IS NULL AND other.created_by = $2)
        )`;

    const params: any[] = input.isAdmin ? [input.taskId] : [input.taskId, input.actorEmpId];

    const rows = await this.prisma.$queryRawUnsafe<any[]>(
      `
      SELECT
        tl.task_link_id,
        tl.source_task_id,
        tl.target_task_id,
        tl.link_type_id,
        tl.created_at,
        tl.created_by,
        ml.code AS link_type_code,
        ml.label AS label_outward,
        ml.label_inward AS label_inward,
        ml.sort_order AS type_sort_order,
        other.task_id AS linked_task_id,
        other.task_code AS linked_task_code,
        other.title AS linked_title,
        other.stage::text AS linked_stage,
        other.priority::text AS linked_priority,
        other.parent_task_id AS linked_parent_task_id,
        other.issue_type_id AS linked_issue_type_id,
        ml_it.code AS linked_issue_type_code,
        ml_it.label AS linked_issue_type_label,
        COALESCE(other.project_id, other_p.project_id) AS linked_project_id,
        proj.project_no AS linked_project_no,
        proj.project_name AS linked_project_name,
        COALESCE(
          (
            SELECT JSON_AGG(
              JSON_BUILD_OBJECT(
                'employee_id', e.emp_id,
                'name', e.name,
                'profile_picture', e.profile_picture
              ) ORDER BY ta.task_assignee_id ASC
            )
            FROM task_assignees ta
            JOIN employees e ON e.emp_id = ta.employee_id AND e.deleted_at IS NULL
            WHERE ta.task_id = other.task_id AND ta.deleted_at IS NULL
          ),
          '[]'::json
        ) AS linked_assignees
      FROM task_links tl
      JOIN master_lookup ml
        ON ml.lookup_id = tl.link_type_id
        AND ml.deleted_at IS NULL
      JOIN tasks other
        ON other.task_id = CASE WHEN tl.source_task_id = $1 THEN tl.target_task_id ELSE tl.source_task_id END
        AND other.deleted_at IS NULL
      LEFT JOIN tasks other_p
        ON other.parent_task_id = other_p.task_id AND other_p.deleted_at IS NULL
      LEFT JOIN master_lookup ml_it
        ON ml_it.lookup_id = other.issue_type_id AND ml_it.deleted_at IS NULL
      LEFT JOIN projects proj
        ON proj.project_id = COALESCE(other.project_id, other_p.project_id) AND proj.deleted_at IS NULL
      WHERE tl.deleted_at IS NULL
        AND (tl.source_task_id = $1 OR tl.target_task_id = $1)
        ${visibilitySql}
      ORDER BY ml.sort_order ASC, ml.lookup_id ASC, tl.task_link_id ASC
      `,
      ...params,
    );

    const groupsMap = new Map<string, TaskLinkGroupEntity>();
    for (const r of rows) {
      const isOutward = r.source_task_id === input.taskId;
      const symmetric = isSymmetricLinkType({
        label: r.label_outward,
        label_inward: r.label_inward ?? null,
      });
      const direction: TaskLinkDirection = symmetric
        ? 'outward'
        : isOutward
          ? 'outward'
          : 'inward';
      const label = resolveLinkDirectionLabel(
        { label: r.label_outward, label_inward: r.label_inward ?? null },
        isOutward,
      );

      const groupKey = `${r.link_type_id}:${direction}:${label}`;
      let group = groupsMap.get(groupKey);
      if (!group) {
        group = {
          label,
          link_type_id: r.link_type_id,
          link_type_code: r.link_type_code,
          direction,
          links: [],
        };
        groupsMap.set(groupKey, group);
      }

      const item: TaskLinkItemEntity = {
        task_link_id: r.task_link_id,
        link_type_id: r.link_type_id,
        link_type_code: r.link_type_code,
        direction,
        label,
        linked_task: {
          task_id: r.linked_task_id,
          task_code: r.linked_task_code,
          title: r.linked_title,
          stage: r.linked_stage,
          priority: r.linked_priority,
          ...resolveDerivedIssueType({
            parentTaskId: r.linked_parent_task_id ?? null,
            issueTypeId: r.linked_issue_type_id ?? null,
            lookupCode: r.linked_issue_type_code ?? null,
            lookupLabel: r.linked_issue_type_label ?? null,
          }),
          project_id: r.linked_project_id ?? null,
          project_no: r.linked_project_no ?? null,
          project_name: r.linked_project_name ?? null,
          assignees: (Array.isArray(r.linked_assignees) ? r.linked_assignees : []).map(
            (a: any) => ({
              employee_id: a.employee_id,
              name: a.name,
              avatar_url: this.signPhotoUrl(a.profile_picture),
            }),
          ),
        },
        created_at: new Date(r.created_at),
        created_by: r.created_by ?? null,
      };
      group.links.push(item);
    }

    return Array.from(groupsMap.values());
  }

  async createLink(input: {
    sourceTaskId: number;
    targetTaskId: number;
    linkTypeId: number;
    actorEmpId: number;
    sourceHistoryNote: string;
    targetHistoryNote: string;
  }): Promise<number> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.task_links.create({
          data: {
            source_task_id: input.sourceTaskId,
            target_task_id: input.targetTaskId,
            link_type_id: input.linkTypeId,
            created_by: input.actorEmpId,
          },
          select: { task_link_id: true },
        });

        await tx.activity_logs.createMany({
          data: [
            {
              entity_type: 'TASK',
              entity_id: input.sourceTaskId,
              event: 'task_linked',
              summary: input.sourceHistoryNote,
              details: { note: input.sourceHistoryNote, task_link_id: created.task_link_id },
              performed_by: input.actorEmpId,
            },
            {
              entity_type: 'TASK',
              entity_id: input.targetTaskId,
              event: 'task_linked',
              summary: input.targetHistoryNote,
              details: { note: input.targetHistoryNote, task_link_id: created.task_link_id },
              performed_by: input.actorEmpId,
            },
          ],
        });

        return created.task_link_id;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new TaskLinkConflictError('This issue link already exists');
      }
      throw err;
    }
  }

  async softDeleteLink(input: {
    taskLinkId: number;
    sourceTaskId: number;
    targetTaskId: number;
    actorEmpId: number;
    sourceHistoryNote: string;
    targetHistoryNote: string;
  }): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.task_links.updateMany({
        where: { task_link_id: input.taskLinkId, deleted_at: null },
        data: {
          deleted_at: new Date(),
          deleted_by: input.actorEmpId,
          updated_by: input.actorEmpId,
        },
      });

      await tx.activity_logs.createMany({
        data: [
          {
            entity_type: 'TASK',
            entity_id: input.sourceTaskId,
            event: 'task_unlinked',
            summary: input.sourceHistoryNote,
            details: { note: input.sourceHistoryNote, task_link_id: input.taskLinkId },
            performed_by: input.actorEmpId,
          },
          {
            entity_type: 'TASK',
            entity_id: input.targetTaskId,
            event: 'task_unlinked',
            summary: input.targetHistoryNote,
            details: { note: input.targetHistoryNote, task_link_id: input.taskLinkId },
            performed_by: input.actorEmpId,
          },
        ],
      });
    });
  }

  async searchVisibleTasks(input: {
    query: string;
    projectId?: number | null;
    excludeId?: number | null;
    actorEmpId: number;
    isAdmin: boolean;
    limit?: number;
  }): Promise<TaskSearchResultEntity[]> {
    const params: any[] = [];
    let pIdx = 1;
    let whereClause = 't.deleted_at IS NULL';

    if (input.excludeId) {
      whereClause += ` AND t.task_id <> $${pIdx++}`;
      params.push(input.excludeId);
    }

    if (input.projectId) {
      whereClause += ` AND COALESCE(t.project_id, tp.project_id) = $${pIdx++}`;
      params.push(input.projectId);
    }

    if (input.query) {
      const likeParam = `%${input.query}%`;
      whereClause += ` AND (t.task_code ILIKE $${pIdx} OR t.legacy_task_code ILIKE $${pIdx} OR t.title ILIKE $${pIdx} OR EXISTS (SELECT 1 FROM task_key_history tkh WHERE tkh.task_id = t.task_id AND tkh.old_task_code ILIKE $${pIdx}))`;
      params.push(likeParam);
      pIdx++;
    }

    if (!input.isAdmin) {
      whereClause += ` AND (
        (proj.project_id IS NOT NULL AND (
          proj.project_manager_id = $${pIdx}
          OR (
            EXISTS (
              SELECT 1 FROM project_members pm
              WHERE pm.project_id = proj.project_id
                AND pm.employee_id = $${pIdx}
                AND pm.deleted_at IS NULL
            )
            AND (
              EXISTS (
                SELECT 1 FROM task_assignees ta_v
                WHERE ta_v.task_id = t.task_id AND ta_v.employee_id = $${pIdx} AND ta_v.deleted_at IS NULL
              )
              OR EXISTS (
                SELECT 1 FROM tasks st_v
                JOIN task_assignees sta_v ON sta_v.task_id = st_v.task_id AND sta_v.deleted_at IS NULL
                WHERE st_v.parent_task_id = t.task_id AND st_v.deleted_at IS NULL AND sta_v.employee_id = $${pIdx}
              )
              OR t.lead_employee_id = $${pIdx}
              OR t.qa_assignee_id = $${pIdx}
              OR (t.source = 'quick' AND t.created_by = $${pIdx})
              OR EXISTS (
                SELECT 1 FROM task_watchers tw_v
                WHERE tw_v.task_id = t.task_id AND tw_v.employee_id = $${pIdx} AND tw_v.deleted_at IS NULL
              )
            )
          )
        ))
        OR (COALESCE(t.project_id, tp.project_id) IS NULL AND (
          t.created_by = $${pIdx}
          OR EXISTS (
            SELECT 1 FROM task_assignees ta_p
            WHERE ta_p.task_id = t.task_id AND ta_p.employee_id = $${pIdx} AND ta_p.deleted_at IS NULL
          )
          OR EXISTS (
            SELECT 1 FROM tasks st_p
            JOIN task_assignees sta_p ON sta_p.task_id = st_p.task_id AND sta_p.deleted_at IS NULL
            WHERE st_p.parent_task_id = t.task_id AND st_p.deleted_at IS NULL AND sta_p.employee_id = $${pIdx}
          )
          OR t.lead_employee_id = $${pIdx}
          OR EXISTS (
            SELECT 1 FROM task_watchers tw_p
            WHERE tw_p.task_id = t.task_id AND tw_p.employee_id = $${pIdx} AND tw_p.deleted_at IS NULL
          )
        ))
      )`;
      params.push(input.actorEmpId);
      pIdx++;
    }

    const limitVal = Math.min(Math.max(1, Number(input.limit) || 20), 20);
    params.push(limitVal);

    const rows = await this.prisma.$queryRawUnsafe<any[]>(
      `
      SELECT
        t.task_id,
        t.task_code,
        t.title,
        t.stage::text AS stage,
        t.priority::text AS priority,
        t.parent_task_id,
        t.issue_type_id,
        ml_it.code AS issue_type_code,
        ml_it.label AS issue_type_label,
        COALESCE(t.project_id, tp.project_id) AS project_id,
        proj.project_no,
        proj.project_name
      FROM tasks t
      LEFT JOIN tasks tp ON t.parent_task_id = tp.task_id AND tp.deleted_at IS NULL
      LEFT JOIN master_lookup ml_it ON ml_it.lookup_id = t.issue_type_id AND ml_it.deleted_at IS NULL
      LEFT JOIN projects proj ON proj.project_id = COALESCE(t.project_id, tp.project_id) AND proj.deleted_at IS NULL
      WHERE ${whereClause}
      ORDER BY t.created_at DESC, t.task_id DESC
      LIMIT $${pIdx}
      `,
      ...params,
    );

    return rows.map((r) => ({
      task_id: r.task_id,
      task_code: r.task_code,
      title: r.title,
      stage: r.stage,
      priority: r.priority,
      ...resolveDerivedIssueType({
        parentTaskId: r.parent_task_id ?? null,
        issueTypeId: r.issue_type_id ?? null,
        lookupCode: r.issue_type_code ?? null,
        lookupLabel: r.issue_type_label ?? null,
      }),
      project_id: r.project_id ?? null,
      project_no: r.project_no ?? null,
      project_name: r.project_name ?? null,
    }));
  }

  async getEmployeeName(empId: number): Promise<string | null> {
    const row = await this.prisma.employees.findFirst({
      where: { emp_id: empId, deleted_at: null },
      select: { name: true },
    });
    return row?.name ?? null;
  }
}
