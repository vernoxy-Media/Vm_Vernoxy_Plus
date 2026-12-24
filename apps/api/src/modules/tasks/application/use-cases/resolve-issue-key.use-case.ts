import { TaskNotFoundError } from '../../domain/errors/task.errors';
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export class ResolveIssueKeyUseCase {
  constructor(
    private readonly taskRepo: TaskRepositoryPort,
    private readonly getTaskDetail: GetTaskDetailUseCase,
  ) {}

  async execute(key: string, actorEmpId: number, isAdmin: boolean) {
    const resolved = await this.taskRepo.resolveIssueKey(key);
    if (!resolved) {
      throw new TaskNotFoundError(0);
    }
    const { task } = await this.getTaskDetail.execute(resolved.task_id, actorEmpId, isAdmin);
    return {
      task_id: task.task_id,
      project_id: task.project_id,
      task_code: task.task_code,
    };
  }
}
