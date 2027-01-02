import { lateMinutes, statsPeriods, teamAverages, viewMember } from './team-overview';
import type { TeamMemberDay } from '../ports/team-attendance.repository.port';

const at = (t: string) => new Date(`2026-11-16T${t}:00+05:30`);
const shift = { startMinutes: 570, graceMinutes: 15 };
const workday = { isWeeklyOff: false, isHoliday: false };
const member = (x: Partial<TeamMemberDay>): TeamMemberDay => ({
  empId: 1, name: 'A', employeeCode: null, designation: null, checkInAt: null, checkOutAt: null, checkInMode: 'Web',
  onBreak: false, breakMinutes: 0, productionMinutes: 0, leaveType: null, leavePart: null, ...x,
});

describe('team overview', () => {
  it('is late only after the grace time, counted from the shift start', () => {
    expect(lateMinutes(at('09:45'), shift)).toBe(0);
    expect(lateMinutes(at('09:46'), shift)).toBe(16);
  });
  it('says where each person is', () => {
    expect(viewMember(member({}), shift, workday, at('11:00')).state).toBe('not_in');
    expect(viewMember(member({ checkInAt: at('09:30') }), shift, workday, at('11:00')).state).toBe('working');
    expect(viewMember(member({ checkInAt: at('09:30'), onBreak: true }), shift, workday, at('11:00')).state).toBe('on_break');
    expect(viewMember(member({ checkInAt: at('09:30'), checkOutAt: at('18:30') }), shift, workday, at('11:00')).state).toBe('done');
    expect(viewMember(member({ leavePart: 'FULL_DAY' }), shift, workday, at('11:00')).state).toBe('on_leave');
    expect(viewMember(member({}), shift, { isWeeklyOff: true, isHoliday: false }, at('11:00')).state).toBe('weekly_off');
  });
  it('does not call somebody on first-half leave late', () => {
    expect(viewMember(member({ checkInAt: at('14:00'), leavePart: 'FIRST_HALF' }), shift, workday, at('11:00')).late_minutes).toBe(0);
  });
  it('counts the time of somebody who is still in, without the breaks', () => {
    expect(viewMember(member({ checkInAt: at('09:30'), breakMinutes: 20 }), shift, workday, at('11:00')).worked_minutes).toBe(70);
    expect(viewMember(member({ checkInAt: at('09:30'), checkOutAt: at('18:30'), productionMinutes: 480 }), shift, workday, at('19:00')).worked_minutes).toBe(480);
    expect(viewMember(member({}), shift, workday, at('11:00')).worked_minutes).toBe(0);
  });
  it('cuts the weeks on Sunday and leaves today out', () => {
    // Wednesday 18 November 2026
    expect(statsPeriods(new Date('2026-11-18T10:00:00+05:30'))).toEqual({
      week: { from: '2026-11-15', to: '2026-11-17' },
      last_week: { from: '2026-11-08', to: '2026-11-14' },
      month: { from: '2026-11-01', to: '2026-11-17' },
      last_30: { from: '2026-10-19', to: '2026-11-17' },
    });
  });
  it('averages finished days and has no percentage without any', () => {
    expect(teamAverages([], () => shift)).toEqual({ avg_minutes: 0, on_time_pct: null });
    expect(teamAverages([
      { empId: 1, checkInAt: at('09:30'), productionMinutes: 480 },
      { empId: 2, checkInAt: at('10:30'), productionMinutes: 420 },
    ], () => shift)).toEqual({ avg_minutes: 450, on_time_pct: 50 });
  });
});
