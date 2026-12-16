import {
  TaskLinkGroupEntity,
  TaskLinkTypeEntity,
  TaskSearchResultEntity,
} from '../entities/task-link.entity';

export interface StoredTaskLinkRecord {
  task_link_id: number;
  source_task_id: number;
  target_task_id: number;
  link_type_id: number;
  link_type_code: string;
  label: string;
  label_inward: string | null;
}

export interface TaskLinkTaskMeta {
  task_id: number;
  task_code: string;
  title: string;
  project_id: number | null;
  project_manager_id: number | null;
  participant_ids: number[];
}

export interface TaskLinkRepositoryPort {
  listLinkTypes(): Promise<TaskLinkTypeEntity[]>;
  findLinkTypeById(linkTypeId: number): Promise<TaskLinkTypeEntity | null>;
  findById(taskLinkId: number): Promise<StoredTaskLinkRecord | null>;
  hasDuplicateLink(input: {
    sourceTaskId: number;
    targetTaskId: number;
    linkTypeId: number;
    isSymmetric: boolean;
  }): Promise<boolean>;
  getTaskMeta(taskId: number): Promise<TaskLinkTaskMeta | null>;
  canUserSeeTask(taskId: number, actorEmpId: number, isAdmin: boolean): Promise<boolean>;
  listByTaskId(input: {
    taskId: number;
    actorEmpId: number;
    isAdmin: boolean;
  }): Promise<TaskLinkGroupEntity[]>;
  createLink(input: {
    sourceTaskId: number;
    targetTaskId: number;
    linkTypeId: number;
    actorEmpId: number;
    sourceHistoryNote: string;
    targetHistoryNote: string;
  }): Promise<number>;
  softDeleteLink(input: {
    taskLinkId: number;
    sourceTaskId: number;
    targetTaskId: number;
    actorEmpId: number;
    sourceHistoryNote: string;
    targetHistoryNote: string;
  }): Promise<void>;
  searchVisibleTasks(input: {
    query: string;
    projectId?: number | null;
    excludeId?: number | null;
    actorEmpId: number;
    isAdmin: boolean;
    limit?: number;
  }): Promise<TaskSearchResultEntity[]>;
  getEmployeeName(empId: number): Promise<string | null>;
}
