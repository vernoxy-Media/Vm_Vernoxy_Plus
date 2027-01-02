import { TaskEntity } from '../../domain/entities/task.entity';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import { UpdateTaskUseCase } from './update-task.use-case';

const task = (over: Partial<TaskEntity>): TaskEntity =>
  ({ task_id: 1, task_code: 'TSK-1', title: 'Parent', stage: 'assigned', allocated_minutes: 300, has_sub_tasks: true, start_date: null, due_date: null, assignees: [], story_points: null, ...over }) as TaskEntity;

async function savedMinutes(existing: TaskEntity, sent: number | undefined) {
  const update = jest.fn().mockResolvedValue(existing);
  const repo = { findById: jest.fn().mockResolvedValue(existing), update, updateTask: update } as unknown as TaskRepositoryPort;
  const useCase = new UpdateTaskUseCase(repo, {} as never, { execute: jest.fn() } as never);
  await useCase.execute({ taskId: 1, actor_emp_id: 1, title: 'Parent', allocated_minutes: sent });
  const input = update.mock.calls[0]!.find((a: unknown) => a !== null && typeof a === 'object' && 'title' in (a as object));
  return (input as { allocated_minutes?: number }).allocated_minutes;
}

describe('hours of a task with sub tasks', () => {
  const subs = [task({ task_id: 2, allocated_minutes: 120 }), task({ task_id: 3, allocated_minutes: 180 })];

  it('ignores hours sent for the parent when it already equals the sum', async () => {
    expect(await savedMinutes(task({ sub_tasks: subs }), 60)).toBeUndefined();
  });

  it('puts back the sum when the parent was overwritten earlier', async () => {
    expect(await savedMinutes(task({ sub_tasks: subs, allocated_minutes: 60 }), undefined)).toBe(300);
  });

  it('still saves the hours of a task without sub tasks', async () => {
    expect(await savedMinutes(task({ has_sub_tasks: false }), 90)).toBe(90);
  });
});
