import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { isQaRoleName } from '../../../core/utils/qa-role';
import type { ViewerPort } from '../application/ports';
import type { Viewer } from '../domain/help-topic';

/** The same rules the modules use: admin role, Sales department, direct reports and managed projects. Read on every question, so a role change counts at once. */
@Injectable()
export class PrismaViewerAdapter implements ViewerPort {
  constructor(private readonly prisma: PrismaService) {}

  async load(empId: number): Promise<Viewer> {
    const [r] = await this.prisma.$queryRaw<Array<Omit<Viewer, 'emp_id' | 'is_qa'> & { role_name: string | null }>>`
      SELECT COALESCE(r.is_admin, false) AS is_admin, r.role_name,
             COALESCE(lower(trim(d.name)) LIKE 'sales%', false) AS is_sales,
             EXISTS (SELECT 1 FROM employees x WHERE x.reporting_manager = e.emp_id AND x.deleted_at IS NULL) AS is_manager,
             EXISTS (SELECT 1 FROM projects p WHERE p.project_manager_id = e.emp_id AND p.deleted_at IS NULL) AS is_project_manager
      FROM employees e
      LEFT JOIN roles r ON r.role_id = e.role_id
      LEFT JOIN departments d ON d.dep_id = e.dep_id
      WHERE e.emp_id = ${empId} AND e.status = 'Active' AND e.deleted_at IS NULL`;
    if (!r) return { emp_id: empId, is_admin: false, is_sales: false, is_manager: false, is_project_manager: false, is_qa: false };
    const { role_name, ...rights } = r;
    return { emp_id: empId, ...rights, is_qa: isQaRoleName(role_name) };
  }
}
