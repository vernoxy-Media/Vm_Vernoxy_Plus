import type {
  TaskCategoryTotals,
  TaskWorkLogEntryEntity,
  WorkLogCategory,
} from '../../domain/entities/task-work-log.entity';
import { defaultWorkLogCategory } from '../../domain/services/work-time';
import type { TaskWorkLogRepositoryPort } from '../../domain/ports/task-work-log.repository.port';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export interface GetTaskWorkLogsResult {
  task_id: number;
  include_subtasks: boolean;
  items: TaskWorkLogEntryEntity[];
  totals: TaskCategoryTotals;
  default_category: WorkLogCategory;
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
    const { task } = await this.getTaskDetail.execute(taskId, actorEmpId, isAdmin);
    const [items, totals, hist] = await Promise.all([
      this.workLogRepo.listByTask(taskId, includeSubTasks),
      this.workLogRepo.getCategoryTotals(taskId, includeSubTasks),
      this.workLogRepo.getCategoryHistory(taskId),
    ]);
    const default_category = defaultWorkLogCategory({
      stage: task.stage,
      qaAssigneeId: task.qa_assignee_id ?? null,
      actorEmpId,
      assigneeIds: task.assignees.map((a) => a.employee_id),
      leadEmployeeId: task.lead_employee_id ?? null,
      issueTypeCode: task.issue_type_code ?? null,
      taskTypeCode: hist.taskTypeCode ?? null,
      hasQaFailHistory: hist.hasQaFailHistory,
      hasReopenHistory: hist.hasReopenHistory,
    });
    return {
      task_id: taskId,
      include_subtasks: includeSubTasks,
      items,
      totals,
      default_category,
    };
  }
}
