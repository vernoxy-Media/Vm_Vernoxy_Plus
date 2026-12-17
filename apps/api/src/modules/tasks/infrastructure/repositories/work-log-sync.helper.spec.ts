import {
  recomputeTaskActualMinutesTx,
  recordTimerSessionTx,
} from './work-log-sync.helper';

function makeTx(options?: {
  hasQaFail?: boolean;
  hasReopen?: boolean;
  sumTotal?: number;
}) {
  let inserted: any = null;
  let sumTotal = options?.sumTotal ?? 0;

  const tx: any = {
    $executeRaw: jest.fn(async () => 1),
    $queryRaw: jest.fn(async (strings: TemplateStringsArray) => {
      const sql = strings.join(' ');
      if (sql.includes('activity_logs')) {
        return [
          {
            has_qa_fail: Boolean(options?.hasQaFail),
            has_reopen: Boolean(options?.hasReopen),
          },
        ];
      }
      if (sql.includes('SUM(duration_minutes)')) {
        return [{ total: sumTotal }];
      }
      return [];
    }),
    task_work_logs: {
      create: jest.fn(async ({ data }: any) => {
        inserted = data;
        sumTotal += data.duration_minutes;
        return { work_log_id: 101 };
      }),
    },
  };

  return { tx, getInserted: () => inserted };
}

describe('work-log-sync.helper', () => {
  it('skips inserting a work log when timer session is under 30 seconds', async () => {
    const { tx, getInserted } = makeTx({ sumTotal: 12 });
    const res = await recordTimerSessionTx(tx, {
      taskId: 5,
      actorEmpId: 1,
      startedByEmpId: 1,
      stage: 'in_progress',
      qaAssigneeId: null,
      assigneeIds: [1],
      leadEmployeeId: null,
      issueTypeCode: 'task',
      startedAt: new Date('2026-12-17T10:00:00Z'),
      endedAt: new Date('2026-12-17T10:00:29Z'),
      elapsedSeconds: 29,
      note: 'Quick check',
    });

    expect(res.loggedMinutes).toBe(0);
    expect(res.workLogId).toBeNull();
    expect(res.newActualMinutes).toBe(12);
    expect(getInserted()).toBeNull();
  });

  it('logs 1m minimum for 30s-89s timer sessions and credits startedByEmpId with qa category in in_qa', async () => {
    const { tx, getInserted } = makeTx({ sumTotal: 10 });
    const res = await recordTimerSessionTx(tx, {
      taskId: 5,
      actorEmpId: 99,
      startedByEmpId: 7,
      stage: 'in_qa',
      qaAssigneeId: 7,
      assigneeIds: [1],
      leadEmployeeId: null,
      issueTypeCode: 'task',
      startedAt: new Date('2026-12-17T10:00:00Z'),
      endedAt: new Date('2026-12-17T10:00:45Z'),
      elapsedSeconds: 45,
      note: 'Stopped by PM',
    });

    expect(res.loggedMinutes).toBe(1);
    expect(res.workLogId).toBe(101);
    expect(res.category).toBe('qa');
    expect(res.newActualMinutes).toBe(11);
    expect(getInserted()).toMatchObject({
      task_id: 5,
      employee_id: 7,
      category: 'qa',
      duration_minutes: 1,
      source: 'timer',
      description: 'Stopped by PM',
      created_by: 99,
    });
  });

  it('uses bug_fix category for Bug issue type or reopened tasks', async () => {
    const { tx, getInserted } = makeTx({ hasReopen: true, sumTotal: 0 });
    const res = await recordTimerSessionTx(tx, {
      taskId: 9,
      actorEmpId: 2,
      startedByEmpId: 2,
      stage: 'in_progress',
      qaAssigneeId: 8,
      assigneeIds: [2],
      leadEmployeeId: null,
      issueTypeCode: 'story',
      startedAt: new Date('2026-12-17T10:00:00Z'),
      endedAt: new Date('2026-12-17T10:02:00Z'),
      elapsedSeconds: 120,
    });

    expect(res.loggedMinutes).toBe(2);
    expect(res.category).toBe('bug_fix');
    expect(getInserted()?.category).toBe('bug_fix');
  });

  it('recomputeTaskActualMinutesTx returns exact COALESCE SUM', async () => {
    const { tx } = makeTx({ sumTotal: 75 });
    expect(await recomputeTaskActualMinutesTx(tx, 42)).toBe(75);
  });
});
