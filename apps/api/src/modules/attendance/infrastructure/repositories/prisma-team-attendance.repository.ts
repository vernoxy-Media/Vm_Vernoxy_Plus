import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import type { TeamAttendanceRepository, TeamFinishedDay, TeamMemberDay } from '../../domain/ports/team-attendance.repository.port';

@Injectable()
export class PrismaTeamAttendanceRepository implements TeamAttendanceRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findTeamDay(managerId: number, date: string): Promise<TeamMemberDay[]> {
    const rows = await this.prisma.$queryRaw<any[]>`
      SELECT e.emp_id, e.name, e.employee_code, r.role_name,
             ad.check_in_at, ad.check_out_at, ad.check_in_mode, COALESCE(ad.production_minutes, 0)::int AS production_minutes,
             EXISTS (
               SELECT 1 FROM attendance_breaks b
               WHERE b.attendance_id = ad.attendance_id AND b.ended_at IS NULL AND b.deleted_at IS NULL
             ) AS on_break,
             COALESCE((
               SELECT floor(sum(extract(epoch FROM COALESCE(b.ended_at, now()) - b.started_at)) / 60)
               FROM attendance_breaks b WHERE b.attendance_id = ad.attendance_id AND b.deleted_at IS NULL
             ), 0)::int AS break_minutes,
             lv.name AS leave_type, lv.day_part AS leave_part
      FROM employees e
      LEFT JOIN roles r ON r.role_id = e.role_id
      LEFT JOIN attendance_days ad
        ON ad.emp_id = e.emp_id AND ad.work_date = ${date}::date AND ad.deleted_at IS NULL AND ad.day_status <> 'leave'
      LEFT JOIN LATERAL (
        SELECT t.name, d.day_part::text AS day_part FROM leave_request_days d
        JOIN leave_requests q ON q.request_id = d.request_id AND q.status IN ('APPROVED', 'CANCELLATION_REQUESTED')
        JOIN leave_types t ON t.leave_type_id = q.leave_type_id
        WHERE d.emp_id = e.emp_id AND d.leave_date = ${date}::date
        ORDER BY (d.day_part::text = 'FULL_DAY') DESC LIMIT 1
      ) lv ON true
      WHERE e.reporting_manager = ${managerId} AND e.emp_id <> ${managerId} AND e.status = 'Active' AND e.deleted_at IS NULL
      ORDER BY e.name ASC
    `;
    return rows.map((r) => ({
      empId: r.emp_id,
      name: r.name,
      employeeCode: r.employee_code ?? null,
      designation: r.role_name ?? null,
      checkInAt: r.check_in_at,
      checkOutAt: r.check_out_at,
      checkInMode: r.check_in_mode ?? null,
      onBreak: r.on_break === true,
      breakMinutes: r.break_minutes,
      productionMinutes: r.production_minutes,
      leaveType: r.leave_type ?? null,
      leavePart: r.leave_part ?? null,
    }));
  }

  async findFinishedDays(empIds: number[], from: string, to: string): Promise<TeamFinishedDay[]> {
    if (empIds.length === 0) return [];
    const rows = await this.prisma.attendance_days.findMany({
      where: { emp_id: { in: empIds }, deleted_at: null, check_out_at: { not: null }, work_date: { gte: new Date(from), lte: new Date(to) } },
      select: { emp_id: true, check_in_at: true, production_minutes: true },
    });
    return rows.map((r) => ({ empId: r.emp_id, checkInAt: r.check_in_at, productionMinutes: r.production_minutes }));
  }

  async countWaitingForApproval(empId: number, isAdmin: boolean): Promise<number> {
    const [row] = await this.prisma.$queryRaw<Array<{ n: number }>>`
      SELECT count(*)::int AS n FROM attendance_corrections c
      LEFT JOIN LATERAL (
        SELECT a.approver_id FROM attendance_correction_approvals a
        WHERE a.correction_id = c.correction_id AND a.action = 'pending' AND a.deleted_at IS NULL
        ORDER BY a.level ASC LIMIT 1
      ) cur ON true
      WHERE c.status = 'pending' AND c.deleted_at IS NULL AND c.emp_id <> ${empId}
        AND (${isAdmin} OR cur.approver_id = ${empId})
    `;
    return row?.n ?? 0;
  }
}
