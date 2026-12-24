import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import {
  IssueFilterOptions,
  IssueSearchAssignee,
  IssueSearchCriteria,
  IssueSearchItem,
  IssueSearchLabel,
  IssueSearchPage,
  IssueSearchQuery,
  IssueSearchSortBy,
  IssueSearchSortDir,
} from '../../domain/entities/issue-search.entity';
import { IssueSearchRepositoryPort } from '../../domain/ports/issue-search.repository.port';

interface RawIssueRow {
  task_id: number;
  task_code: string;
  title: string;
  stage: string;
  priority: string;
  issue_type_id: number | null;
  issue_type_code: string;
  issue_type_label: string;
  parent_task_id: number | null;
  project_id: number | null;
  project_no: string | null;
  project_name: string | null;
  epic_id: number | null;
  epic_key: string | null;
  epic_name: string | null;
  epic_color: string | null;
  sprint_id: number | null;
  sprint_name: string | null;
  fix_version_id: number | null;
  fix_version_name: string | null;
  due_date: Date | null;
  created_at: Date;
  updated_at: Date | null;
  story_points: Prisma.Decimal | number | null;
  reporter_id: number | null;
  reporter_name: string | null;
  qa_assignee_id: number | null;
  qa_assignee_name: string | null;
}

function escapeLike(raw: string): string {
  return raw.replace(/[\\%_]/g, (m) => `\\${m}`);
}

function resolveOrderBy(
  sortBy: IssueSearchSortBy = 'updated_at',
  sortDir: IssueSearchSortDir = 'desc',
): Prisma.Sql {
  const asc = sortDir === 'asc';
  switch (sortBy) {
    case 'created_at':
      return asc
        ? Prisma.sql`t.created_at ASC, t.task_id ASC`
        : Prisma.sql`t.created_at DESC, t.task_id DESC`;
    case 'due_date':
      return asc
        ? Prisma.sql`t.due_date ASC NULLS LAST, t.task_id DESC`
        : Prisma.sql`t.due_date DESC NULLS LAST, t.task_id DESC`;
    case 'priority':
      return asc
        ? Prisma.sql`CASE t.priority WHEN 'critical' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 1 ELSE 0 END ASC, t.task_id DESC`
        : Prisma.sql`CASE t.priority WHEN 'critical' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 1 ELSE 0 END DESC, t.task_id DESC`;
    case 'task_code':
      return asc
        // Key order as in Jira: by the key's prefix, then by its number (PWA-2 before PWA-10).
        ? Prisma.sql`regexp_replace(t.task_code, '[0-9]+$', '') ASC, NULLIF(substring(t.task_code from '([0-9]+)$'), '')::bigint ASC, t.task_id DESC`
        : Prisma.sql`regexp_replace(t.task_code, '[0-9]+$', '') DESC, NULLIF(substring(t.task_code from '([0-9]+)$'), '')::bigint DESC, t.task_id DESC`;
    case 'title':
      return asc
        ? Prisma.sql`LOWER(t.title) ASC, t.task_id DESC`
        : Prisma.sql`LOWER(t.title) DESC, t.task_id DESC`;
    case 'stage':
      return asc
        ? Prisma.sql`CASE t.stage WHEN 'assigned' THEN 1 WHEN 'in_progress' THEN 2 WHEN 'in_qa' THEN 3 WHEN 'hold' THEN 4 WHEN 'requested' THEN 5 WHEN 'completed' THEN 6 ELSE 7 END ASC, t.task_id DESC`
        : Prisma.sql`CASE t.stage WHEN 'assigned' THEN 1 WHEN 'in_progress' THEN 2 WHEN 'in_qa' THEN 3 WHEN 'hold' THEN 4 WHEN 'requested' THEN 5 WHEN 'completed' THEN 6 ELSE 7 END DESC, t.task_id DESC`;
    case 'updated_at':
    default:
      return asc
        ? Prisma.sql`COALESCE(t.updated_at, t.created_at) ASC, t.task_id ASC`
        : Prisma.sql`COALESCE(t.updated_at, t.created_at) DESC, t.task_id DESC`;
  }
}

@Injectable()
export class PrismaIssueSearchRepository implements IssueSearchRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  private buildWhereClause(
    criteria: IssueSearchCriteria,
    actorEmpId: number,
    isAdmin: boolean,
  ): Prisma.Sql {
    const clauses: Prisma.Sql[] = [
      Prisma.sql`t.deleted_at IS NULL`,
      Prisma.sql`(t.project_id IS NULL OR p.deleted_at IS NULL)`,
    ];

    if (!isAdmin) {
      clauses.push(Prisma.sql`(
        (t.project_id IS NOT NULL AND p.project_manager_id = ${actorEmpId})
        OR (
          (
            t.project_id IS NULL
            OR EXISTS (
              SELECT 1 FROM project_members pm
              WHERE pm.project_id = t.project_id
                AND pm.employee_id = ${actorEmpId}
                AND pm.deleted_at IS NULL
            )
          )
          AND (
            t.created_by = ${actorEmpId}
            OR t.lead_employee_id = ${actorEmpId}
            OR t.qa_assignee_id = ${actorEmpId}
            OR EXISTS (
              SELECT 1 FROM task_assignees ta
              WHERE ta.task_id = t.task_id
                AND ta.employee_id = ${actorEmpId}
                AND ta.deleted_at IS NULL
            )
            OR EXISTS (
              SELECT 1 FROM task_watchers tw
              WHERE tw.task_id = t.task_id
                AND tw.employee_id = ${actorEmpId}
                AND tw.deleted_at IS NULL
            )
            OR EXISTS (
              SELECT 1 FROM tasks st
              INNER JOIN task_assignees sta ON sta.task_id = st.task_id
              WHERE st.parent_task_id = t.task_id
                AND st.deleted_at IS NULL
                AND sta.deleted_at IS NULL
                AND sta.employee_id = ${actorEmpId}
            )
          )
        )
      )`);
    }

    if (criteria.project_id !== undefined) {
      clauses.push(Prisma.sql`t.project_id = ${criteria.project_id}`);
    }
    if (criteria.issue_type !== undefined) {
      clauses.push(
        Prisma.sql`LOWER(COALESCE(ml_it.code, CASE WHEN t.parent_task_id IS NOT NULL THEN 'subtask' ELSE 'task' END)) = ${criteria.issue_type}`,
      );
    }
    if (criteria.stage !== undefined) {
      clauses.push(Prisma.sql`t.stage = ${criteria.stage}::task_stage`);
    }
    if (criteria.assignee_id !== undefined) {
      clauses.push(Prisma.sql`EXISTS (
        SELECT 1 FROM task_assignees ta_f
        WHERE ta_f.task_id = t.task_id
          AND ta_f.employee_id = ${criteria.assignee_id}
          AND ta_f.deleted_at IS NULL
      )`);
    }
    if (criteria.reporter_id !== undefined) {
      clauses.push(Prisma.sql`t.created_by = ${criteria.reporter_id}`);
    }
    if (criteria.qa_assignee_id !== undefined) {
      clauses.push(Prisma.sql`t.qa_assignee_id = ${criteria.qa_assignee_id}`);
    }
    if (criteria.label !== undefined) {
      clauses.push(Prisma.sql`EXISTS (
        SELECT 1 FROM task_label_assignments tla
        INNER JOIN project_labels pl ON pl.label_id = tla.label_id
        WHERE tla.task_id = t.task_id
          AND tla.deleted_at IS NULL
          AND pl.deleted_at IS NULL
          AND LOWER(pl.name) = LOWER(${criteria.label})
      )`);
    }
    if (criteria.epic_id !== undefined) {
      clauses.push(Prisma.sql`t.epic_id = ${criteria.epic_id}`);
    }
    if (criteria.sprint_id !== undefined) {
      clauses.push(Prisma.sql`t.sprint_id = ${criteria.sprint_id}`);
    }
    if (criteria.fix_version_id !== undefined) {
      clauses.push(Prisma.sql`t.fix_version_id = ${criteria.fix_version_id}`);
    }
    if (criteria.component_id !== undefined) {
      clauses.push(Prisma.sql`EXISTS (
        SELECT 1 FROM task_components tc_f
        INNER JOIN project_components pc_f ON pc_f.component_id = tc_f.component_id
        WHERE tc_f.task_id = t.task_id
          AND tc_f.deleted_at IS NULL
          AND pc_f.deleted_at IS NULL
          AND tc_f.component_id = ${criteria.component_id}
      )`);
    }
    if (criteria.priority !== undefined) {
      clauses.push(Prisma.sql`t.priority = ${criteria.priority}::task_priority`);
    }
    if (criteria.due_from !== undefined) {
      clauses.push(Prisma.sql`t.due_date >= ${criteria.due_from}::date`);
    }
    if (criteria.due_to !== undefined) {
      clauses.push(Prisma.sql`t.due_date <= ${criteria.due_to}::date`);
    }
    if (criteria.created_from !== undefined) {
      clauses.push(
        Prisma.sql`(t.created_at AT TIME ZONE 'UTC')::date >= ${criteria.created_from}::date`,
      );
    }
    if (criteria.created_to !== undefined) {
      clauses.push(
        Prisma.sql`(t.created_at AT TIME ZONE 'UTC')::date <= ${criteria.created_to}::date`,
      );
    }
    if (criteria.updated_from !== undefined) {
      clauses.push(
        Prisma.sql`(COALESCE(t.updated_at, t.created_at) AT TIME ZONE 'UTC')::date >= ${criteria.updated_from}::date`,
      );
    }
    if (criteria.updated_to !== undefined) {
      clauses.push(
        Prisma.sql`(COALESCE(t.updated_at, t.created_at) AT TIME ZONE 'UTC')::date <= ${criteria.updated_to}::date`,
      );
    }
    if (criteria.watching) {
      clauses.push(Prisma.sql`EXISTS (
        SELECT 1 FROM task_watchers tw_f
        WHERE tw_f.task_id = t.task_id
          AND tw_f.employee_id = ${actorEmpId}
          AND tw_f.deleted_at IS NULL
      )`);
    }
    if (criteria.q !== undefined) {
      const pattern = `%${escapeLike(criteria.q)}%`;
      clauses.push(Prisma.sql`(
        t.task_code ILIKE ${pattern} ESCAPE '\\'
        OR COALESCE(t.legacy_task_code, '') ILIKE ${pattern} ESCAPE '\\'
        OR EXISTS (
          SELECT 1 FROM task_key_history tkh
          WHERE tkh.task_id = t.task_id
            AND tkh.old_task_code ILIKE ${pattern} ESCAPE '\\'
        )
        OR t.title ILIKE ${pattern} ESCAPE '\\'
        OR COALESCE(t.description, '') ILIKE ${pattern} ESCAPE '\\'
      )`);
    }
    if (criteria.cf && criteria.cf.length > 0) {
      for (const c of criteria.cf) {
        const sub: Prisma.Sql[] = [
          Prisma.sql`v.task_id = t.task_id`,
          Prisma.sql`v.field_id = ${c.field_id}`,
          Prisma.sql`v.deleted_at IS NULL`,
        ];
        if (c.text !== undefined && c.text.trim()) {
          const pat = `%${escapeLike(c.text.trim())}%`;
          sub.push(Prisma.sql`v.text_value ILIKE ${pat} ESCAPE '\\'`);
        } else if (c.ids && c.ids.length > 0) {
          sub.push(
            Prisma.sql`(v.option_id = ANY(${c.ids}::int[]) OR v.employee_id = ANY(${c.ids}::int[]))`,
          );
        } else {
          const isDate =
            (typeof c.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.from)) ||
            (typeof c.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.to));
          if (isDate) {
            if (typeof c.from === 'string' && c.from) {
              sub.push(Prisma.sql`v.date_value >= ${c.from}::date`);
            }
            if (typeof c.to === 'string' && c.to) {
              sub.push(Prisma.sql`v.date_value <= ${c.to}::date`);
            }
          } else {
            if (c.from !== undefined && c.from !== '') {
              sub.push(Prisma.sql`v.number_value >= ${Number(c.from)}`);
            }
            if (c.to !== undefined && c.to !== '') {
              sub.push(Prisma.sql`v.number_value <= ${Number(c.to)}`);
            }
          }
        }
        clauses.push(
          Prisma.sql`EXISTS (SELECT 1 FROM task_custom_field_values v WHERE ${Prisma.join(sub, ' AND ')})`,
        );
      }
    }

    return Prisma.join(clauses, ' AND ');
  }

  private async hydrateRows(rows: RawIssueRow[]): Promise<IssueSearchItem[]> {
    if (rows.length === 0) return [];

    const taskIds = rows.map((r) => r.task_id);
    const [assigneeRows, labelRows, componentRows] = await Promise.all([
      this.prisma.task_assignees.findMany({
        where: { task_id: { in: taskIds }, deleted_at: null },
        select: {
          task_id: true,
          employees_task_assignees_employee_idToemployees: {
            select: { emp_id: true, name: true, profile_picture: true },
          },
        },
        orderBy: { task_assignee_id: 'asc' },
      }),
      this.prisma.task_label_assignments.findMany({
        where: {
          task_id: { in: taskIds },
          deleted_at: null,
          project_labels: { deleted_at: null },
        },
        select: {
          task_id: true,
          project_labels: {
            select: { label_id: true, name: true, color: true },
          },
        },
        orderBy: { assignment_id: 'asc' },
      }),
      this.prisma.task_components.findMany({
        where: {
          task_id: { in: taskIds },
          deleted_at: null,
          project_components: { deleted_at: null },
        },
        select: {
          task_id: true,
          project_components: {
            select: { component_id: true, name: true },
          },
        },
        orderBy: { project_components: { name: 'asc' } },
      }),
    ]);

    const assigneeMap = new Map<number, IssueSearchAssignee[]>();
    for (const ar of assigneeRows) {
      const list = assigneeMap.get(ar.task_id) ?? [];
      list.push({
        emp_id: ar.employees_task_assignees_employee_idToemployees.emp_id,
        name: ar.employees_task_assignees_employee_idToemployees.name,
        profile_picture:
          ar.employees_task_assignees_employee_idToemployees.profile_picture ?? null,
      });
      assigneeMap.set(ar.task_id, list);
    }

    const labelMap = new Map<number, IssueSearchLabel[]>();
    for (const lr of labelRows) {
      const list = labelMap.get(lr.task_id) ?? [];
      list.push({
        label_id: lr.project_labels.label_id,
        name: lr.project_labels.name,
        color: lr.project_labels.color,
      });
      labelMap.set(lr.task_id, list);
    }

    const componentMap = new Map<number, Array<{ component_id: number; name: string }>>();
    for (const cr of componentRows) {
      const list = componentMap.get(cr.task_id) ?? [];
      list.push({
        component_id: cr.project_components.component_id,
        name: cr.project_components.name,
      });
      componentMap.set(cr.task_id, list);
    }

    return rows.map((r) => ({
      task_id: r.task_id,
      task_code: r.task_code,
      title: r.title,
      stage: r.stage,
      priority: r.priority,
      issue_type_id: r.issue_type_id,
      issue_type_code: r.issue_type_code,
      issue_type_label: r.issue_type_label,
      parent_task_id: r.parent_task_id,
      project_id: r.project_id,
      project_no: r.project_no,
      project_name: r.project_name,
      epic_id: r.epic_id,
      epic_key: r.epic_key,
      epic_name: r.epic_name,
      epic_color: r.epic_color,
      sprint_id: r.sprint_id,
      sprint_name: r.sprint_name,
      fix_version_id: r.fix_version_id,
      fix_version_name: r.fix_version_name,
      due_date: r.due_date ? r.due_date.toISOString().slice(0, 10) : null,
      created_at: r.created_at.toISOString(),
      updated_at: (r.updated_at ?? r.created_at).toISOString(),
      story_points: r.story_points !== null && r.story_points !== undefined ? Number(r.story_points) : null,
      assignees: assigneeMap.get(r.task_id) ?? [],
      reporter_id: r.reporter_id,
      reporter_name: r.reporter_name,
      qa_assignee_id: r.qa_assignee_id,
      qa_assignee_name: r.qa_assignee_name,
      labels: labelMap.get(r.task_id) ?? [],
      components: componentMap.get(r.task_id) ?? [],
    }));
  }

  async searchIssues(input: {
    query: IssueSearchQuery;
    actorEmpId: number;
    isAdmin: boolean;
  }): Promise<IssueSearchPage> {
    const { query, actorEmpId, isAdmin } = input;
    const whereSql = this.buildWhereClause(query, actorEmpId, isAdmin);
    const orderBySql = resolveOrderBy(query.sort_by, query.sort_dir);
    const offset = (query.page - 1) * query.page_size;

    const countRows = await this.prisma.$queryRaw<Array<{ total: bigint }>>(
      Prisma.sql`
        SELECT COUNT(*)::bigint AS total
        FROM tasks t
        LEFT JOIN projects p ON p.project_id = t.project_id
        LEFT JOIN master_lookup ml_it ON ml_it.lookup_id = t.issue_type_id
        WHERE ${whereSql}
      `,
    );
    const total = Number(countRows[0]?.total ?? 0);

    const rows = await this.prisma.$queryRaw<RawIssueRow[]>(
      Prisma.sql`
        SELECT
          t.task_id,
          t.task_code,
          t.title,
          t.stage::text AS stage,
          t.priority::text AS priority,
          t.issue_type_id,
          LOWER(COALESCE(ml_it.code, CASE WHEN t.parent_task_id IS NOT NULL THEN 'subtask' ELSE 'task' END)) AS issue_type_code,
          COALESCE(ml_it.label, CASE WHEN t.parent_task_id IS NOT NULL THEN 'Sub-task' ELSE 'Task' END) AS issue_type_label,
          t.parent_task_id,
          t.project_id,
          p.project_no,
          p.project_name,
          t.epic_id,
          pe.epic_key,
          pe.name AS epic_name,
          pe.color AS epic_color,
          t.sprint_id,
          ps.sprint_name,
          t.fix_version_id,
          pv.name AS fix_version_name,
          t.due_date,
          t.created_at,
          t.updated_at,
          t.story_points,
          t.created_by AS reporter_id,
          rep.name AS reporter_name,
          t.qa_assignee_id,
          qa.name AS qa_assignee_name
        FROM tasks t
        LEFT JOIN projects p ON p.project_id = t.project_id
        LEFT JOIN master_lookup ml_it ON ml_it.lookup_id = t.issue_type_id
        LEFT JOIN project_epics pe ON pe.epic_id = t.epic_id AND pe.deleted_at IS NULL
        LEFT JOIN project_sprints ps ON ps.sprint_id = t.sprint_id AND ps.deleted_at IS NULL
        LEFT JOIN project_versions pv ON pv.version_id = t.fix_version_id AND pv.deleted_at IS NULL
        LEFT JOIN employees rep ON rep.emp_id = t.created_by
        LEFT JOIN employees qa ON qa.emp_id = t.qa_assignee_id
        WHERE ${whereSql}
        ORDER BY ${orderBySql}
        LIMIT ${query.page_size}
        OFFSET ${offset}
      `,
    );

    const items = await this.hydrateRows(rows);
    return {
      items,
      total,
      page: query.page,
      page_size: query.page_size,
      total_pages: total === 0 ? 0 : Math.ceil(total / query.page_size),
    };
  }

  async exportIssues(input: {
    query: IssueSearchCriteria;
    actorEmpId: number;
    isAdmin: boolean;
    limit: number;
  }): Promise<IssueSearchItem[]> {
    const { query, actorEmpId, isAdmin, limit } = input;
    const whereSql = this.buildWhereClause(query, actorEmpId, isAdmin);
    const orderBySql = resolveOrderBy(query.sort_by, query.sort_dir);

    const rows = await this.prisma.$queryRaw<RawIssueRow[]>(
      Prisma.sql`
        SELECT
          t.task_id,
          t.task_code,
          t.title,
          t.stage::text AS stage,
          t.priority::text AS priority,
          t.issue_type_id,
          LOWER(COALESCE(ml_it.code, CASE WHEN t.parent_task_id IS NOT NULL THEN 'subtask' ELSE 'task' END)) AS issue_type_code,
          COALESCE(ml_it.label, CASE WHEN t.parent_task_id IS NOT NULL THEN 'Sub-task' ELSE 'Task' END) AS issue_type_label,
          t.parent_task_id,
          t.project_id,
          p.project_no,
          p.project_name,
          t.epic_id,
          pe.epic_key,
          pe.name AS epic_name,
          pe.color AS epic_color,
          t.sprint_id,
          ps.sprint_name,
          t.fix_version_id,
          pv.name AS fix_version_name,
          t.due_date,
          t.created_at,
          t.updated_at,
          t.story_points,
          t.created_by AS reporter_id,
          rep.name AS reporter_name,
          t.qa_assignee_id,
          qa.name AS qa_assignee_name
        FROM tasks t
        LEFT JOIN projects p ON p.project_id = t.project_id
        LEFT JOIN master_lookup ml_it ON ml_it.lookup_id = t.issue_type_id
        LEFT JOIN project_epics pe ON pe.epic_id = t.epic_id AND pe.deleted_at IS NULL
        LEFT JOIN project_sprints ps ON ps.sprint_id = t.sprint_id AND ps.deleted_at IS NULL
        LEFT JOIN project_versions pv ON pv.version_id = t.fix_version_id AND pv.deleted_at IS NULL
        LEFT JOIN employees rep ON rep.emp_id = t.created_by
        LEFT JOIN employees qa ON qa.emp_id = t.qa_assignee_id
        WHERE ${whereSql}
        ORDER BY ${orderBySql}
        LIMIT ${limit}
      `,
    );

    return this.hydrateRows(rows);
  }

  async getFilterOptions(actorEmpId: number, isAdmin: boolean): Promise<IssueFilterOptions> {
    const projectWhere: Prisma.projectsWhereInput = {
      deleted_at: null,
      ...(isAdmin
        ? {}
        : {
            OR: [
              { project_manager_id: actorEmpId },
              {
                project_members: {
                  some: { employee_id: actorEmpId, deleted_at: null },
                },
              },
            ],
          }),
    };

    const projects = await this.prisma.projects.findMany({
      where: projectWhere,
      select: {
        project_id: true,
        project_no: true,
        project_name: true,
      },
      orderBy: { project_name: 'asc' },
    });

    const projectIds = projects.map((p) => p.project_id);

    const [epics, sprints, labelRows, people, versions, components] = await Promise.all([
      projectIds.length > 0
        ? this.prisma.project_epics.findMany({
            where: { project_id: { in: projectIds }, deleted_at: null },
            select: {
              epic_id: true,
              project_id: true,
              epic_key: true,
              name: true,
              color: true,
            },
            orderBy: [{ project_id: 'asc' }, { epic_key: 'asc' }],
          })
        : Promise.resolve([]),
      projectIds.length > 0
        ? this.prisma.project_sprints.findMany({
            where: { project_id: { in: projectIds }, deleted_at: null },
            select: {
              sprint_id: true,
              project_id: true,
              sprint_name: true,
              status: true,
            },
            orderBy: [{ project_id: 'asc' }, { start_date: 'desc' }],
          })
        : Promise.resolve([]),
      projectIds.length > 0
        ? this.prisma.project_labels.findMany({
            where: { project_id: { in: projectIds }, deleted_at: null },
            select: { name: true },
            distinct: ['name'],
            orderBy: { name: 'asc' },
          })
        : Promise.resolve([]),
      this.prisma.employees.findMany({
        where: {
          deleted_at: null,
          status: 'Active',
          ...(isAdmin || projectIds.length === 0
            ? {}
            : {
                OR: [
                  { emp_id: actorEmpId },
                  { projects_projects_project_manager_idToemployees: { some: { project_id: { in: projectIds }, deleted_at: null } } },
                  { project_members_project_members_employee_idToemployees: { some: { project_id: { in: projectIds }, deleted_at: null } } },
                ],
              }),
        },
        select: {
          emp_id: true,
          name: true,
          profile_picture: true,
        },
        orderBy: { name: 'asc' },
      }),
      projectIds.length > 0
        ? this.prisma.project_versions.findMany({
            where: { project_id: { in: projectIds }, deleted_at: null },
            select: {
              version_id: true,
              project_id: true,
              name: true,
              status: true,
            },
            orderBy: [{ project_id: 'asc' }, { release_date: 'asc' }],
          })
        : Promise.resolve([]),
      projectIds.length > 0
        ? this.prisma.project_components.findMany({
            where: { project_id: { in: projectIds }, deleted_at: null },
            select: {
              component_id: true,
              project_id: true,
              name: true,
            },
            orderBy: [{ project_id: 'asc' }, { name: 'asc' }],
          })
        : Promise.resolve([]),
    ]);

    return {
      projects,
      epics,
      sprints: sprints.map((s) => ({
        sprint_id: s.sprint_id,
        project_id: s.project_id,
        sprint_name: s.sprint_name,
        status: String(s.status),
      })),
      labels: labelRows.map((l) => l.name),
      people: people.map((p) => ({
        emp_id: p.emp_id,
        name: p.name,
        profile_picture: p.profile_picture ?? null,
      })),
      fix_versions: versions.map((v) => ({
        version_id: v.version_id,
        project_id: v.project_id,
        name: v.name,
        status: v.status,
      })),
      components: components.map((c) => ({
        component_id: c.component_id,
        project_id: c.project_id,
        name: c.name,
      })),
    };
  }
}
