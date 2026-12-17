import { BulkTasksUseCase } from './bulk-tasks.use-case';
import type { TaskEntity } from '../../domain/entities/task.entity';

const makeTask = (overrides: Partial<TaskEntity> = {}): TaskEntity => ({
  task_id: 1,
  task_code: 'TSK-1',
  title: 'Sample',
  description: null,
  priority: 'medium',
  task_type_id: 1,
  task_type_label: 'Dev',
  issue_type_id: 2,
  issue_type_code: 'task',
  issue_type_label: 'Task',
  epic_id: null,
  epic_key: null,
  epic_name: null,
  epic_color: null,
  rank: '002710',
  start_date: null,
  due_date: null,
  allocated_minutes: 60,
  stage: 'assigned',
  review_note: null,
  hold_reason: null,
  source: 'project',
  parent_task_id: null,
  project_id: 10,
  project_manager_id: 50,
  lead_employee_id: null,
  qa_assignee_id: null,
  story_points: 3,
  has_sub_tasks: false,
  other_task_type: null,
  started_at: null,
  actual_minutes: 0,
  is_timer_running: false,
  timer_started_at: null,
  work_logs: [],
  requested_at: null,
  completed_at: null,
  completed_by: null,
  completed_by_name: null,
  self_approved: false,
  row_version: 1,
  created_at: new Date(),
  created_by: 50,
  created_by_name: 'PM',
  assignees: [{ task_assignee_id: 1, task_id: 1, employee_id: 20, name: 'Dev', email: 'd@x.com', avatar_url: null }],
  labels: [],
  ...overrides,
});

describe('BulkTasksUseCase', () => {
  const buildSut = (tasks: Record<number, TaskEntity>, viewers: Record<number, number[]>, isAdmin = false) => {
    const taskRepo: any = {
      findById: jest.fn(async (id: number) => tasks[id] ?? null),
      getTaskProjectManagerId: jest.fn(async (id: number) => tasks[id]?.project_manager_id ?? null),
      getProjectActiveMemberIds: jest.fn(async () => [20, 50]),
      getSprintInfo: jest.fn(async (id: number) => ({ sprint_id: id, project_id: 10, sprint_name: 'S1', status: 'active' })),
      getIssueTypeOption: jest.fn(async () => ({ lookup_id: 5, code: 'bug', label: 'Bug' })),
      moveTaskSprint: jest.fn(async (id: number) => tasks[id]),
      softDeleteTask: jest.fn(async () => undefined),
      getSubTasks: jest.fn(async () => []),
    };
    const taskAudience: any = {
      getTaskProjectAndViewers: jest.fn(async (id: number) => ({
        project_id: tasks[id]?.project_id ?? null,
        viewer_emp_ids: viewers[id] ?? [],
      })),
    };
    const accessPolicy: any = { canManageTasks: jest.fn(async () => isAdmin) };
    const updateTaskUseCase: any = { execute: jest.fn(async () => undefined) };
    const moveTaskStageUseCase: any = { execute: jest.fn(async () => undefined) };
    const updateStoryPointsUseCase: any = { execute: jest.fn(async () => undefined) };
    const updateIssueTypeUseCase: any = { execute: jest.fn(async () => undefined) };
    const updateEpicUseCase: any = { execute: jest.fn(async () => undefined) };
    const attachLabelUseCase: any = { execute: jest.fn(async () => undefined) };
    const detachLabelUseCase: any = { execute: jest.fn(async () => undefined) };

    const uc = new BulkTasksUseCase(
      taskRepo,
      taskAudience,
      accessPolicy,
      updateTaskUseCase,
      moveTaskStageUseCase,
      updateStoryPointsUseCase,
      updateIssueTypeUseCase,
      updateEpicUseCase,
      attachLabelUseCase,
      detachLabelUseCase,
    );
    return { uc, taskRepo, updateTaskUseCase, updateStoryPointsUseCase };
  };

  it('skips hidden/unviewable tasks, locked completed tasks, and unauthorized items in preview without mutating DB', async () => {
    const t1 = makeTask({ task_id: 1, task_code: 'TSK-1', stage: 'assigned' });
    const t2 = makeTask({ task_id: 2, task_code: 'TSK-2', stage: 'completed' });
    const t3 = makeTask({ task_id: 3, task_code: 'TSK-3', stage: 'assigned' }); // hidden from emp 20

    const { uc, updateStoryPointsUseCase } = buildSut(
      { 1: t1, 2: t2, 3: t3 },
      { 1: [20, 50], 2: [20, 50], 3: [50] },
    );

    const preview = await uc.execute(
      {
        task_ids: [1, 2, 3],
        action: 'update',
        updates: { story_points: 5 },
        actorEmpId: 20,
        actorName: 'Dev',
      },
      'preview',
    );

    expect(preview.total).toBe(3);
    expect(preview.updated_count).toBe(1);
    expect(preview.skipped_count).toBe(2);
    expect(preview.results.map((r) => [r.task_id, r.status])).toEqual([
      [1, 'will_update'],
      [2, 'will_skip'],
      [3, 'will_skip'],
    ]);
    expect(updateStoryPointsUseCase.execute).not.toHaveBeenCalled();
  });

  it('denies assignees from editing priority/sprint/delete while letting PM apply partial batch cleanly', async () => {
    const t1 = makeTask({ task_id: 1 });
    const t2 = makeTask({ task_id: 2, stage: 'completed' });
    const { uc, updateTaskUseCase } = buildSut(
      { 1: t1, 2: t2 },
      { 1: [20, 50], 2: [20, 50] },
    );

    // Non-PM assignee cannot change priority
    const devTry = await uc.execute(
      { task_ids: [1], updates: { priority: 'high' }, actorEmpId: 20, actorName: 'Dev' },
      'apply',
    );
    expect(devTry.updated_count).toBe(0);
    expect(devTry.skipped_count).toBe(1);

    // PM updates t1 and skips locked t2
    const pmRes = await uc.execute(
      { task_ids: [1, 2], updates: { priority: 'high' }, actorEmpId: 50, actorName: 'PM' },
      'apply',
    );
    expect(pmRes.updated_count).toBe(1);
    expect(pmRes.skipped_count).toBe(1);
    expect(updateTaskUseCase.execute).toHaveBeenCalledTimes(1);
  });
});
