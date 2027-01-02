import { computeBugTimes, totalBugSeconds } from './bug-time';
import { buildTimesheet } from './timesheet';

describe('bugs in the timesheet', () => {
  it('keeps a bug and a task with the same id on separate rows', () => {
    const base = { title: 'x', project_id: 1, project_name: 'P', day: '2026-12-07', minutes: 30 };
    const sheet = buildTimesheet({
      weekStart: '2026-12-07',
      holidays: [],
      logs: [
        { ...base, task_id: 5, task_code: 'TSK-5' },
        { ...base, task_id: null, bug_id: 5, task_code: 'BUG-5', minutes: 45 },
      ],
    } as unknown as Parameters<typeof buildTimesheet>[0]);
    expect(sheet.rows.map((r) => [r.task_code, r.bug_id, r.total_minutes]).sort()).toEqual([['BUG-5', 5, 45], ['TSK-5', null, 30]]);
  });

  it('has no seconds for a bug nobody has worked on', () => {
    expect(totalBugSeconds(computeBugTimes([]), new Date())).toBe(0);
  });
});
