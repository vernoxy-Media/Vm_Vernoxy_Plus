import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { SalesRights, SalesRightsRepositoryPort, SalesUserRights } from '../../application/ports/sales-rights.repository.port';

/** Sales users, Admins, people who manage a project, and anyone who already holds the campaign right. */
const eligible = (projectManagerIds: number[]): Prisma.employeesWhereInput => ({
  deleted_at: null,
  status: 'Active',
  OR: [
    { roles_employees_role_idToroles: { is_admin: true } },
    { departments_employees_dep_idTodepartments: { name: { startsWith: 'Sales', mode: 'insensitive' } } },
    { emp_id: { in: projectManagerIds } },
    { sales_user_rights_sales_user_rights_emp_idToemployees: { can_manage_campaigns: true } },
  ],
});

@Injectable()
export class PrismaSalesRightsRepository implements SalesRightsRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async get(empId: number): Promise<SalesRights> {
    const r = await this.prisma.sales_user_rights.findUnique({ where: { emp_id: empId }, select: { can_import: true, can_export: true, can_manage_campaigns: true } });
    return { can_import: r?.can_import === true, can_export: r?.can_export === true, can_manage_campaigns: r?.can_manage_campaigns === true };
  }

  async listUsers(): Promise<SalesUserRights[]> {
    const pms = await this.projectManagerIds();
    const users = await this.prisma.employees.findMany({
      where: eligible(pms),
      orderBy: { name: 'asc' },
      select: {
        emp_id: true,
        employee_code: true,
        name: true,
        roles_employees_role_idToroles: { select: { is_admin: true } },
        departments_employees_dep_idTodepartments: { select: { name: true } },
        sales_user_rights_sales_user_rights_emp_idToemployees: true,
      },
    });
    const pmSet = new Set(pms);
    return users.map((u) => {
      const isAdmin = u.roles_employees_role_idToroles?.is_admin === true;
      const r = u.sales_user_rights_sales_user_rights_emp_idToemployees;
      return {
        emp_id: u.emp_id,
        employee_code: u.employee_code,
        name: u.name,
        is_admin: isAdmin,
        is_sales: (u.departments_employees_dep_idTodepartments?.name ?? '').trim().toLowerCase().startsWith('sales'),
        is_project_manager: pmSet.has(u.emp_id),
        can_import: isAdmin || r?.can_import === true,
        can_export: isAdmin || r?.can_export === true,
        can_manage_campaigns: isAdmin || r?.can_manage_campaigns === true,
      };
    });
  }

  async set(empId: number, rights: Partial<SalesRights>, actorEmpId: number): Promise<SalesUserRights | null> {
    const emp = await this.prisma.employees.findFirst({ where: { AND: [{ emp_id: empId }, eligible(await this.projectManagerIds())] }, select: { emp_id: true } });
    if (!emp) return null;
    await this.prisma.sales_user_rights.upsert({
      where: { emp_id: empId },
      create: {
        emp_id: empId,
        can_import: rights.can_import === true,
        can_export: rights.can_export === true,
        can_manage_campaigns: rights.can_manage_campaigns === true,
        created_by: actorEmpId,
      },
      update: {
        ...(rights.can_import !== undefined ? { can_import: rights.can_import } : {}),
        ...(rights.can_export !== undefined ? { can_export: rights.can_export } : {}),
        ...(rights.can_manage_campaigns !== undefined ? { can_manage_campaigns: rights.can_manage_campaigns } : {}),
        updated_at: new Date(),
        updated_by: actorEmpId,
      },
    });
    return (await this.listUsers()).find((u) => u.emp_id === empId) ?? null;
  }

  private async projectManagerIds(): Promise<number[]> {
    const rows = await this.prisma.projects.findMany({ where: { deleted_at: null }, distinct: ['project_manager_id'], select: { project_manager_id: true } });
    return rows.map((r) => r.project_manager_id).filter((id): id is number => id !== null);
  }
}
