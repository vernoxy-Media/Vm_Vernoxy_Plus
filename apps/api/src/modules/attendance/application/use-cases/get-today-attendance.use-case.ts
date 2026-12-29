import { AttendanceRepository } from '../../domain/ports/attendance.repository.port';
import type { DayPlanRepository } from '../../domain/ports/day-plan.repository.port';
import { Clock } from '../../domain/ports/clock.port';
import { formatWorkDate } from '../../domain/services/attendance-calculations';
import {
  buildTodayBlock,
  TodayAttendanceBlock,
} from '../../domain/services/today-block-builder';
import { loadLeaveForToday } from './leave-for-today';

export class GetTodayAttendanceUseCase {
  constructor(
    private readonly attendanceRepo: AttendanceRepository,
    private readonly clock: Clock,
    private readonly plans?: DayPlanRepository,
  ) {}

  async execute(empId: number, timezone = 'Asia/Kolkata'): Promise<TodayAttendanceBlock> {
    const now = this.clock.now();
    const workDate = formatWorkDate(now, timezone);

    const existingDay = await this.attendanceRepo.findDayByEmpAndDate(empId, workDate);
    const { leave, pendingLeave } = await loadLeaveForToday(this.attendanceRepo, empId, workDate);
    const plan = (await this.plans?.load([empId], workDate, workDate))?.plan(empId, workDate);
    const isWeeklyOff = plan ? plan.isOff : [0, 6].includes(new Date(workDate).getUTCDay());

    let breaks: any[] = [];
    let openBreak: any = null;

    if (existingDay) {
      breaks = await this.attendanceRepo.findBreaksByAttendanceId(existingDay.attendanceId);
      openBreak = await this.attendanceRepo.findOpenBreak(existingDay.attendanceId);
    }

    return buildTodayBlock({
      now,
      timezone,
      attendanceDay: existingDay,
      breaks,
      openBreak,
      isWeeklyOff,
      leave,
      pendingLeave,
      ...(plan ? { fullDayMinutes: plan.fullDayMinutes, halfDayMinutes: plan.halfDayMinutes } : {}),
    });
  }
}
