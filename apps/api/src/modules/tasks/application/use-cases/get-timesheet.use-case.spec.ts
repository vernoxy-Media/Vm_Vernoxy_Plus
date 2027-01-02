import { TaskPermissionDeniedError } from '../../domain/errors/task.errors';
import type { TimesheetRepositoryPort } from '../../domain/ports/timesheet.repository.port';
import { buildTimesheet, mondayOf, toYmd } from '../../domain/services/timesheet';
import { GetTimesheetUseCase } from './get-timesheet.use-case';

const log = (task_id: number, day: string, minutes: number) => ({
  task_id,
  task_code: `T-${task_id}`,
  title: `Task ${task_id}`,
  project_id: 1,
  project_name: 'P',
  day,
  minutes,
});

describe('timesheet domain', () => {
  it('mondayOf snaps any day to the Monday of its week', () => {
    expect(toYmd(mondayOf('2026-12-17'))).toBe('2026-12-14'); // Thursday
    expect(toYmd(mondayOf('2026-12-20'))).toBe('2026-12-14'); // Sunday
    expect(toYmd(mondayOf('2026-12-14'))).toBe('2026-12-14');
    expect(() => mondayOf('17-12-2026')).toThrow();
  });

  it('builds rows, day totals, weekends and holidays', () => {
    const sheet = buildTimesheet({
      employeeId: 7,
      employeeName: 'Dev',
      weekStart: mondayOf('2026-12-14'),
      logs: [log(1, '2026-12-14', 60), log(1, '2026-12-14', 30), log(2, '2026-12-16', 240), log(1, '2026-12-25', 999)],
      holidays: [{ date: '2026-12-16', name: 'Festival' }],
      workingDaysPerWeek: 5,
    });
    expect(sheet.week_start).toBe('2026-12-14');
    expect(sheet.week_end).toBe('2026-12-20');
    expect(sheet.rows.map((r) => r.task_id)).toEqual([2, 1]); // biggest first; out-of-week log ignored
    expect(sheet.rows[1].minutes[0]).toBe(90);
    expect(sheet.days[2]).toMatchObject({ is_non_working: true, holiday_name: 'Festival', total_minutes: 240 });
    expect(sheet.days.map((d) => d.is_non_working)).toEqual([false, false, true, false, false, true, true]);
    expect(sheet.total_minutes).toBe(330);
  });
});

describe('unusually long days', () => {
  it('marks a day with more than 16 hours, not one with exactly 16', () => {
    const sheet = buildTimesheet({
      employeeId: 7,
      employeeName: 'Dev',
      weekStart: mondayOf('2026-12-14'),
      logs: [log(1, '2026-12-14', 16 * 60), log(1, '2026-12-15', 20 * 60), log(2, '2026-12-15', 259)],
      holidays: [],
      workingDaysPerWeek: 5,
    });
    expect(sheet.days.map((d) => d.is_unusually_long)).toEqual([false, true, false, false, false, false, false]);
    expect(sheet.total_minutes).toBe(16 * 60 + 20 * 60 + 259);
  });
});

describe('GetTimesheetUseCase', () => {
  const repo = (managed: number[] = []): jest.Mocked<TimesheetRepositoryPort> => ({
    logsFor: jest.fn().mockResolvedValue([]),
    holidays: jest.fn().mockResolvedValue([]),
    managedProjectIds: jest.fn().mockResolvedValue(managed),
    peopleFor: jest.fn().mockResolvedValue([{ emp_id: 9, name: 'Other' }]),
    employeeName: jest.fn().mockResolvedValue('Someone'),
    directReports: jest.fn().mockResolvedValue([]),
  });

  it('an employee sees only their own week', async () => {
    const r = repo();
    const res = await new GetTimesheetUseCase(r).execute({ viewerEmpId: 5, isAdmin: false });
    expect(r.logsFor).toHaveBeenCalledWith(5, expect.any(Date), expect.any(Date), null);
    expect(res.people).toEqual([{ emp_id: 5, name: 'Someone' }]);
    await expect(new GetTimesheetUseCase(r).execute({ viewerEmpId: 5, isAdmin: false, employeeId: 9 })).rejects.toBeInstanceOf(
      TaskPermissionDeniedError,
    );
  });

  it('a PM sees others only on the projects they manage', async () => {
    const r = repo([3, 4]);
    const res = await new GetTimesheetUseCase(r).execute({ viewerEmpId: 5, isAdmin: false, employeeId: 9 });
    expect(r.logsFor).toHaveBeenCalledWith(9, expect.any(Date), expect.any(Date), [3, 4]);
    expect(res.scoped_to_managed_projects).toBe(true);
  });

  it('a reporting manager sees the whole week of their own people, whatever the project', async () => {
    const r = repo();
    r.directReports.mockResolvedValue([{ emp_id: 9, name: 'Report' }]);
    const res = await new GetTimesheetUseCase(r).execute({ viewerEmpId: 5, isAdmin: false, employeeId: 9 });
    expect(r.logsFor).toHaveBeenCalledWith(9, expect.any(Date), expect.any(Date), null);
    expect(res.scoped_to_managed_projects).toBe(false);
    expect(res.people.map((p) => p.emp_id)).toContain(9);
    await expect(new GetTimesheetUseCase(r).execute({ viewerEmpId: 5, isAdmin: false, employeeId: 12 })).rejects.toBeInstanceOf(TaskPermissionDeniedError);
  });

  it('an admin sees anyone, unscoped', async () => {
    const r = repo();
    const res = await new GetTimesheetUseCase(r).execute({ viewerEmpId: 5, isAdmin: true, employeeId: 9 });
    expect(r.logsFor).toHaveBeenCalledWith(9, expect.any(Date), expect.any(Date), null);
    expect(r.peopleFor).toHaveBeenCalledWith(null);
    expect(res.scoped_to_managed_projects).toBe(false);
  });
});
