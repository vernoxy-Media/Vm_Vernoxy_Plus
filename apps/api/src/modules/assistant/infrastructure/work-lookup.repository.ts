import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';
import type { Viewer } from '../domain/help-topic';

export interface ProjectRow {
  project_id: number;
  project_no: string;
  project_key: string | null;
  project_name: string;
  status: string;
  deadline: string | null;
  manager_id: number | null;
  manager_name: string | null;
  tasks: number;
  done: number;
}

export interface BugRow {
  bug_id: number;
  bug_code: string;
  title: string;
  status: string;
  priority: string;
  project_id: number;
  project_name: string;
  assigned_to: number;
  assigned_name: string | null;
  reported_by: number;
  reporter_name: string | null;
  tester_id: number;
  tester_name: string | null;
  due_date: string | null;
  on_hold: boolean;
}

export interface PersonRow {
  emp_id: number;
  name: string;
  code: string | null;
}

export interface EpicRow {
  epic_id: number;
  epic_key: string;
  name: string;
  status: string;
  due_date: string | null;
  project_id: number;
  project_name: string;
  owner: string | null;
  total: number;
  done: number;
}

const like = (s: string) => `%${s.replace(/[\\%_]/g, '\\$&')}%`;
const BUG_LIMIT = 300;

/**
 * Read-only lookups for the assistant. Every query carries the rule of the module that owns the data:
 * projects as in the Projects list, bugs as in `canSeeBug` plus My bugs, companies and leads as in Sales.
 */
@Injectable()
export class WorkLookupRepository {
  constructor(private readonly prisma: PrismaService) {}

  private inProject(v: Viewer): Prisma.Sql {
    return Prisma.sql`EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.project_id AND pm.employee_id = ${v.emp_id} AND pm.deleted_at IS NULL)`;
  }

  async projects(v: Viewer): Promise<ProjectRow[]> {
    const access = v.is_admin ? Prisma.sql`TRUE` : Prisma.sql`(p.project_manager_id = ${v.emp_id} OR ${this.inProject(v)})`;
    return this.prisma.$queryRaw<ProjectRow[]>`
      SELECT p.project_id, p.project_no, p.project_key, p.project_name, p.project_status::text AS status, to_char(p.deadline, 'YYYY-MM-DD') AS deadline,
             p.project_manager_id AS manager_id, m.name AS manager_name, COALESCE(c.tasks, 0)::int AS tasks, COALESCE(c.done, 0)::int AS done
      FROM projects p
      LEFT JOIN employees m ON m.emp_id = p.project_manager_id
      LEFT JOIN LATERAL (
        SELECT count(*) AS tasks, count(*) FILTER (WHERE t.stage = 'completed') AS done
        FROM tasks t WHERE t.project_id = p.project_id AND t.deleted_at IS NULL AND t.parent_task_id IS NULL) c ON true
      WHERE p.deleted_at IS NULL AND ${access}
      ORDER BY p.deadline ASC NULLS LAST, p.project_id ASC`;
  }

  async projectNames(v: Viewer): Promise<string[]> {
    const access = v.is_admin ? Prisma.sql`TRUE` : Prisma.sql`(p.project_manager_id = ${v.emp_id} OR ${this.inProject(v)})`;
    const rows = await this.prisma.$queryRaw<Array<{ project_name: string }>>`SELECT p.project_name FROM projects p WHERE p.deleted_at IS NULL AND ${access}`;
    return rows.map((r) => r.project_name);
  }

  /** `about` is a person: only what is assigned to, tested or reported by them. */
  async bugs(v: Viewer, f: { code?: string; text?: string; projectId?: number; about?: number; assignedTo?: number; done?: boolean }): Promise<BugRow[]> {
    const own = Prisma.sql`(b.assigned_to = ${v.emp_id} OR b.reported_by = ${v.emp_id} OR b.qa_assignee_id = ${v.emp_id})`;
    const where: Prisma.Sql[] = [Prisma.sql`b.deleted_at IS NULL`, Prisma.sql`p.deleted_at IS NULL`];
    if (!v.is_admin) where.push(Prisma.sql`(${own} OR p.project_manager_id = ${v.emp_id} OR (${v.is_qa}::boolean AND ${this.inProject(v)}))`);
    if (f.code) where.push(Prisma.sql`upper(b.bug_code) = ${f.code.toUpperCase()}`);
    if (f.text) where.push(Prisma.sql`b.title ILIKE ${like(f.text)}`);
    if (f.projectId) where.push(Prisma.sql`b.project_id = ${f.projectId}`);
    if (f.about) where.push(Prisma.sql`(b.assigned_to = ${f.about} OR b.reported_by = ${f.about} OR b.qa_assignee_id = ${f.about})`);
    if (f.assignedTo) where.push(Prisma.sql`b.assigned_to = ${f.assignedTo}`);
    if (f.done !== undefined) where.push(f.done ? Prisma.sql`b.status IN ('done', 'not_a_bug')` : Prisma.sql`b.status NOT IN ('done', 'not_a_bug')`);
    return this.prisma.$queryRaw<BugRow[]>`
      SELECT b.bug_id, b.bug_code, b.title, b.status::text AS status, lower(b.priority) AS priority, b.project_id, p.project_name, b.assigned_to, a.name AS assigned_name,
             b.reported_by, r.name AS reporter_name, COALESCE(b.qa_assignee_id, b.reported_by) AS tester_id, COALESCE(q.name, r.name) AS tester_name,
             to_char(b.due_date, 'YYYY-MM-DD') AS due_date, (b.on_hold_at IS NOT NULL) AS on_hold
      FROM project_bugs b
      JOIN projects p ON p.project_id = b.project_id
      LEFT JOIN employees a ON a.emp_id = b.assigned_to
      LEFT JOIN employees r ON r.emp_id = b.reported_by
      LEFT JOIN employees q ON q.emp_id = b.qa_assignee_id
      WHERE ${Prisma.join(where, ' AND ')}
      ORDER BY b.due_date ASC NULLS LAST, b.bug_id DESC
      LIMIT ${BUG_LIMIT}`;
  }

  /** As in the Epics view: everyone in the project sees its epics and their progress. */
  async epics(v: Viewer, f: { projectId?: number; text?: string }): Promise<EpicRow[]> {
    const access = v.is_admin ? Prisma.sql`TRUE` : Prisma.sql`(p.project_manager_id = ${v.emp_id} OR ${this.inProject(v)})`;
    return this.prisma.$queryRaw<EpicRow[]>`
      SELECT e.epic_id, e.epic_key, e.name, e.status_category AS status, to_char(e.due_date, 'YYYY-MM-DD') AS due_date, p.project_id, p.project_name, o.name AS owner,
             COALESCE(c.total, 0)::int AS total, COALESCE(c.done, 0)::int AS done
      FROM project_epics e
      JOIN projects p ON p.project_id = e.project_id
      LEFT JOIN employees o ON o.emp_id = e.owner_emp_id
      LEFT JOIN LATERAL (
        SELECT count(*) AS total, count(*) FILTER (WHERE t.stage = 'completed') AS done
        FROM tasks t WHERE t.epic_id = e.epic_id AND t.deleted_at IS NULL AND t.parent_task_id IS NULL) c ON true
      WHERE e.deleted_at IS NULL AND p.deleted_at IS NULL AND ${access}
        ${f.projectId ? Prisma.sql`AND e.project_id = ${f.projectId}` : Prisma.empty}
        ${f.text ? Prisma.sql`AND (e.name ILIKE ${like(f.text)} OR upper(e.epic_key) = ${f.text.toUpperCase()})` : Prisma.empty}
      ORDER BY (e.status_category = 'done'), e.due_date ASC NULLS LAST, e.epic_id LIMIT 100`;
  }

  /** Names only. What they work on is looked up with the rights of the person who asks. */
  async people(name: string): Promise<PersonRow[]> {
    return this.prisma.$queryRaw<PersonRow[]>`
      SELECT emp_id, name, employee_code AS code FROM employees WHERE status = 'Active' AND deleted_at IS NULL AND name ILIKE ${like(name)} ORDER BY name, emp_id LIMIT 100`;
  }

  async profile(empId: number) {
    const [r] = await this.prisma.$queryRaw<Array<{ name: string; employee_code: string | null; department: string | null; designation: string | null; manager: string | null; joined: string | null }>>`
      SELECT e.name, e.employee_code, d.name AS department, r.role_name AS designation, m.name AS manager, to_char(e.joining_date, 'YYYY-MM-DD') AS joined
      FROM employees e
      LEFT JOIN departments d ON d.dep_id = e.dep_id
      LEFT JOIN roles r ON r.role_id = e.role_id
      LEFT JOIN employees m ON m.emp_id = e.reporting_manager
      WHERE e.emp_id = ${empId}`;
    return r;
  }

  async holidays(from: string, limit: number): Promise<Array<{ day: string; name: string; optional: boolean }>> {
    return this.prisma.$queryRaw<Array<{ day: string; name: string; optional: boolean }>>`
      SELECT to_char(holiday_date, 'YYYY-MM-DD') AS day, name, is_optional AS optional FROM company_holidays
      WHERE deleted_at IS NULL AND holiday_date >= ${from}::date ORDER BY holiday_date LIMIT ${limit}`;
  }

  async expenses(empId: number): Promise<Array<{ claim_no: string | null; amount: number | null; status: string; day: string | null }>> {
    return this.prisma.$queryRaw<Array<{ claim_no: string | null; amount: number | null; status: string; day: string | null }>>`
      SELECT claim_no, amount::float8 AS amount, status::text AS status, to_char(expense_date, 'YYYY-MM-DD') AS day FROM expense_claims
      WHERE emp_id = ${empId} AND deleted_at IS NULL ORDER BY COALESCE(updated_at, created_at) DESC, claim_id DESC LIMIT 50`;
  }

  async complaints(empId: number): Promise<Array<{ complaint_no: string; subject: string; status: string }>> {
    return this.prisma.$queryRaw<Array<{ complaint_no: string; subject: string; status: string }>>`
      SELECT complaint_no, subject, status::text AS status FROM complaints
      WHERE complainant_id = ${empId} AND deleted_at IS NULL ORDER BY COALESCE(updated_at, created_at) DESC, complaint_id DESC LIMIT 50`;
  }

  /** The Company Database is open to all of Sales; a lead's details only to its owner and Admins. */
  async companies(v: Viewer, name: string): Promise<Array<{ company_id: number; name: string; is_client: boolean; lead_id: number | null; lead_stage: string | null; owner: string | null }>> {
    return this.prisma.$queryRaw<Array<{ company_id: number; name: string; is_client: boolean; lead_id: number | null; lead_stage: string | null; owner: string | null }>>`
      SELECT co.company_id, co.name, COALESCE(co.is_client, false) AS is_client, l.lead_id, l.lead_stage, o.name AS owner
      FROM companies co
      LEFT JOIN LATERAL (
        SELECT x.lead_id, x.lead_stage, x.lead_by_id FROM leads x
        WHERE x.company_id = co.company_id AND x.deleted_at IS NULL AND (${v.is_admin}::boolean OR x.lead_by_id = ${v.emp_id})
        ORDER BY x.lead_id DESC LIMIT 1) l ON true
      LEFT JOIN employees o ON o.emp_id = l.lead_by_id
      WHERE co.deleted_at IS NULL AND co.name ILIKE ${like(name)}
      ORDER BY length(co.name), co.company_id LIMIT 30`;
  }
}
