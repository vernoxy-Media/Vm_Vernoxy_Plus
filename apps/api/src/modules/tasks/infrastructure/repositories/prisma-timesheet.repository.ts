import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import type { TimesheetPerson, TimesheetRepositoryPort } from '../../domain/ports/timesheet.repository.port';
import { toYmd, type TimesheetLogRow } from '../../domain/services/timesheet';
import { loadBugTimeEntries } from './bug-time.helper';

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
    const tasks: TimesheetLogRow[] = rows.map((r) => ({
      task_id: Number(r.task_id),
      task_code: String(r.task_code),
      title: String(r.title),
      project_id: r.project_id != null ? Number(r.project_id) : null,
      project_name: r.project_name ?? null,
      day: String(r.day),
      minutes: Number(r.minutes),
    }));
    return [...tasks, ...(await this.bugLogsFor(employeeId, from, to, onlyProjectIds))];
  }

  /** Work on bugs: timed stretches and manual entries, each on the day it started. */
  private async bugLogsFor(employeeId: number, from: Date, to: Date, onlyProjectIds: number[] | null): Promise<TimesheetLogRow[]> {
    if (onlyProjectIds?.length === 0) return [];
    // A stretch that started in this period has a history entry by this person in it
    const [touched, manual] = await Promise.all([
      this.prisma.activity_logs.findMany({
        where: { entity_type: 'BUG', performed_by: employeeId, performed_at: { gte: from, lt: to } },
        select: { entity_id: true },
        distinct: ['entity_id'],
      }),
      this.prisma.bug_work_logs.findMany({
        where: { employee_id: employeeId, deleted_at: null, started_at: { gte: from, lt: to } },
        select: { bug_id: true },
        distinct: ['bug_id'],
      }),
    ]);
    const ids = [...new Set([...touched.map((x) => x.entity_id), ...manual.map((x) => x.bug_id)])];
    if (ids.length === 0) return [];
    const bugs = await this.prisma.project_bugs.findMany({
      where: { bug_id: { in: ids }, deleted_at: null, ...(onlyProjectIds ? { project_id: { in: onlyProjectIds } } : {}) },
      select: { bug_id: true, bug_code: true, title: true, project_id: true, projects: { select: { project_name: true } } },
    });
    const byId = new Map(bugs.map((b) => [b.bug_id, b]));
    const cells = new Map<string, { bugId: number; day: string; seconds: number }>();
    for (const e of await loadBugTimeEntries(this.prisma, [...byId.keys()])) {
      if (e.employee_id !== employeeId || e.started_at < from || e.started_at >= to) continue;
      const day = toYmd(e.started_at);
      const key = `${e.bug_id}|${day}`;
      const cell = cells.get(key) ?? { bugId: e.bug_id, day, seconds: 0 };
      cell.seconds += e.seconds;
      cells.set(key, cell);
    }
    return [...cells.values()].map((c) => {
      const b = byId.get(c.bugId)!;
      return {
        task_id: null,
        bug_id: b.bug_id,
        task_code: b.bug_code,
        title: b.title,
        project_id: b.project_id,
        project_name: b.projects?.project_name ?? null,
        day: c.day,
        // Anything that was worked on shows, even when it took less than a minute
        minutes: Math.max(1, Math.round(c.seconds / 60)),
      };
    });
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

  async directReports(empId: number): Promise<TimesheetPerson[]> {
    return this.prisma.employees.findMany({
      where: { reporting_manager: empId, deleted_at: null, status: 'Active' },
      select: { emp_id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  async employeeName(empId: number): Promise<string | null> {
    const e = await this.prisma.employees.findFirst({ where: { emp_id: empId, deleted_at: null }, select: { name: true } });
    return e?.name ?? null;
  }
}
