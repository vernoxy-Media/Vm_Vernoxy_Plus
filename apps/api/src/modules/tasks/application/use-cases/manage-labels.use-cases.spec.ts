import {
  TaskLabelValidationError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { TaskLabelRepositoryPort } from '../../domain/ports/task-label.repository.port';
import { TaskAudienceService } from '../services/task-audience.service';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';
import {
  AttachTaskLabelUseCase,
  DetachTaskLabelUseCase,
} from './manage-task-labels.use-case';

describe('Task Labels use cases', () => {
  const projectTask = {
    task_id: 50,
    task_code: 'TSK-2026-0050',
    title: 'Project completed task',
    stage: 'completed',
    project_id: 9,
    project_manager_id: 2,
    lead_employee_id: 3,
    qa_assignee_id: 4,
    assignees: [{ employee_id: 5, name: 'Dev', email: 'dev@x.com', avatar_url: null }],
  };

  function makeMocks(taskOverride: Record<string, unknown> = {}) {
    const getTaskDetail = {
      execute: jest.fn().mockResolvedValue({ task: { ...projectTask, ...taskOverride }, history: [] }),
    } as unknown as GetTaskDetailUseCase;

    const label = {
      label_id: 11,
      project_id: 9,
      name: 'Backend',
      color: '#0052CC',
      description: null,
    };

    const labelRepo: jest.Mocked<TaskLabelRepositoryPort> = {
      listProjectLabels: jest.fn().mockResolvedValue([label]),
      findLabelById: jest.fn().mockResolvedValue(label),
      createProjectLabel: jest.fn().mockResolvedValue(label),
      updateProjectLabel: jest.fn().mockResolvedValue(label),
      softDeleteProjectLabel: jest.fn().mockResolvedValue(undefined),
      listTaskLabels: jest.fn().mockResolvedValue([]),
      attachLabelToTask: jest.fn().mockResolvedValue([label]),
      detachLabelFromTask: jest.fn().mockResolvedValue([]),
      listVisibleLabelNamesForEmployee: jest.fn().mockResolvedValue(['Backend']),
    };

    const taskAudience = {
      getTaskProjectAndViewers: jest
        .fn()
        .mockResolvedValue({ project_id: 9, viewer_emp_ids: [1, 2, 3, 4, 5] }),
    } as unknown as jest.Mocked<TaskAudienceService>;

    return { getTaskDetail, labelRepo, taskAudience };
  }

  it('rejects attaching labels to personal/quick tasks (project_id null)', async () => {
    const { getTaskDetail, labelRepo, taskAudience } = makeMocks({ project_id: null });
    const uc = new AttachTaskLabelUseCase(getTaskDetail, labelRepo, taskAudience);

    await expect(
      uc.execute({ taskId: 50, labelId: 11, actorEmpId: 5, isAdmin: false }),
    ).rejects.toThrow(TaskLabelValidationError);
  });

  it('allows QA assignee/assignee/PM/Admin to attach and detach labels on a COMPLETED project task', async () => {
    const { getTaskDetail, labelRepo, taskAudience } = makeMocks();
    const attach = new AttachTaskLabelUseCase(getTaskDetail, labelRepo, taskAudience);
    const detach = new DetachTaskLabelUseCase(getTaskDetail, labelRepo, taskAudience);

    const attached = await attach.execute({
      taskId: 50,
      labelId: 11,
      actorEmpId: 4, // qa_assignee
      isAdmin: false,
    });
    expect(attached.labels).toHaveLength(1);
    expect(attached.viewer_emp_ids).toEqual([1, 2, 3, 4, 5]);

    const detached = await detach.execute({
      taskId: 50,
      labelId: 11,
      actorEmpId: 5, // assignee
      isAdmin: false,
    });
    expect(detached.labels).toEqual([]);
  });

  it('rejects attaching labels from a different project or by non-collaborator', async () => {
    const { getTaskDetail, labelRepo, taskAudience } = makeMocks();
    const uc = new AttachTaskLabelUseCase(getTaskDetail, labelRepo, taskAudience);

    await expect(
      uc.execute({ taskId: 50, labelId: 11, actorEmpId: 77, isAdmin: false }),
    ).rejects.toThrow(TaskPermissionDeniedError);

    labelRepo.findLabelById.mockResolvedValueOnce({
      label_id: 99,
      project_id: 123,
      name: 'Other',
      color: '#00875A',
      description: null,
    });
    await expect(
      uc.execute({ taskId: 50, labelId: 99, actorEmpId: 5, isAdmin: false }),
    ).rejects.toThrow(TaskLabelValidationError);
  });
});
