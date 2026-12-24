import { UpdateTaskIssueTypeUseCase } from './update-task-issue-type.use-case';
import { AssigneeValidationError } from '../../domain/errors/task.errors';
import { TaskEntity } from '../../domain/entities/task.entity';

function makeTask(overrides: Partial<TaskEntity> = {}): TaskEntity {
  return {
    task_id: 10,
    task_code: 'PWA-10',
    title: 'Issue',
    description: null,
    priority: 'medium',
    task_type_id: null,
    task_type_label: null,
    due_date: null,
    start_date: null,
    allocated_minutes: null,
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
    lead_employee_id: null,
    has_sub_tasks: false,
    other_task_type: null,
    started_at: null,
    actual_minutes: 0,
    is_timer_running: false,
    timer_started_at: null,
    work_logs: [],
    sprint_id: 5,
    qa_assignee_id: null,
    story_points: null,
    issue_type_id: null,
    epic_id: 7,
    fix_version_id: null,
    assignees: [{ task_assignee_id: 1, task_id: 10, employee_id: 3, name: 'Dev', email: 'd@t.com', avatar_url: null }],
    sub_tasks: [],
    ...overrides,
  };
}

describe('UpdateTaskIssueTypeUseCase (convert type)', () => {
  it('refuses converting an issue with sub-tasks into a sub-task', async () => {
    const task = makeTask({ has_sub_tasks: true });
    const uc = new UpdateTaskIssueTypeUseCase(
      { execute: jest.fn().mockResolvedValue({ task }) } as any,
      { findById: jest.fn() } as any,
    );
    await expect(
      uc.execute({ taskId: 10, convertToSubtask: true, parentTaskId: 20, actorEmpId: 2, isAdmin: false }),
    ).rejects.toThrow(AssigneeValidationError);
  });

  it('refuses converting to a sub-task of a different project or completed parent', async () => {
    const task = makeTask({ project_id: 1 });
    const otherProjParent = makeTask({ task_id: 20, project_id: 2 });
    const uc = new UpdateTaskIssueTypeUseCase(
      { execute: jest.fn().mockResolvedValue({ task }) } as any,
      { findById: jest.fn().mockResolvedValue(otherProjParent) } as any,
    );
    await expect(
      uc.execute({ taskId: 10, convertToSubtask: true, parentTaskId: 20, actorEmpId: 2, isAdmin: false }),
    ).rejects.toThrow(AssigneeValidationError);
  });

  it('converts a top-level task to a sub-task of a valid parent', async () => {
    const task = makeTask({ project_id: 1 });
    const parent = makeTask({ task_id: 20, task_code: 'PWA-20', project_id: 1, sprint_id: 9 });
    const converted = makeTask({ parent_task_id: 20, sprint_id: 9, issue_type_code: 'subtask' });
    const repo = {
      findById: jest.fn().mockResolvedValue(parent),
      convertTaskHierarchyType: jest.fn().mockResolvedValue(converted),
    } as any;
    const uc = new UpdateTaskIssueTypeUseCase(
      { execute: jest.fn().mockResolvedValue({ task }) } as any,
      repo,
    );
    const res = await uc.execute({
      taskId: 10,
      convertToSubtask: true,
      parentTaskId: 20,
      actorEmpId: 3,
      isAdmin: false,
    });
    expect(res.parent_task_id).toBe(20);
    expect(repo.convertTaskHierarchyType).toHaveBeenCalledWith(10, expect.objectContaining({
      convert_to_subtask: true,
      parent_task_id: 20,
    }));
  });

  it('converts a sub-task back to a top-level Story/Task', async () => {
    const sub = makeTask({ task_id: 15, parent_task_id: 10, sprint_id: 9, epic_id: 7 });
    const converted = makeTask({ task_id: 15, parent_task_id: null, sprint_id: 9, epic_id: 7, issue_type_id: 21 });
    const repo = {
      getIssueTypeOption: jest.fn().mockResolvedValue({ lookup_id: 21, code: 'story', label: 'Story' }),
      convertTaskHierarchyType: jest.fn().mockResolvedValue(converted),
    } as any;
    const uc = new UpdateTaskIssueTypeUseCase(
      { execute: jest.fn().mockResolvedValue({ task: sub }) } as any,
      repo,
    );
    const res = await uc.execute({
      taskId: 15,
      convertToSubtask: false,
      issueTypeId: 21,
      actorEmpId: 3,
      isAdmin: false,
    });
    expect(res.parent_task_id).toBeNull();
    expect(res.sprint_id).toBe(9);
  });
});
