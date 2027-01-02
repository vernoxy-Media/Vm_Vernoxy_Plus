import { buildProjectTimeReport, type TimeReportBugEntry, type TimeReportFilters } from './time-report';

const filters = (over: Partial<TimeReportFilters> = {}) => ({ from: null, to: null, employeeId: null, category: null, sprintId: null, ...over }) as TimeReportFilters;
const entry = (over: Partial<TimeReportBugEntry>): TimeReportBugEntry => ({
  bug_id: 1, bug_code: 'BUG-1', title: 'Broken', status: 'done', rework_count: 1, employee_id: 7, employee_name: 'Dev',
  kind: 'development', rework: false, seconds: 3600, started_at: new Date('2026-12-10T05:00:00Z'), ...over,
});
const entries = [entry({}), entry({ rework: true, seconds: 1800 }), entry({ kind: 'qa', employee_id: 8, employee_name: 'Tester', seconds: 900 })];

describe('bugs in the project time report', () => {
  it('adds fixing, rework and testing to the totals, the bug and the people', () => {
    const r = buildProjectTimeReport(3, filters(), [], [], entries);
    expect(r.totals).toMatchObject({ logged_minutes: 105, bug_fix_minutes: 90, qa_minutes: 15, bug_work_minutes: 105 });
    expect(r.bugs).toEqual([expect.objectContaining({ bug_code: 'BUG-1', fix_minutes: 90, rework_minutes: 30, qa_minutes: 15 })]);
    expect(r.by_person.map((p) => [p.name, p.logged_minutes])).toEqual([['Dev', 90], ['Tester', 15]]);
  });

  it('follows the person, category, date and sprint filters', () => {
    const total = (f: Partial<TimeReportFilters>) => buildProjectTimeReport(3, filters(f), [], [], entries).totals.logged_minutes;
    expect(total({ employeeId: 8 })).toBe(15);
    expect(total({ category: 'qa' })).toBe(15);
    expect(total({ from: new Date('2026-12-11T00:00:00Z') })).toBe(0);
    expect(total({ sprintId: 4 })).toBe(0);
  });
});
