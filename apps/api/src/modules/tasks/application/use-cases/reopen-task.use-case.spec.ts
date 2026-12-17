import {
  AssigneeValidationError,
  InvalidStageTransitionError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { TaskEntity } from '../../domain/entities/task.entity';
import { ConvertQuickTaskUseCase } from './convert-quick-task.use-case';
import { CreateTaskUseCase } from './create-task.use-case';
import { MoveTaskStageUseCase } from './move-task-stage.use-case';
import { ReopenTaskUseCase } from './reopen-task.use-case';

const makeTask = (overrides: Partial<TaskEntity> = {}): TaskEntity => ({
  task_id: 1,
  task_code: 'TSK-2026-0001',
  title: 'Test Task',
  description: null,
  priority: 'medium',
  task_type_id: null,
  task_type_label: null,
  issue_type_id: 10,
  issue_type_code: 'task',
  issue_type_label: 'Task',
  epic_id: null,
  epic_key: null,
  epic_name: null,
  epic_color: null,
  rank: 'n',
  start_date: null,
  due_date: null,
  allocated_minutes: null,
  stage: 'completed',
  review_note: null,
  requested_at: new Date(),
  completed_at: new Date(),
  completed_by: 2,
  completed_by_name: 'PM',
  self_approved: false,
  row_version: 1,
  created_at: new Date(),
  created_by: 10, // Reporter
  created_by_name: 'Reporter',
  project_id: 100,
  sprint_id: 5,
  hold_reason: null,
  source: 'project',
  has_sub_tasks: false,
  lead_employee_id: null,
  lead_employee_name: null,
  other_task_type: null,
  parent_task_id: null,
  started_at: null,
  actual_minutes: 0,
  is_timer_running: false,
  timer_started_at: null,
  work_logs: [],
  assignees: [
    {
      task_assignee_id: 1,
      task_id: 1,
      employee_id: 20, // Assignee
      name: 'Assignee',
      email: 'assignee@vernoxy.com',
      avatar_url: null,
    },
  ],
  ...overrides,
});

describe('Feature 2.6: Reopen, Reporter Approval, Quick Create & Convert', () => {
  it('allows Reporter, PM, or Admin to reopen completed task with reason, rejects others/blank reason/non-completed', async () => {
    const task = makeTask();
    const reopened = makeTask({ stage: 'in_progress', completed_at: null, completed_by: null, review_note: 'Bug returned' });
    const reopenedParent = makeTask({ task_id: 50, task_code: 'TSK-2026-0050', stage: 'in_progress', completed_at: null, completed_by: null });

    const taskRepo: any = {
      findById: jest.fn().mockResolvedValue(task),
      getTaskProjectManagerId: jest.fn().mockResolvedValue(30),
      reopenTask: jest.fn().mockResolvedValue({ task: reopened, reopenedParent }),
    };
    const notif: any = { executeMany: jest.fn().mockResolvedValue([]) };
    const uc = new ReopenTaskUseCase(taskRepo, notif);

    // Pure assignee (not reporter, not PM, not Admin) denied
    await expect(
      uc.execute({ taskId: 1, reason: 'Still broken', actorEmpId: 20, actorName: 'Assignee', isAdmin: false }),
    ).rejects.toThrow(TaskPermissionDeniedError);

    // Reporter with blank reason rejected
    await expect(
      uc.execute({ taskId: 1, reason: '   ', actorEmpId: 10, actorName: 'Reporter', isAdmin: false }),
    ).rejects.toThrow(AssigneeValidationError);

    // Reporter reopens successfully
    const res = await uc.execute({
      taskId: 1,
      reason: 'Bug returned',
      actorEmpId: 10,
      actorName: 'Reporter',
      isAdmin: false,
    });
    expect(res.task.stage).toBe('in_progress');
    expect(taskRepo.reopenTask).toHaveBeenCalledWith(1, {
      reason: 'Bug returned',
      actor_emp_id: 10,
      actor_name: 'Reporter',
    });

    // Reject reopening a non-completed task
    taskRepo.findById.mockResolvedValueOnce(makeTask({ stage: 'in_progress' }));
    await expect(
      uc.execute({ taskId: 1, reason: 'Reopen?', actorEmpId: 30, actorName: 'PM', isAdmin: false }),
    ).rejects.toThrow(InvalidStageTransitionError);
  });

  it('enforces reporter self-approval only for personal quick tasks and notifies reporter on request', async () => {
    const personalQuick = makeTask({
      source: 'quick',
      project_id: null,
      stage: 'requested',
      completed_at: null,
      completed_by: null,
      created_by: 10,
      assignees: [{ task_assignee_id: 1, task_id: 1, employee_id: 10, name: 'Creator', email: 'c@v.com', avatar_url: null }],
    });
    const projectSelfAssigned = makeTask({
      source: 'quick',
      project_id: 100,
      stage: 'requested',
      completed_at: null,
      completed_by: null,
      created_by: 10,
      assignees: [{ task_assignee_id: 1, task_id: 1, employee_id: 10, name: 'Creator', email: 'c@v.com', avatar_url: null }],
    });
    const projectAssignedToOther = makeTask({
      source: 'quick',
      project_id: 100,
      stage: 'requested',
      completed_at: null,
      completed_by: null,
      created_by: 10,
      assignees: [{ task_assignee_id: 1, task_id: 1, employee_id: 20, name: 'Dev', email: 'd@v.com', avatar_url: null }],
    });

    const taskRepo: any = {
      findById: jest.fn(),
      getTaskProjectManagerId: jest.fn().mockResolvedValue(30),
      moveStage: jest.fn().mockImplementation(async (_id, input) => ({ ...personalQuick, stage: input.target_stage })),
    };
    const approverResolver: any = { getAdminApproverIds: jest.fn().mockResolvedValue([]) };
    const notif: any = { execute: jest.fn(), executeMany: jest.fn().mockResolvedValue([]) };
    const moveUc = new MoveTaskStageUseCase(taskRepo, approverResolver, notif);

    // 1. Personal quick task: creator IS assignee -> self-approval allowed
    taskRepo.findById.mockResolvedValueOnce(personalQuick);
    await moveUc.execute({ taskId: 1, targetStage: 'completed', actorEmpId: 10, actorName: 'Creator', isAdmin: false });
    expect(taskRepo.moveStage).toHaveBeenLastCalledWith(
      1,
      expect.objectContaining({ target_stage: 'completed', self_approved: true }),
    );

    // 2. Project task where creator IS assignee & not PM/Admin -> self-approval blocked
    taskRepo.findById.mockResolvedValueOnce(projectSelfAssigned);
    await expect(
      moveUc.execute({ taskId: 1, targetStage: 'completed', actorEmpId: 10, actorName: 'Creator', isAdmin: false }),
    ).rejects.toThrow(TaskPermissionDeniedError);

    // 3. Project task where creator is NOT assignee -> Reporter can approve (self_approved = false)
    taskRepo.findById.mockResolvedValueOnce(projectAssignedToOther);
    await moveUc.execute({ taskId: 1, targetStage: 'completed', actorEmpId: 10, actorName: 'Reporter', isAdmin: false });
    expect(taskRepo.moveStage).toHaveBeenLastCalledWith(
      1,
      expect.objectContaining({ target_stage: 'completed', self_approved: false }),
    );
  });

  it('allows quick create with NULL allocated_minutes & task_type_id and converts personal quick task to project', async () => {
    const taskRepo: any = {
      getNextTaskCode: jest.fn().mockResolvedValue('TSK-2026-0099'),
      createTask: jest.fn().mockImplementation(async (input) => makeTask({ ...input, task_id: 99 })),
      findById: jest.fn(),
      convertQuickTask: jest.fn().mockResolvedValue(makeTask({ task_id: 99, source: 'project', project_id: 100 })),
    };
    const empDir: any = { validateActiveEmployees: jest.fn().mockResolvedValue(true) };
    const clock: any = { now: () => new Date('2026-12-17T00:00:00Z') };
    const notif: any = { executeMany: jest.fn().mockResolvedValue([]) };

    const createUc = new CreateTaskUseCase(taskRepo, empDir, clock, notif);
    const created = await createUc.execute({
      title: 'Quick issue',
      creator_emp_id: 10,
      assignee_ids: [20],
      project_id: 100,
      source: 'quick',
      allow_optional_estimate: true,
    });
    expect(created.allocated_minutes).toBeNull();
    expect(created.task_type_id).toBeNull();
    expect(taskRepo.createTask).toHaveBeenCalledWith(
      expect.objectContaining({ project_id: 100, assignee_ids: [20], allocated_minutes: null, task_type_id: null }),
    );

    const personalQuick = makeTask({
      task_id: 99,
      source: 'quick',
      project_id: null,
      stage: 'in_progress',
      created_by: 10,
      assignees: [{ task_assignee_id: 1, task_id: 99, employee_id: 10, name: 'Creator', email: 'c@v.com', avatar_url: null }],
    });
    taskRepo.findById.mockResolvedValueOnce(personalQuick);
    const projectScope: any = {
      getAccessibleProject: jest.fn().mockResolvedValue({
        project_id: 100,
        project_no: 'PRJ-1',
        project_name: 'Pulse',
        is_pm: false,
        member_ids: [10, 20],
        members: [{ emp_id: 10, name: 'Creator' }],
      }),
    };
    const convertUc = new ConvertQuickTaskUseCase(taskRepo, projectScope, notif);
    const converted = await convertUc.execute({
      taskId: 99,
      project_id: 100,
      actorEmpId: 10,
      isAdmin: false,
    });
    expect(converted.source).toBe('project');
    expect(converted.project_id).toBe(100);
  });
});
