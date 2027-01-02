import {
  defaultWorkLogCategory,
  loggedSeconds,
  minutesAfter,
  phaseOf,
  qaSeconds,
  roundTimerSecondsToMinutes,
  stoppedNote,
  timeByEmployee,
  timeByEmployeeFromRows,
  timerRunner,
} from './work-time';

const log = (action: string, employee_id: number, duration_seconds?: number, employee_name = `E${employee_id}`) => ({ action, employee_id, employee_name, duration_seconds });

describe('work-time', () => {
  describe('qaSeconds', () => {
    it('counts only the time the tester logged in QA, while the total keeps both', () => {
      const logs = [log('finish', 1, 600), { ...log('pause', 2, 120), phase: 'qa' }, { ...log('pause', 2, 30), phase: 'qa' }];
      expect(qaSeconds(logs)).toBe(150);
      expect(loggedSeconds(logs)).toBe(750);
      expect(qaSeconds(null)).toBe(0);
    });

    it('marks work done in QA only', () => {
      expect(phaseOf('in_qa')).toBe('qa');
      expect(phaseOf('in_progress')).toBeUndefined();
    });
  });

  describe('minutesAfter', () => {
    it('does not round every short session up to a minute', () => {
      // 30 sessions of 10 seconds is 5 minutes, not 30
      const logs = Array.from({ length: 29 }, () => log('pause', 1, 10));
      expect(minutesAfter(logs, 29, 10)).toBe(5);
    });

    it('rounds only the total to the nearest minute', () => {
      expect(minutesAfter([], 0, 89)).toBe(1);
      expect(minutesAfter([], 0, 91)).toBe(2);
      expect(minutesAfter([], 0, 0)).toBe(0);
    });

    it('starts from the stored minutes for older tasks that have no log', () => {
      expect(minutesAfter([], 40, 120)).toBe(42);
    });

    it('prefers the exact log over stored minutes that were rounded up', () => {
      expect(minutesAfter([log('pause', 1, 60)], 25, 60)).toBe(2);
    });

    it('ignores a negative session', () => {
      expect(minutesAfter([], 0, -50)).toBe(0);
    });
  });

  describe('loggedSeconds', () => {
    it('adds only entries that carry a duration, and survives bad input', () => {
      expect(loggedSeconds([log('start', 1), log('pause', 1, 30), log('finish', 1, 90)])).toBe(120);
      expect(loggedSeconds(null)).toBe(0);
      expect(loggedSeconds('nope')).toBe(0);
    });
  });

  describe('timerRunner', () => {
    it('is the person who last started or resumed', () => {
      const logs = [log('start', 1), log('pause', 1, 10), log('resume', 2)];
      expect(timerRunner(logs)).toEqual({ id: 2, name: 'E2' });
    });
    it('is nobody when the timer was never started', () => {
      expect(timerRunner([])).toBeNull();
    });
  });

  describe('stoppedNote', () => {
    const actor = { id: 2, name: 'Asha' };
    it('names the person who stopped it when it was not the runner', () => {
      expect(stoppedNote('done for today', { id: 1, name: 'Ravi' }, actor)).toBe('Stopped by Asha — done for today');
      expect(stoppedNote(null, { id: 1, name: 'Ravi' }, actor)).toBe('Stopped by Asha');
    });
    it('keeps the plain note when the runner stopped it', () => {
      expect(stoppedNote('lunch', { id: 2, name: 'Asha' }, actor)).toBe('lunch');
      expect(stoppedNote('  ', null, actor)).toBeNull();
    });
  });

  describe('timeByEmployee', () => {
    it('adds each person\'s sessions separately', () => {
      const logs = [log('start', 1), log('pause', 1, 600), log('resume', 2), log('pause', 2, 300), log('resume', 1), log('finish', 1, 60)];
      const rows = timeByEmployee(logs).sort((a, b) => a.employee_id - b.employee_id);
      expect(rows).toEqual([
        { employee_id: 1, employee_name: 'E1', seconds: 660 },
        { employee_id: 2, employee_name: 'E2', seconds: 300 },
      ]);
    });
    it('ignores entries with no time', () => {
      expect(timeByEmployee([log('start', 1), log('pause', 1, 0)])).toEqual([]);
    });
  });

  describe('roundTimerSecondsToMinutes', () => {
    it('returns 0 for sessions under 30 seconds', () => {
      expect(roundTimerSecondsToMinutes(0)).toBe(0);
      expect(roundTimerSecondsToMinutes(1)).toBe(0);
      expect(roundTimerSecondsToMinutes(29)).toBe(0);
      expect(roundTimerSecondsToMinutes(-5)).toBe(0);
    });

    it('rounds 30 seconds and up to nearest minute (minimum 1m)', () => {
      expect(roundTimerSecondsToMinutes(30)).toBe(1);
      expect(roundTimerSecondsToMinutes(59)).toBe(1);
      expect(roundTimerSecondsToMinutes(89)).toBe(1);
      expect(roundTimerSecondsToMinutes(90)).toBe(2);
      expect(roundTimerSecondsToMinutes(3600)).toBe(60);
    });
  });

  describe('defaultWorkLogCategory', () => {
    it('1) returns qa when actor is QA assignee and stage is in_qa', () => {
      expect(
        defaultWorkLogCategory({
          stage: 'in_qa',
          qaAssigneeId: 10,
          actorEmpId: 10,
          assigneeIds: [10],
          issueTypeCode: 'bug',
        }),
      ).toBe('qa');
    });

    it('counts work on a testing task as qa, also for its developer, before the bug rule', () => {
      const base = { stage: 'in_progress', qaAssigneeId: null, actorEmpId: 20, assigneeIds: [20] };
      expect(defaultWorkLogCategory({ ...base, taskTypeCode: 'testing', issueTypeCode: 'task' })).toBe('qa');
      expect(defaultWorkLogCategory({ ...base, taskTypeCode: 'testing', issueTypeCode: 'bug' })).toBe('qa');
      expect(defaultWorkLogCategory({ ...base, taskTypeCode: 'development', issueTypeCode: 'task' })).toBe('development');
    });

    it('2) returns qa when actor is QA assignee and NOT an assignee or lead', () => {
      expect(
        defaultWorkLogCategory({
          stage: 'in_progress',
          qaAssigneeId: 10,
          actorEmpId: 10,
          assigneeIds: [20],
          leadEmployeeId: 20,
          issueTypeCode: 'bug',
        }),
      ).toBe('qa');
    });

    it('does NOT count dev time as qa when actor is both QA assignee and developer outside in_qa', () => {
      expect(
        defaultWorkLogCategory({
          stage: 'in_progress',
          qaAssigneeId: 10,
          actorEmpId: 10,
          assigneeIds: [10],
          issueTypeCode: 'task',
        }),
      ).toBe('development');
    });

    it('3) returns bug_fix for Bug issue type, QA fail history, or reopen history', () => {
      expect(
        defaultWorkLogCategory({
          stage: 'in_progress',
          actorEmpId: 20,
          assigneeIds: [20],
          issueTypeCode: 'bug',
        }),
      ).toBe('bug_fix');
      expect(
        defaultWorkLogCategory({
          stage: 'in_progress',
          actorEmpId: 20,
          assigneeIds: [20],
          hasQaFailHistory: true,
        }),
      ).toBe('bug_fix');
      expect(
        defaultWorkLogCategory({
          stage: 'in_progress',
          actorEmpId: 20,
          assigneeIds: [20],
          hasReopenHistory: true,
        }),
      ).toBe('bug_fix');
    });

    it('4) defaults to development otherwise', () => {
      expect(
        defaultWorkLogCategory({
          stage: 'in_progress',
          actorEmpId: 20,
          assigneeIds: [20],
          issueTypeCode: 'story',
        }),
      ).toBe('development');
    });
  });

  describe('timeByEmployeeFromRows', () => {
    it('aggregates relational task_work_logs minute rows per employee', () => {
      const rows = timeByEmployeeFromRows([
        { employee_id: 1, employee_name: 'Asha', category: 'development', duration_minutes: 30 },
        { employee_id: 2, employee_name: 'Ravi', category: 'qa', duration_minutes: 15 },
        { employee_id: 1, employee_name: 'Asha', category: 'bug_fix', duration_minutes: 45 },
      ]);
      expect(rows.sort((a, b) => a.employee_id - b.employee_id)).toEqual([
        { employee_id: 1, employee_name: 'Asha', seconds: 4500 },
        { employee_id: 2, employee_name: 'Ravi', seconds: 900 },
      ]);
    });
  });
});
