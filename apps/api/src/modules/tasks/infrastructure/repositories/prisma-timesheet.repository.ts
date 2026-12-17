import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import type { TimesheetPerson, TimesheetRepositoryPort } from '../../domain/ports/timesheet.repository.port';
import { toYmd, type TimesheetLogRow } from '../../domain/services/timesheet';

@Injectable()
export class PrismaTimesheetRepository implements TimesheetRepositoryPort {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async logsFor(employeeId: number, from: Date, to: Date, onlyProjectIds: number[] | null): Promise<TimesheetLogRow[]> {
    const projectFilter =
      onlyProjectIds === null
        ? Prisma.empty
        : onlyProjectIds.length === 0
          ? Prisma.sql`AND false`
          : Prisma.sql`AND t.project_id IN (${Prisma.join(onlyProjectIds)})`;
    const rows: any[] = await this.prisma.$queryRaw`
      SELECT w.task_id, t.task_code, t.title, t.project_id, p.project_name,
             to_char(w.started_at AT TIME ZONE current_setting('TimeZone'), 'YYYY-MM-DD') AS day,
             SUM(w.duration_minutes)::int AS minutes
      FROM task_work_logs w
      JOIN tasks t ON t.task_id = w.task_id AND t.deleted_at IS NULL
      LEFT JOIN projects p ON p.project_id = t.project_id
      WHERE w.deleted_at IS NULL
        AND w.employee_id = ${employeeId}
        AND w.started_at >= ${from}
        AND w.started_at < ${to}
        ${projectFilter}
      GROUP BY w.task_id, t.task_code, t.title, t.project_id, p.project_name, day
    `;
    return rows.map((r) => ({
      task_id: Number(r.task_id),
      task_code: String(r.task_code),
      title: String(r.title),
      project_id: r.project_id != null ? Number(r.project_id) : null,
      project_name: r.project_name ?? null,
      day: String(r.day),
      minutes: Number(r.minutes),
    }));
  }

  async holidays(from: Date, to: Date) {
    const rows = await this.prisma.company_holidays.findMany({
      where: { holiday_date: { gte: from, lt: to }, deleted_at: null, is_optional: false },
      select: { holiday_date: true, name: true },
    });
    return rows.map((h) => ({ date: toYmd(new Date(h.holiday_date.getUTCFullYear(), h.holiday_date.getUTCMonth(), h.holiday_date.getUTCDate())), name: h.name }));
  }

  async managedProjectIds(empId: number): Promise<number[]> {
    const rows = await this.prisma.projects.findMany({
      where: { project_manager_id: empId, deleted_at: null },
      select: { project_id: true },
    });
    return rows.map((r) => r.project_id);
  }

  async peopleFor(projectIds: number[] | null): Promise<TimesheetPerson[]> {
    if (projectIds !== null && projectIds.length === 0) return [];
    const scope =
      projectIds === null
        ? Prisma.empty
        : Prisma.sql`AND e.emp_id IN (
            SELECT m.employee_id FROM project_members m
            WHERE m.deleted_at IS NULL AND m.project_id IN (${Prisma.join(projectIds)})
          )`;
    const rows: any[] = await this.prisma.$queryRaw`
      SELECT e.emp_id, e.name FROM employees e
      WHERE e.deleted_at IS NULL AND e.status = 'Active' ${scope}
      ORDER BY e.name
    `;
    return rows.map((r) => ({ emp_id: Number(r.emp_id), name: String(r.name) }));
  }

  async employeeName(empId: number): Promise<string | null> {
    const e = await this.prisma.employees.findFirst({ where: { emp_id: empId, deleted_at: null }, select: { name: true } });
    return e?.name ?? null;
  }
}
