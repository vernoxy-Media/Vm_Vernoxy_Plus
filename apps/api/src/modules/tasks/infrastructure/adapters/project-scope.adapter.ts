import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { ManagedProject, ProjectScopePort } from '../../domain/ports/project-scope.port';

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
}
