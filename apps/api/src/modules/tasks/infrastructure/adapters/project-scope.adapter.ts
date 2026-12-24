import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import {
  AccessibleProject,
  ManagedProject,
  ProjectScopePort,
} from '../../domain/ports/project-scope.port';

@Injectable()
export class ProjectScopeAdapter implements ProjectScopePort {
  constructor(private readonly prisma: PrismaService) {}

  async listManagedProjects(empId: number): Promise<ManagedProject[]> {
    // Same membership rule as Project Management: project_members plus the Project Manager.
    const rows = await this.prisma.$queryRaw<
      Array<{ project_id: number; project_no: string; project_name: string; member_ids: number[] }>
    >`
      SELECT p.project_id, p.project_no, p.project_name,
        ARRAY(
          SELECT e.emp_id FROM employees e
          WHERE e.status = 'Active' AND e.deleted_at IS NULL AND (
            e.emp_id = p.project_manager_id
            OR e.emp_id IN (SELECT pm.employee_id FROM project_members pm WHERE pm.project_id = p.project_id AND pm.deleted_at IS NULL)
          )
          ORDER BY e.emp_id
        ) AS member_ids
      FROM projects p
      JOIN employees m ON m.emp_id = p.project_manager_id AND m.status = 'Active' AND m.deleted_at IS NULL
      WHERE p.project_manager_id = ${empId} AND p.deleted_at IS NULL
      ORDER BY p.project_name;
    `;
    return rows.map((r) => ({
      project_id: Number(r.project_id),
      project_no: r.project_no,
      project_name: r.project_name,
      member_ids: (r.member_ids || []).map(Number),
    }));
  }

  async listAccessibleProjects(empId: number, isAdmin: boolean): Promise<AccessibleProject[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{
        project_id: number;
        project_no: string;
        project_name: string;
        project_manager_id: number;
        members_json: Array<{ emp_id: number; name: string }>;
      }>
    >`
      SELECT p.project_id, p.project_no, p.project_name, p.project_manager_id,
        COALESCE(
          (
            SELECT JSON_AGG(
              JSON_BUILD_OBJECT('emp_id', e.emp_id, 'name', e.name)
              ORDER BY e.name ASC, e.emp_id ASC
            )
            FROM employees e
            WHERE e.status = 'Active' AND e.deleted_at IS NULL AND (
              e.emp_id = p.project_manager_id
              OR e.emp_id IN (
                SELECT pm.employee_id FROM project_members pm
                WHERE pm.project_id = p.project_id AND pm.deleted_at IS NULL
              )
            )
          ),
          '[]'::json
        ) AS members_json
      FROM projects p
      WHERE p.deleted_at IS NULL
        AND (
          ${isAdmin} = true
          OR p.project_manager_id = ${empId}
          OR EXISTS (
            SELECT 1 FROM project_members pm
            WHERE pm.project_id = p.project_id
              AND pm.employee_id = ${empId}
              AND pm.deleted_at IS NULL
          )
        )
      ORDER BY p.project_name ASC, p.project_id ASC;
    `;
    return rows.map((r) => {
      const members = Array.isArray(r.members_json)
        ? r.members_json.map((m) => ({ emp_id: Number(m.emp_id), name: String(m.name) }))
        : [];
      return {
        project_id: Number(r.project_id),
        project_no: r.project_no,
        project_name: r.project_name,
        is_pm: Number(r.project_manager_id) === empId,
        project_manager_id: Number(r.project_manager_id),
        member_ids: members.map((m) => m.emp_id),
        members,
      };
    });
  }

  async getAccessibleProject(
    projectId: number,
    empId: number,
    isAdmin: boolean,
  ): Promise<AccessibleProject | null> {
    const list = await this.listAccessibleProjects(empId, isAdmin);
    return list.find((p) => p.project_id === projectId) ?? null;
  }
}
