import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import type { DayPlanRepository, PlanLookup } from '../../domain/ports/day-plan.repository.port';
import { buildPlan, toPlanShift, type DayPlan, type ExcusedPart } from '../../domain/services/day-plan';
import { PrismaAppSettingsRepository } from './prisma-app-settings.repository';

@Injectable()
export class PrismaDayPlanRepository implements DayPlanRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: PrismaAppSettingsRepository,
  ) {}

  async load(empIds: number[], from: string, to: string): Promise<PlanLookup> {
    const ids = empIds.length ? empIds : [0];
    const [s, roster, partial] = await Promise.all([
      this.settings.getAttendanceSettings(),
      this.prisma.$queryRaw<Array<{ emp_id: number; d: string; shift_id: number | null }>>`
        SELECT emp_id, to_char(work_date, 'YYYY-MM-DD') AS d, shift_id FROM attendance_shift_roster
        WHERE work_date BETWEEN ${from}::date AND ${to}::date AND emp_id IN (${Prisma.join(ids)})`,
      this.prisma.$queryRaw<Array<{ emp_id: number; d: string; partial_kind: string; minutes: number }>>`
        SELECT emp_id, to_char(from_date, 'YYYY-MM-DD') AS d, partial_kind, minutes FROM attendance_requests
        WHERE kind = 'partial_day' AND status = 'approved' AND from_date BETWEEN ${from}::date AND ${to}::date AND emp_id IN (${Prisma.join(ids)})`,
    ]);
    const rosterOf = new Map(roster.map((r) => [`${r.emp_id}|${r.d}`, r.shift_id]));
    const excusedOf = new Map<string, ExcusedPart[]>();
    for (const p of partial) excusedOf.set(`${p.emp_id}|${p.d}`, [...(excusedOf.get(`${p.emp_id}|${p.d}`) ?? []), p]);
    const shiftById = new Map(s.shifts.map((x) => [x.shift_id, x]));
    const holidays = new Map(s.holidays.map((h) => [h.date, h.name]));
    const standard = s.default_shift ?? s.shifts[0] ?? null;

    const plan = (empId: number, date: string): DayPlan => {
      const key = `${empId}|${date}`;
      const rostered = rosterOf.has(key);
      const own = shiftById.get(rosterOf.get(key) ?? s.employee_shifts[String(empId)] ?? -1) ?? null;
      const custom = own ? null : s.employee_working_hours[String(empId)];
      const shift = own ?? standard;
      // The same order as getEmployeeWorkingMinutes: own shift, own hours, then the default shift
      const hours = custom
        ? { full: custom.full_day_hours, half: custom.half_day_hours, grace: custom.grace_minutes ?? s.working_hours_grace_minutes }
        : shift
          ? { full: shift.full_day_hours, half: shift.half_day_hours, grace: shift.late_arrival_grace_minutes ?? s.working_hours_grace_minutes }
          : { full: s.default_working_hours.full_day_hours, half: s.default_working_hours.half_day_hours, grace: s.working_hours_grace_minutes };
      return buildPlan({
        shift: toPlanShift(shift),
        hours: { full: Math.round(hours.full * 60), half: Math.round(hours.half * 60), grace: hours.grace },
        isOff: rostered ? rosterOf.get(key) === null : !s.working_days.includes(new Date(`${date}T00:00:00Z`).getUTCDay()),
        rostered,
        excused: excusedOf.get(key) ?? [],
      });
    };
    return { plan, holiday: (d) => holidays.get(d) ?? null };
  }
}
