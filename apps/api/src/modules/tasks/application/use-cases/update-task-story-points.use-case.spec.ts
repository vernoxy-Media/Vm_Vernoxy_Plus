import {
  AssigneeValidationError,
  TaskCompletedLockedError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { UpdateTaskStoryPointsUseCase } from './update-task-story-points.use-case';

const baseTask = {
  task_id: 10,
  stage: 'in_progress',
  story_points: null as number | null,
  project_id: 1,
  project_manager_id: 2,
  assignees: [{ employee_id: 3 }],
  lead_employee_id: 4,
  qa_assignee_id: 5,
};

function setup(task: Partial<typeof baseTask> = {}) {
  const t = { ...baseTask, ...task };
  const getTaskDetail = { execute: jest.fn().mockResolvedValue({ task: t, history: [] }) };
  const taskRepo = { updateTask: jest.fn().mockImplementation(async (_id, input) => ({ ...t, story_points: input.story_points })) };
  const useCase = new UpdateTaskStoryPointsUseCase(getTaskDetail as any, taskRepo as any);
  return { useCase, taskRepo };
}

describe('UpdateTaskStoryPointsUseCase', () => {
  it.each([
    ['assignee', 3],
    ['lead', 4],
    ['QA assignee', 5],
    ['project manager', 2],
  ])('lets the %s estimate the task and writes a history note', async (_who, actor) => {
    const { useCase, taskRepo } = setup();
    const res = await useCase.execute({ taskId: 10, storyPoints: 5, actorEmpId: actor, isAdmin: false });
    expect(res.story_points).toBe(5);
    expect(taskRepo.updateTask).toHaveBeenCalledWith(10, {
      story_points: 5,
      story_points_history_note: 'Story points: None → 5',
      updated_by: actor,
    });
  });

  it('lets an admin estimate any task', async () => {
    const { useCase } = setup();
    await expect(useCase.execute({ taskId: 10, storyPoints: 3, actorEmpId: 99, isAdmin: true })).resolves.toBeDefined();
  });

  it('denies someone who is not on the task', async () => {
    const { useCase, taskRepo } = setup();
    await expect(useCase.execute({ taskId: 10, storyPoints: 3, actorEmpId: 77, isAdmin: false })).rejects.toBeInstanceOf(
      TaskPermissionDeniedError,
    );
    expect(taskRepo.updateTask).not.toHaveBeenCalled();
  });

  it('keeps approved tasks locked', async () => {
    const { useCase } = setup({ stage: 'completed' });
    await expect(useCase.execute({ taskId: 10, storyPoints: 3, actorEmpId: 3, isAdmin: false })).rejects.toBeInstanceOf(
      TaskCompletedLockedError,
    );
  });

  it('rejects a missing value and skips the write when nothing changes', async () => {
    const { useCase, taskRepo } = setup({ story_points: 8 });
    await expect(useCase.execute({ taskId: 10, storyPoints: undefined, actorEmpId: 3, isAdmin: false })).rejects.toBeInstanceOf(
      AssigneeValidationError,
    );
    await useCase.execute({ taskId: 10, storyPoints: 8, actorEmpId: 3, isAdmin: false });
    expect(taskRepo.updateTask).not.toHaveBeenCalled();
  });

  it('clears the estimate with null', async () => {
    const { useCase, taskRepo } = setup({ story_points: 8 });
    await useCase.execute({ taskId: 10, storyPoints: null, actorEmpId: 3, isAdmin: false });
    expect(taskRepo.updateTask).toHaveBeenCalledWith(10, expect.objectContaining({
      story_points: null,
      story_points_history_note: 'Story points: 8 → None',
    }));
  });
});
