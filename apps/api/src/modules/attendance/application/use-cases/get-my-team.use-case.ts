import type { Clock } from '../../domain/ports/clock.port';
import type { DayPlanRepository } from '../../domain/ports/day-plan.repository.port';
import type { WorkRequestRepository } from '../../domain/ports/work-request.repository.port';
import type { TeamAttendanceRepository } from '../../domain/ports/team-attendance.repository.port';
import { istDate } from '../../domain/services/regularization-rules';
import { statsPeriods, teamAverages, viewMember, type StatsPeriod, type TeamMemberView, type TeamShift } from '../../domain/services/team-overview';

export interface MyTeamResult {
  date: string;
  members: TeamMemberView[];
  summary: { total: number; in: number; not_in: number; on_leave: number; late: number; remote: number };
  stats: { avg_minutes: number; on_time_pct: number | null };
  period_stats: Record<StatsPeriod, { avg_minutes: number; on_time_pct: number | null }>;
  /** Everything waiting for this person; the two kinds are listed on their own tabs */
  pending_approvals: number;
  pending_regularizations: number;
  pending_requests: number;
}

export class GetMyTeamUseCase {
  constructor(
    private readonly teamRepo: TeamAttendanceRepository,
    private readonly plans: DayPlanRepository,
    private readonly requests: WorkRequestRepository,
    private readonly clock: Clock,
  ) {}

  async execute(managerId: number, isAdmin: boolean): Promise<MyTeamResult> {
    const now = this.clock.now();
    const date = istDate(now);
    const periods = statsPeriods(now);
    const from = Object.values(periods).reduce((min, p) => (p.from < min ? p.from : min), date);
    const [team, pending, waiting] = await Promise.all([
      this.teamRepo.findTeamDay(managerId, date),
      this.teamRepo.countWaitingForApproval(managerId, isAdmin),
      this.requests.countWaiting(managerId, isAdmin),
    ]);
    const ids = team.map((m) => m.empId);
    const [finished, look] = await Promise.all([this.teamRepo.findFinishedDays(ids, from, date), this.plans.load(ids, from, date)]);

    // An approved late arrival moves the start; a day off has no start to be late for
    const shiftOf = (empId: number, day: string): TeamShift => {
      const p = look.plan(empId, day);
      return { startMinutes: p.isOff || look.holiday(day) ? 24 * 60 : p.shift.start + p.excusedLate, graceMinutes: p.shift.lateGrace };
    };
    const members = team.map((m) => viewMember(m, shiftOf(m.empId, date), { isWeeklyOff: look.plan(m.empId, date).isOff, isHoliday: Boolean(look.holiday(date)) }, now));

    const averages = (p: StatsPeriod) =>
      teamAverages(finished.filter((d) => istDate(d.checkInAt) >= periods[p].from && istDate(d.checkInAt) <= periods[p].to), shiftOf);

    return {
      date,
      members,
      summary: {
        total: members.length,
        in: members.filter((m) => m.state === 'working' || m.state === 'on_break' || m.state === 'done').length,
        not_in: members.filter((m) => m.state === 'not_in').length,
        on_leave: members.filter((m) => m.state === 'on_leave').length,
        late: members.filter((m) => m.late_minutes > 0).length,
        remote: members.filter((m) => m.check_in_mode && m.check_in_mode !== 'Web').length,
      },
      stats: averages('last_30'),
      period_stats: { week: averages('week'), last_week: averages('last_week'), month: averages('month'), last_30: averages('last_30') },
      pending_approvals: pending + waiting,
      pending_regularizations: pending,
      pending_requests: waiting,
    };
  }
}
