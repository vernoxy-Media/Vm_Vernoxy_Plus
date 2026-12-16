import { TaskWatcherCandidate, TaskWatcherRepositoryPort } from '../../domain/ports/task-watcher.repository.port';
import { TaskWatcherListResult } from '../../domain/entities/task-watcher.entity';
import {
  TaskPermissionDeniedError,
  TaskWatcherValidationError,
} from '../../domain/errors/task.errors';
import { canManageOtherWatchers } from '../../domain/services/task-watcher-rules';
import { TaskAudienceService } from '../services/task-audience.service';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export interface TaskWatcherMutationResult {
  watchers: TaskWatcherListResult['watchers'];
  is_watching: boolean;
  can_manage: boolean;
  project_id: number | null;
  viewer_emp_ids: number[];
}

export class ListTaskWatchersUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly watcherRepo: TaskWatcherRepositoryPort,
  ) {}

  async execute(
    taskId: number,
    actorEmpId: number,
    isAdmin: boolean,
  ): Promise<TaskWatcherListResult> {
    const { task } = await this.getTaskDetail.execute(taskId, actorEmpId, isAdmin);
    const [watchers, isWatching] = await Promise.all([
      this.watcherRepo.listByTaskId(taskId),
      this.watcherRepo.isWatching(taskId, actorEmpId),
    ]);
    return {
      watchers,
      is_watching: isWatching,
      can_manage: canManageOtherWatchers({
        actorEmpId,
        isAdmin,
        projectManagerId: task.project_manager_id ?? null,
      }),
    };
  }
}

export class ListWatcherCandidatesUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly watcherRepo: TaskWatcherRepositoryPort,
    private readonly taskAudience: TaskAudienceService,
  ) {}

  async execute(
    taskId: number,
    actorEmpId: number,
    isAdmin: boolean,
  ): Promise<TaskWatcherCandidate[]> {
    const { task } = await this.getTaskDetail.execute(taskId, actorEmpId, isAdmin);
    const canManage = canManageOtherWatchers({
      actorEmpId,
      isAdmin,
      projectManagerId: task.project_manager_id ?? null,
    });
    if (!canManage) {
      throw new TaskPermissionDeniedError(
        'Only an Admin or Project Manager can manage other watchers',
      );
    }

    if (task.project_id != null) {
      return this.watcherRepo.listProjectEligibleWatcherCandidates(task.project_id);
    }
    return this.taskAudience.getMentionableEmployees(taskId);
  }
}

export class WatchTaskSelfUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly watcherRepo: TaskWatcherRepositoryPort,
    private readonly taskAudience: TaskAudienceService,
  ) {}

  async execute(
    taskId: number,
    actorEmpId: number,
    isAdmin: boolean,
  ): Promise<TaskWatcherMutationResult> {
    const { task } = await this.getTaskDetail.execute(taskId, actorEmpId, isAdmin);
    const actorName = (await this.watcherRepo.getEmployeeName(actorEmpId)) || 'Someone';
    const { watchers } = await this.watcherRepo.addWatcher({
      taskId,
      employeeId: actorEmpId,
      addedBy: actorEmpId,
      actorEmpId,
      historyNote: `${actorName} started watching`,
    });
    const { viewer_emp_ids } = await this.taskAudience.getTaskProjectAndViewers(taskId);
    return {
      watchers,
      is_watching: true,
      can_manage: canManageOtherWatchers({
        actorEmpId,
        isAdmin,
        projectManagerId: task.project_manager_id ?? null,
      }),
      project_id: task.project_id ?? null,
      viewer_emp_ids,
    };
  }
}

export class UnwatchTaskSelfUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly watcherRepo: TaskWatcherRepositoryPort,
    private readonly taskAudience: TaskAudienceService,
  ) {}

  async execute(
    taskId: number,
    actorEmpId: number,
    isAdmin: boolean,
  ): Promise<TaskWatcherMutationResult> {
    const { task } = await this.getTaskDetail.execute(taskId, actorEmpId, isAdmin);
    const actorName = (await this.watcherRepo.getEmployeeName(actorEmpId)) || 'Someone';
    const { watchers } = await this.watcherRepo.removeWatcher({
      taskId,
      employeeId: actorEmpId,
      actorEmpId,
      historyNote: `${actorName} stopped watching`,
    });
    const { viewer_emp_ids } = await this.taskAudience.getTaskProjectAndViewers(taskId);
    return {
      watchers,
      is_watching: false,
      can_manage: canManageOtherWatchers({
        actorEmpId,
        isAdmin,
        projectManagerId: task.project_manager_id ?? null,
      }),
      project_id: task.project_id ?? null,
      viewer_emp_ids,
    };
  }
}

export class AddTaskWatcherUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly watcherRepo: TaskWatcherRepositoryPort,
    private readonly taskAudience: TaskAudienceService,
  ) {}

  async execute(command: {
    taskId: number;
    employeeId: number;
    actorEmpId: number;
    isAdmin: boolean;
  }): Promise<TaskWatcherMutationResult> {
    const { task } = await this.getTaskDetail.execute(
      command.taskId,
      command.actorEmpId,
      command.isAdmin,
    );
    const canManage = canManageOtherWatchers({
      actorEmpId: command.actorEmpId,
      isAdmin: command.isAdmin,
      projectManagerId: task.project_manager_id ?? null,
    });
    if (!canManage) {
      throw new TaskPermissionDeniedError(
        'Only an Admin or the Project Manager can add watchers',
      );
    }

    const targetId = Number(command.employeeId);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      throw new TaskWatcherValidationError('employee_id must be a positive integer');
    }

    const active = await this.watcherRepo.isActiveEmployee(targetId);
    if (!active) {
      throw new TaskWatcherValidationError('Selected employee is not active');
    }

    if (task.project_id != null) {
      const inProject = await this.watcherRepo.isEmployeeInProject(task.project_id, targetId);
      if (!inProject) {
        throw new TaskWatcherValidationError(
          'Only employees who can see this project can be added as watchers',
        );
      }
    } else {
      const viewable = await this.taskAudience.filterViewableEmployeeIds(command.taskId, [
        targetId,
      ]);
      if (!viewable.includes(targetId)) {
        throw new TaskWatcherValidationError(
          'Only employees who can see this task can be added as watchers',
        );
      }
    }

    const [actorName, targetName] = await Promise.all([
      this.watcherRepo.getEmployeeName(command.actorEmpId),
      this.watcherRepo.getEmployeeName(targetId),
    ]);
    const historyNote =
      targetId === command.actorEmpId
        ? `${actorName || 'Someone'} started watching`
        : `${actorName || 'Someone'} added ${targetName || 'an employee'} as a watcher`;

    const { watchers } = await this.watcherRepo.addWatcher({
      taskId: command.taskId,
      employeeId: targetId,
      addedBy: command.actorEmpId,
      actorEmpId: command.actorEmpId,
      historyNote,
    });

    const isWatching = watchers.some((w) => w.employee_id === command.actorEmpId);
    const { viewer_emp_ids } = await this.taskAudience.getTaskProjectAndViewers(command.taskId);
    return {
      watchers,
      is_watching: isWatching,
      can_manage: true,
      project_id: task.project_id ?? null,
      viewer_emp_ids,
    };
  }
}

export class RemoveTaskWatcherUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly watcherRepo: TaskWatcherRepositoryPort,
    private readonly taskAudience: TaskAudienceService,
  ) {}

  async execute(command: {
    taskId: number;
    employeeId: number;
    actorEmpId: number;
    isAdmin: boolean;
  }): Promise<TaskWatcherMutationResult> {
    const { task } = await this.getTaskDetail.execute(
      command.taskId,
      command.actorEmpId,
      command.isAdmin,
    );
    const canManage = canManageOtherWatchers({
      actorEmpId: command.actorEmpId,
      isAdmin: command.isAdmin,
      projectManagerId: task.project_manager_id ?? null,
    });
    if (!canManage) {
      throw new TaskPermissionDeniedError(
        'Only an Admin or the Project Manager can remove other watchers',
      );
    }

    const targetId = Number(command.employeeId);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      throw new TaskWatcherValidationError('employee_id must be a positive integer');
    }

    const [actorName, targetName] = await Promise.all([
      this.watcherRepo.getEmployeeName(command.actorEmpId),
      this.watcherRepo.getEmployeeName(targetId),
    ]);
    const historyNote =
      targetId === command.actorEmpId
        ? `${actorName || 'Someone'} stopped watching`
        : `${actorName || 'Someone'} removed ${targetName || 'an employee'} from watchers`;

    const { watchers } = await this.watcherRepo.removeWatcher({
      taskId: command.taskId,
      employeeId: targetId,
      actorEmpId: command.actorEmpId,
      historyNote,
    });

    const isWatching = watchers.some((w) => w.employee_id === command.actorEmpId);
    const { viewer_emp_ids } = await this.taskAudience.getTaskProjectAndViewers(command.taskId);
    return {
      watchers,
      is_watching: isWatching,
      can_manage: true,
      project_id: task.project_id ?? null,
      viewer_emp_ids,
    };
  }
}
