import { CloneTaskUseCase } from './clone-task.use-case';
import { AssigneeValidationError, TaskPermissionDeniedError } from '../../domain/errors/task.errors';
import { TaskEntity } from '../../domain/entities/task.entity';

function makeTask(overrides: Partial<TaskEntity> = {}): TaskEntity {
  return {
    task_id: 10,
    task_code: 'PWA-10',
    title: 'Original issue',
    description: 'Some description',
    priority: 'high',
    task_type_id: null,
    task_type_label: null,
    due_date: null,
    start_date: null,
    allocated_minutes: 120,
    stage: 'in_progress',
    review_note: null,
    requested_at: null,
    completed_at: null,
    completed_by: null,
    self_approved: false,
    project_id: 1,
    project_no: 'PRJ-001',
    project_manager_id: 2,
    row_version: 1,
    created_at: new Date(),
    created_by: 2,
    created_by_name: null,
    completed_by_name: null,
    hold_reason: null,
    source: 'project',
    parent_task_id: null,
    lead_employee_id: 3,
    has_sub_tasks: false,
    other_task_type: null,
    started_at: null,
    actual_minutes: 60,
    is_timer_running: false,
    timer_started_at: null,
    work_logs: [],
    sprint_id: 5,
    qa_assignee_id: 4,
    story_points: 5,
    issue_type_id: 20,
    issue_type_code: 'story',
    issue_type_label: 'Story',
    epic_id: 7,
    fix_version_id: null,
    assignees: [{ task_assignee_id: 1, task_id: 10, employee_id: 3, name: 'Dev', email: 'dev@test.com', avatar_url: null }],
    sub_tasks: [],
    ...overrides,
  };
}

describe('CloneTaskUseCase', () => {
  it('clones an issue with default CLONE - summary and include flags', async () => {
    const src = makeTask();
    const cloned = makeTask({ task_id: 11, task_code: 'PWA-11', title: 'CLONE - Original issue', stage: 'assigned', sprint_id: null, actual_minutes: 0 });
    const getDetail = { execute: jest.fn().mockResolvedValue({ task: src }) } as any;
    const repo = { cloneTask: jest.fn().mockResolvedValue(cloned) } as any;

    const uc = new CloneTaskUseCase(getDetail, repo);
    const res = await uc.execute({ taskId: 10, actorEmpId: 2, isAdmin: false });

    expect(res.task_code).toBe('PWA-11');
    expect(repo.cloneTask).toHaveBeenCalledWith(10, {
      title: 'CLONE - Original issue',
      include_subtasks: true,
      include_links: true,
      include_labels_components: true,
      actor_emp_id: 2,
    });
  });

  it('rejects non-PM non-Admin users from cloning a project issue', async () => {
    const src = makeTask({ project_manager_id: 2 });
    const getDetail = { execute: jest.fn().mockResolvedValue({ task: src }) } as any;
    const repo = { cloneTask: jest.fn() } as any;

    const uc = new CloneTaskUseCase(getDetail, repo);
    await expect(uc.execute({ taskId: 10, actorEmpId: 99, isAdmin: false })).rejects.toThrow(
      TaskPermissionDeniedError,
    );
    expect(repo.cloneTask).not.toHaveBeenCalled();
  });

  it('rejects cloning a sub-task directly', async () => {
    const sub = makeTask({ parent_task_id: 1 });
    const getDetail = { execute: jest.fn().mockResolvedValue({ task: sub }) } as any;
    const repo = { cloneTask: jest.fn() } as any;

    const uc = new CloneTaskUseCase(getDetail, repo);
    await expect(uc.execute({ taskId: 10, actorEmpId: 1, isAdmin: true })).rejects.toThrow(
      AssigneeValidationError,
    );
  });
});
