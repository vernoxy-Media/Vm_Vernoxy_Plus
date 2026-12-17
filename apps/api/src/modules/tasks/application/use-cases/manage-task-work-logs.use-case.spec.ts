import { ManageTaskWorkLogsUseCase, notifyOverrun } from './manage-task-work-logs.use-case';
import {
  AssigneeValidationError,
  TaskPermissionDeniedError,
  TaskWorkLogNotFoundError,
} from '../../domain/errors/task.errors';

// PM = 10, lead = 20, dev (assignee) = 30, QA = 40, outsider = 99
function task(overrides: Record<string, unknown> = {}): any {
  return {
    task_id: 1,
    task_code: 'PRJ-1',
    title: 'Checkout',
    stage: 'in_progress',
    project_id: 5,
    project_manager_id: 10,
    lead_employee_id: 20,
    qa_assignee_id: 40,
    issue_type_code: 'task',
    assignees: [{ employee_id: 30 }],
    ...overrides,
  };
}

function setup(t = task(), log: any = { work_log_id: 7, task_id: 1, employee_id: 30, employee_name: 'Dev', duration_minutes: 60, category: 'development' }) {
  const getTaskDetail = { execute: jest.fn().mockResolvedValue({ task: t }) };
  const mutation = { work_log_id: 7, task_id: 1, actual_minutes: 90, overrun_task_ids: [] as number[] };
  const workLogRepo = {
    getCategoryHistory: jest.fn().mockResolvedValue({ hasQaFailHistory: false, hasReopenHistory: false }),
    findById: jest.fn().mockResolvedValue(log),
    createWorkLog: jest.fn().mockResolvedValue(mutation),
    updateWorkLog: jest.fn().mockResolvedValue(mutation),
    softDeleteWorkLog: jest.fn().mockResolvedValue(mutation),
  };
  const taskRepo = { findById: jest.fn().mockResolvedValue(t), getTaskProjectManagerId: jest.fn().mockResolvedValue(10) };
  const notif = { executeMany: jest.fn().mockResolvedValue(undefined) };
  const settings = { getSettings: jest.fn().mockResolvedValue({ working_hours_per_day: 8, working_days_per_week: 5 }) };
  const uc = new ManageTaskWorkLogsUseCase(getTaskDetail as any, workLogRepo as any, taskRepo as any, notif as any, settings as any);
  return { uc, workLogRepo, notif, taskRepo };
}

const actor = (id: number, isAdmin = false) => ({ actorEmpId: id, actorName: 'X', isAdmin });

describe('ManageTaskWorkLogsUseCase', () => {
  it('logs the caller\'s own time with Jira duration and a history line', async () => {
    const { uc, workLogRepo } = setup();
    await uc.create({ ...actor(30), taskId: 1, duration: '1h 30m', description: '  wiring  ' });
    const [input, remaining] = workLogRepo.createWorkLog.mock.calls[0];
    expect(input).toMatchObject({ employee_id: 30, duration_minutes: 90, category: 'development', source: 'manual', description: 'wiring', allow_completed: false });
    expect(input.history_summary).toBe('Logged 1h 30m (Development)');
    expect(remaining).toEqual({ mode: 'auto' });
  });

  it('uses 1d = working hours per day', async () => {
    const { uc, workLogRepo } = setup();
    await uc.create({ ...actor(30), taskId: 1, duration: '1d' });
    expect(workLogRepo.createWorkLog.mock.calls[0][0].duration_minutes).toBe(480);
  });

  it('defaults to QA for the tester while In QA', async () => {
    const { uc, workLogRepo } = setup(task({ stage: 'in_qa' }));
    await uc.create({ ...actor(40), taskId: 1, duration: '45m' });
    expect(workLogRepo.createWorkLog.mock.calls[0][0].category).toBe('qa');
  });

  it('rejects bad durations, future start and unknown categories', async () => {
    const { uc } = setup();
    await expect(uc.create({ ...actor(30), taskId: 1, duration: 'abc' })).rejects.toBeInstanceOf(AssigneeValidationError);
    await expect(uc.create({ ...actor(30), taskId: 1, duration: '1h', started_at: new Date(Date.now() + 3_600_000).toISOString() })).rejects.toBeInstanceOf(AssigneeValidationError);
    await expect(uc.create({ ...actor(30), taskId: 1, duration: '1h', category: 'design' as any })).rejects.toBeInstanceOf(AssigneeValidationError);
  });

  it('"Set to" needs a valid remaining estimate', async () => {
    const { uc, workLogRepo } = setup();
    await expect(uc.create({ ...actor(30), taskId: 1, duration: '1h', remaining_mode: 'set' })).rejects.toBeInstanceOf(AssigneeValidationError);
    await uc.create({ ...actor(30), taskId: 1, duration: '1h', remaining_mode: 'set', remaining_duration: '2h' });
    expect(workLogRepo.createWorkLog.mock.calls[0][1]).toEqual({ mode: 'set', set_minutes: 120 });
  });

  it('Done issue: only PM/Admin, and only with a reason', async () => {
    const done = task({ stage: 'completed' });
    const { uc, workLogRepo } = setup(done);
    await expect(uc.create({ ...actor(30), taskId: 1, duration: '1h', reason: 'late entry' })).rejects.toBeInstanceOf(TaskPermissionDeniedError);
    await expect(uc.create({ ...actor(10), taskId: 1, duration: '1h' })).rejects.toBeInstanceOf(AssigneeValidationError);
    await uc.create({ ...actor(10), taskId: 1, duration: '1h', reason: 'late entry' });
    expect(workLogRepo.createWorkLog.mock.calls[0][0]).toMatchObject({ allow_completed: true, history_reason: 'late entry' });
  });

  it('edit/delete: author, PM and Admin only', async () => {
    const { uc, workLogRepo } = setup();
    await expect(uc.update({ ...actor(99), taskId: 1, workLogId: 7, duration: '2h' })).rejects.toBeInstanceOf(TaskPermissionDeniedError);
    await expect(uc.remove({ ...actor(20), taskId: 1, workLogId: 7 })).rejects.toBeInstanceOf(TaskPermissionDeniedError);
    await uc.update({ ...actor(30), taskId: 1, workLogId: 7, duration: '2h' });
    expect(workLogRepo.updateWorkLog.mock.calls[0][1].history_summary).toBe('Updated work log (1h → 2h)');
    await uc.remove({ ...actor(10), taskId: 1, workLogId: 7 });
    expect(workLogRepo.softDeleteWorkLog.mock.calls[0][1].history_summary).toBe('Deleted work log of Dev (1h, Development)');
    await uc.remove({ ...actor(1, true), taskId: 1, workLogId: 7 });
  });

  it('a log of another task is not found', async () => {
    const { uc } = setup(task(), { work_log_id: 7, task_id: 2, employee_id: 30, duration_minutes: 60, category: 'development' });
    await expect(uc.update({ ...actor(30), taskId: 1, workLogId: 7, duration: '2h' })).rejects.toBeInstanceOf(TaskWorkLogNotFoundError);
  });

  it('overrun alert goes once to assignees, lead and PM, never to the actor', async () => {
    const { taskRepo, notif } = setup();
    await notifyOverrun(taskRepo as any, notif as any, [1], 30);
    const recipients = notif.executeMany.mock.calls[0][0].map((n: any) => n.recipient_id).sort();
    expect(recipients).toEqual([10, 20]);
    expect(notif.executeMany.mock.calls[0][0][0].kind).toBe('task_overrun');
  });
});
