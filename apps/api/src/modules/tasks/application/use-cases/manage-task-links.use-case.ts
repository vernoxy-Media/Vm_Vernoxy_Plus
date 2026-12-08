import { CreateNotificationUseCase } from '../../../notifications/public-api';
import {
  TaskLinkDirection,
  TaskLinkListResult,
  TaskLinkTypeEntity,
  TaskSearchResultEntity,
} from '../../domain/entities/task-link.entity';
import {
  TaskLinkConflictError,
  TaskLinkNotFoundError,
  TaskLinkValidationError,
  TaskNotFoundError,
  TaskPermissionDeniedError,
} from '../../domain/errors/task.errors';
import { TaskLinkRepositoryPort } from '../../domain/ports/task-link.repository.port';
import { TaskWatcherRepositoryPort } from '../../domain/ports/task-watcher.repository.port';
import {
  canManageTaskLinks,
  formatCreatedLinkHistoryNotes,
  formatRemovedLinkHistoryNotes,
  resolveStoredLinkPair,
} from '../../domain/services/task-link-rules';
import { resolveWatcherNotificationRecipients } from '../../domain/services/task-watcher-rules';
import { TaskAudienceService } from '../services/task-audience.service';
import { GetTaskDetailUseCase } from './get-task-detail.use-case';

export interface TaskLinkAudienceTarget {
  task_id: number;
  project_id: number | null;
  viewer_emp_ids: number[];
}

export interface TaskLinkMutationResult extends TaskLinkListResult {
  task_link_id: number;
  audiences: TaskLinkAudienceTarget[];
}

export class ListTaskLinkTypesUseCase {
  constructor(private readonly linkRepo: TaskLinkRepositoryPort) {}

  async execute(): Promise<TaskLinkTypeEntity[]> {
    return this.linkRepo.listLinkTypes();
  }
}

export class SearchLinkableTasksUseCase {
  constructor(private readonly linkRepo: TaskLinkRepositoryPort) {}

  async execute(command: {
    query?: string;
    projectId?: number | null;
    excludeId?: number | null;
    actorEmpId: number;
    isAdmin: boolean;
  }): Promise<TaskSearchResultEntity[]> {
    const cleanProjectId =
      command.projectId != null && Number.isInteger(Number(command.projectId)) && Number(command.projectId) > 0
        ? Number(command.projectId)
        : null;
    const cleanExcludeId =
      command.excludeId != null && Number.isInteger(Number(command.excludeId)) && Number(command.excludeId) > 0
        ? Number(command.excludeId)
        : null;

    return this.linkRepo.searchVisibleTasks({
      query: (command.query ?? '').trim().slice(0, 100),
      projectId: cleanProjectId,
      excludeId: cleanExcludeId,
      actorEmpId: command.actorEmpId,
      isAdmin: command.isAdmin,
      limit: 20,
    });
  }
}

export class ListTaskLinksUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly linkRepo: TaskLinkRepositoryPort,
  ) {}

  async execute(
    taskId: number,
    actorEmpId: number,
    isAdmin: boolean,
  ): Promise<TaskLinkListResult> {
    const { task } = await this.getTaskDetail.execute(taskId, actorEmpId, isAdmin);
    const groups = await this.linkRepo.listByTaskId({
      taskId,
      actorEmpId,
      isAdmin,
    });
    return {
      groups,
      can_manage: canManageTaskLinks({
        actorEmpId,
        isAdmin,
        projectManagerId: task.project_manager_id ?? null,
      }),
    };
  }
}

export class CreateTaskLinkUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly linkRepo: TaskLinkRepositoryPort,
    private readonly taskAudience: TaskAudienceService,
    private readonly notifications: CreateNotificationUseCase,
    private readonly watcherRepo?: TaskWatcherRepositoryPort,
  ) {}

  async execute(command: {
    taskId: number;
    targetTaskId: number;
    linkTypeId: number;
    direction: TaskLinkDirection;
    actorEmpId: number;
    isAdmin: boolean;
  }): Promise<TaskLinkMutationResult> {
    const { task } = await this.getTaskDetail.execute(
      command.taskId,
      command.actorEmpId,
      command.isAdmin,
    );

    if (
      !canManageTaskLinks({
        actorEmpId: command.actorEmpId,
        isAdmin: command.isAdmin,
        projectManagerId: task.project_manager_id ?? null,
      })
    ) {
      throw new TaskPermissionDeniedError(
        'Only an Admin or Project Manager can link issues on this task',
      );
    }

    const linkType = await this.linkRepo.findLinkTypeById(Number(command.linkTypeId));
    if (!linkType) {
      throw new TaskLinkValidationError('Selected link type was not found');
    }

    const { sourceTaskId, targetTaskId } = resolveStoredLinkPair({
      currentTaskId: command.taskId,
      targetTaskId: Number(command.targetTaskId),
      direction: command.direction,
    });

    const counterpartId = Number(command.targetTaskId);
    const counterpartMeta = await this.linkRepo.getTaskMeta(counterpartId);
    if (!counterpartMeta) {
      throw new TaskNotFoundError(counterpartId);
    }

    const canSeeTarget = await this.linkRepo.canUserSeeTask(
      counterpartId,
      command.actorEmpId,
      command.isAdmin,
    );
    if (!canSeeTarget) {
      throw new TaskPermissionDeniedError('You can link only to tasks in projects you can see');
    }

    const duplicate = await this.linkRepo.hasDuplicateLink({
      sourceTaskId,
      targetTaskId,
      linkTypeId: linkType.link_type_id,
      isSymmetric: linkType.is_symmetric,
    });
    if (duplicate) {
      throw new TaskLinkConflictError('This issue link already exists');
    }

    const sourceTaskCode = sourceTaskId === task.task_id ? task.task_code : counterpartMeta.task_code;
    const targetTaskCode = targetTaskId === task.task_id ? task.task_code : counterpartMeta.task_code;
    const { sourceNote, targetNote } = formatCreatedLinkHistoryNotes({
      linkType,
      sourceTaskCode,
      targetTaskCode,
    });

    const taskLinkId = await this.linkRepo.createLink({
      sourceTaskId,
      targetTaskId,
      linkTypeId: linkType.link_type_id,
      actorEmpId: command.actorEmpId,
      sourceHistoryNote: sourceNote,
      targetHistoryNote: targetNote,
    });

    await this.notifyWatchersOfBothTasks({
      actorEmpId: command.actorEmpId,
      sourceTask:
        sourceTaskId === task.task_id
          ? { task_id: task.task_id, task_code: task.task_code, title: task.title }
          : { task_id: counterpartMeta.task_id, task_code: counterpartMeta.task_code, title: counterpartMeta.title },
      targetTask:
        targetTaskId === task.task_id
          ? { task_id: task.task_id, task_code: task.task_code, title: task.title }
          : { task_id: counterpartMeta.task_id, task_code: counterpartMeta.task_code, title: counterpartMeta.title },
      outwardLabel: linkType.label,
      inwardLabel: linkType.is_symmetric ? linkType.label : (linkType.label_inward ?? linkType.label),
    }).catch(() => {});

    const [groups, sourceAud, targetAud] = await Promise.all([
      this.linkRepo.listByTaskId({
        taskId: command.taskId,
        actorEmpId: command.actorEmpId,
        isAdmin: command.isAdmin,
      }),
      this.taskAudience.getTaskProjectAndViewers(sourceTaskId),
      this.taskAudience.getTaskProjectAndViewers(targetTaskId),
    ]);

    return {
      task_link_id: taskLinkId,
      groups,
      can_manage: true,
      audiences: [
        { task_id: sourceTaskId, ...sourceAud },
        { task_id: targetTaskId, ...targetAud },
      ],
    };
  }

  private async notifyWatchersOfBothTasks(input: {
    actorEmpId: number;
    sourceTask: { task_id: number; task_code: string; title: string };
    targetTask: { task_id: number; task_code: string; title: string };
    outwardLabel: string;
    inwardLabel: string;
  }): Promise<void> {
    if (!this.watcherRepo) return;

    const [actorName, sourceWatchers, targetWatchers] = await Promise.all([
      this.linkRepo.getEmployeeName(input.actorEmpId),
      this.watcherRepo.listWatcherIds(input.sourceTask.task_id),
      this.watcherRepo.listWatcherIds(input.targetTask.task_id),
    ]);
    const actor = actorName || 'Someone';

    const sourceCandidates = resolveWatcherNotificationRecipients({
      actorEmpId: input.actorEmpId,
      watcherIds: sourceWatchers,
    });
    const sourceRecipients =
      sourceCandidates.length > 0
        ? await this.taskAudience.filterViewableEmployeeIds(
            input.sourceTask.task_id,
            sourceCandidates,
          )
        : [];

    const alreadyNotifiedOnPair = new Set<number>(sourceRecipients);
    const targetCandidates = resolveWatcherNotificationRecipients({
      actorEmpId: input.actorEmpId,
      watcherIds: targetWatchers,
      alreadyNotifiedIds: alreadyNotifiedOnPair,
    });
    const targetRecipients =
      targetCandidates.length > 0
        ? await this.taskAudience.filterViewableEmployeeIds(
            input.targetTask.task_id,
            targetCandidates,
          )
        : [];

    const notifInputs = [
      ...sourceRecipients.map((recipientId) => ({
        recipient_id: recipientId,
        kind: 'task_linked',
        title: `Issue linked: ${input.sourceTask.task_code}`.slice(0, 150),
        body: `${actor} linked ${input.sourceTask.task_code} (${input.outwardLabel}) ${input.targetTask.task_code}: "${input.targetTask.title}"`.slice(0, 300),
        entity_type: 'task',
        entity_id: input.sourceTask.task_id,
        created_by: input.actorEmpId,
      })),
      ...targetRecipients.map((recipientId) => ({
        recipient_id: recipientId,
        kind: 'task_linked',
        title: `Issue linked: ${input.targetTask.task_code}`.slice(0, 150),
        body: `${actor} linked ${input.targetTask.task_code} (${input.inwardLabel}) ${input.sourceTask.task_code}: "${input.sourceTask.title}"`.slice(0, 300),
        entity_type: 'task',
        entity_id: input.targetTask.task_id,
        created_by: input.actorEmpId,
      })),
    ];

    if (notifInputs.length > 0) {
      await this.notifications.executeMany(notifInputs);
    }
  }
}

export class RemoveTaskLinkUseCase {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    private readonly linkRepo: TaskLinkRepositoryPort,
    private readonly taskAudience: TaskAudienceService,
  ) {}

  async execute(command: {
    taskId: number;
    linkId: number;
    actorEmpId: number;
    isAdmin: boolean;
  }): Promise<TaskLinkMutationResult> {
    const { task } = await this.getTaskDetail.execute(
      command.taskId,
      command.actorEmpId,
      command.isAdmin,
    );

    if (
      !canManageTaskLinks({
        actorEmpId: command.actorEmpId,
        isAdmin: command.isAdmin,
        projectManagerId: task.project_manager_id ?? null,
      })
    ) {
      throw new TaskPermissionDeniedError(
        'Only an Admin or Project Manager can unlink issues on this task',
      );
    }

    const link = await this.linkRepo.findById(Number(command.linkId));
    if (
      !link ||
      (link.source_task_id !== command.taskId && link.target_task_id !== command.taskId)
    ) {
      throw new TaskLinkNotFoundError(command.linkId);
    }

    const otherTaskId =
      link.source_task_id === command.taskId ? link.target_task_id : link.source_task_id;
    const otherMeta = await this.linkRepo.getTaskMeta(otherTaskId);
    const otherCode = otherMeta?.task_code ?? `TSK-#${otherTaskId}`;

    const sourceTaskCode = link.source_task_id === task.task_id ? task.task_code : otherCode;
    const targetTaskCode = link.target_task_id === task.task_id ? task.task_code : otherCode;
    const { sourceNote, targetNote } = formatRemovedLinkHistoryNotes({
      linkType: { label: link.label, label_inward: link.label_inward },
      sourceTaskCode,
      targetTaskCode,
    });

    await this.linkRepo.softDeleteLink({
      taskLinkId: link.task_link_id,
      sourceTaskId: link.source_task_id,
      targetTaskId: link.target_task_id,
      actorEmpId: command.actorEmpId,
      sourceHistoryNote: sourceNote,
      targetHistoryNote: targetNote,
    });

    const [groups, sourceAud, targetAud] = await Promise.all([
      this.linkRepo.listByTaskId({
        taskId: command.taskId,
        actorEmpId: command.actorEmpId,
        isAdmin: command.isAdmin,
      }),
      this.taskAudience.getTaskProjectAndViewers(link.source_task_id),
      this.taskAudience.getTaskProjectAndViewers(link.target_task_id),
    ]);

    return {
      task_link_id: link.task_link_id,
      groups,
      can_manage: true,
      audiences: [
        { task_id: link.source_task_id, ...sourceAud },
        { task_id: link.target_task_id, ...targetAud },
      ],
    };
  }
}
