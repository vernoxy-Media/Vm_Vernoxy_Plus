import type {
  TaskCategoryTotals,
  TaskWorkLogEntryEntity,
} from '../../domain/entities/task-work-log.entity';
import type { TaskWorkLogRepositoryPort } from '../../domain/ports/task-work-log.repository.port';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export interface GetTaskWorkLogsResult {
  task_id: number;
  include_subtasks: boolean;
  items: TaskWorkLogEntryEntity[];
  totals: TaskCategoryTotals;
}

export class GetTaskWorkLogsUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly workLogRepo: TaskWorkLogRepositoryPort,
  ) {}

  async execute(
    taskId: number,
    actorEmpId: number,
    isAdmin: boolean,
    includeSubTasks = false,
  ): Promise<GetTaskWorkLogsResult> {
    await this.getTaskDetail.execute(taskId, actorEmpId, isAdmin);
    const [items, totals] = await Promise.all([
      this.workLogRepo.listByTask(taskId, includeSubTasks),
      this.workLogRepo.getCategoryTotals(taskId, includeSubTasks),
    ]);
    return {
      task_id: taskId,
      include_subtasks: includeSubTasks,
      items,
      totals,
    };
  }
}
