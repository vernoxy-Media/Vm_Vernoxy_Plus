import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { isQaRoleName } from '../../../../core/utils/qa-role';

export interface ProjectRole {
  projectId: number;
  isAdmin: boolean;
  isPM: boolean;
  isMember: boolean;
  /** A tester by role name; only widens which bugs they may read. */
  isQA: boolean;
  project: {
    project_id: number;
    project_name: string;
    project_manager_id: number;
    project_status: string;
    category: string;
    start_date: Date;
    deadline: Date;
  };
}

/**
 * Who may do what in a project (Project Management BFD 1.5 Access Summary).
 * Admin = an active employee whose role is marked is_admin.
 */
@Injectable()
export class ProjectAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async isAdmin(empId: number): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<Array<{ ok: boolean }>>`
      SELECT EXISTS (
        SELECT 1 FROM employees e JOIN roles r ON r.role_id = e.role_id
        WHERE e.emp_id = ${empId} AND r.is_admin = true AND e.status = 'Active' AND e.deleted_at IS NULL
      ) AS ok;
    `;
    return Boolean(rows[0]?.ok);
  }

  /** Runs on almost every project request: the project, the admin check and the membership check in one round trip. */
  async role(projectId: number, empId: number): Promise<ProjectRole> {
    const rows = await this.prisma.$queryRaw<
      Array<{
        project_id: number;
        project_name: string;
        project_manager_id: number;
        project_status: string;
        category: string;
        start_date: Date;
        deadline: Date;
        is_admin: boolean;
        is_member: boolean;
        role_name: string | null;
      }>
    >`
      SELECT p.project_id, p.project_name, p.project_manager_id, p.project_status::text AS project_status, p.category, p.start_date, p.deadline,
             EXISTS (
               SELECT 1 FROM employees e JOIN roles r ON r.role_id = e.role_id
               WHERE e.emp_id = ${empId} AND r.is_admin = true AND e.status = 'Active' AND e.deleted_at IS NULL
             ) AS is_admin,
             EXISTS (
               SELECT 1 FROM project_members m
               WHERE m.project_id = p.project_id AND m.employee_id = ${empId} AND m.deleted_at IS NULL
             ) AS is_member,
             (SELECT r.role_name FROM employees e JOIN roles r ON r.role_id = e.role_id WHERE e.emp_id = ${empId}) AS role_name
      FROM projects p
      WHERE p.project_id = ${projectId} AND p.deleted_at IS NULL
      LIMIT 1`;
    const row = rows[0];
    if (!row) throw new NotFoundException('Project not found.');
    const { is_admin, is_member, role_name, ...project } = row;
    const isPM = project.project_manager_id === empId;
    return { projectId, isAdmin: Boolean(is_admin), isPM, isMember: Boolean(is_member) || isPM, isQA: isQaRoleName(role_name), project };
  }

  /** Admin, the Project Manager or a project employee. */
  async assertMember(projectId: number, empId: number): Promise<ProjectRole> {
    const r = await this.role(projectId, empId);
    if (!r.isAdmin && !r.isMember) throw new ForbiddenException('You are not a member of this project.');
    return r;
  }

  /** Admin or the Project Manager of this project. */
  async assertManager(projectId: number, empId: number): Promise<ProjectRole> {
    const r = await this.role(projectId, empId);
    if (!r.isAdmin && !r.isPM) {
      throw new ForbiddenException('Only the Admin or the Project Manager of this project can do this.');
    }
    return r;
  }

  /** Current status of a bug if it belongs to the project, else null. */
  async bugStatusInProject(projectId: number, bugId: number): Promise<string | null> {
    const bug = await this.prisma.project_bugs.findFirst({
      where: { bug_id: bugId, project_id: projectId, deleted_at: null },
      select: { status: true },
    });
    return bug ? String(bug.status) : null;
  }

  /** Does this employee manage at least one project? */
  async isProjectManagerAnywhere(empId: number): Promise<boolean> {
    return (await this.prisma.projects.count({ where: { project_manager_id: empId, deleted_at: null } })) > 0;
  }

  /** Status and the people a bug belongs to, if it is in the project. */
  async bugInProject(projectId: number, bugId: number): Promise<{ status: string; assigned_to: number; reported_by: number; qa_assignee_id: number | null } | null> {
    const bug = await this.prisma.project_bugs.findFirst({
      where: { bug_id: bugId, project_id: projectId, deleted_at: null },
      select: { status: true, assigned_to: true, reported_by: true, qa_assignee_id: true },
    });
    return bug ? { status: String(bug.status), assigned_to: bug.assigned_to, reported_by: bug.reported_by, qa_assignee_id: bug.qa_assignee_id } : null;
  }

  /** Active employees who may triage the bugs of a project: its Project Manager and every Admin. */
  async managerIds(projectId: number): Promise<number[]> {
    const rows = await this.prisma.$queryRaw<Array<{ emp_id: number }>>`
      SELECT e.emp_id FROM employees e LEFT JOIN roles r ON r.role_id = e.role_id
      WHERE e.status = 'Active' AND e.deleted_at IS NULL AND (
        r.is_admin = true
        OR e.emp_id = (SELECT p.project_manager_id FROM projects p WHERE p.project_id = ${projectId})
      );
    `;
    return rows.map((r) => Number(r.emp_id));
  }

  /** The project a bug is in, or null when there is no such bug. */
  async projectOfBug(bugId: number): Promise<number | null> {
    const bug = await this.prisma.project_bugs.findFirst({
      where: { bug_id: bugId, deleted_at: null, projects: { deleted_at: null } },
      select: { project_id: true },
    });
    return bug?.project_id ?? null;
  }

  /** Everyone who can be @mentioned in a project: its team, the Project Manager and every Admin. */
  async mentionable(projectId: number): Promise<Array<{ employee_id: number; name: string; email: string; profile_picture: string | null }>> {
    const rows = await this.prisma.$queryRaw<Array<{ emp_id: number; name: string; email: string | null; profile_picture: string | null }>>`
      SELECT DISTINCT e.emp_id, e.name, e.email, e.profile_picture
      FROM employees e
      LEFT JOIN roles r ON r.role_id = e.role_id
      WHERE e.status = 'Active' AND e.deleted_at IS NULL AND (
        r.is_admin = true
        OR e.emp_id IN (SELECT pm.employee_id FROM project_members pm WHERE pm.project_id = ${projectId} AND pm.deleted_at IS NULL)
        OR e.emp_id IN (SELECT p.project_manager_id FROM projects p WHERE p.project_id = ${projectId})
      )
      ORDER BY e.name;
    `;
    return rows.map((r) => ({ employee_id: Number(r.emp_id), name: r.name, email: r.email ?? '', profile_picture: r.profile_picture ?? null }));
  }

  /** Active employees of the project, including the Project Manager. */
  async memberIds(projectId: number): Promise<number[]> {
    const rows = await this.prisma.$queryRaw<Array<{ emp_id: number }>>`
      SELECT e.emp_id FROM project_members pm JOIN employees e ON e.emp_id = pm.employee_id
      WHERE pm.project_id = ${projectId} AND pm.deleted_at IS NULL AND e.status = 'Active' AND e.deleted_at IS NULL
      UNION
      SELECT p.project_manager_id FROM projects p WHERE p.project_id = ${projectId};
    `;
    return rows.map((r) => Number(r.emp_id));
  }
}
