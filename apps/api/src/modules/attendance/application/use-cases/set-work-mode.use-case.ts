import type { AttendanceRepository } from '../../domain/ports/attendance.repository.port';
import type { Clock } from '../../domain/ports/clock.port';
import { formatWorkDate } from '../../domain/services/attendance-calculations';
import { NotWorkingError } from '../../domain/errors/attendance.errors';
import type { CheckInMode } from './punch-in.use-case';

/**
 * Says where today's work is done from. Signing in clocks a person in on its own, so most people are already clocked
 * in when they reach the attendance page and could never choose "work from home" at the clock-in itself.
 */
export class SetWorkModeUseCase {
  constructor(
    private readonly attendanceRepo: AttendanceRepository,
    private readonly clock: Clock,
  ) {}

  async execute(empId: number, mode: CheckInMode, timezone = 'Asia/Kolkata'): Promise<{ work_date: string; check_in_mode: CheckInMode }> {
    const workDate = formatWorkDate(this.clock.now(), timezone);
    if (!(await this.attendanceRepo.setCheckInMode(empId, workDate, mode))) {
      throw new NotWorkingError('You have not clocked in today.');
    }
    return { work_date: workDate, check_in_mode: mode };
  }
}
