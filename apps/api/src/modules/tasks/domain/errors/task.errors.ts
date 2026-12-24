export class TaskDomainError extends Error {
  constructor(message: string, public readonly code: string = 'TASK_ERROR') {
    super(message);
    this.name = 'TaskDomainError';
  }
}

export class TaskNotFoundError extends TaskDomainError {
  constructor(idOrCode: number | string) {
    super(`Task ${idOrCode} not found`, 'TASK_NOT_FOUND');
    this.name = 'TaskNotFoundError';
  }
}

export class InvalidStageTransitionError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'INVALID_STAGE_TRANSITION');
    this.name = 'InvalidStageTransitionError';
  }
}

export class TaskCompletedLockedError extends TaskDomainError {
  constructor(taskId: number) {
    super(`Task #${taskId} is completed and locked for edits`, 'TASK_COMPLETED_LOCKED');
    this.name = 'TaskCompletedLockedError';
  }
}

export class AssigneeValidationError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'ASSIGNEE_VALIDATION_ERROR');
    this.name = 'AssigneeValidationError';
  }
}

export class TaskPermissionDeniedError extends TaskDomainError {
  constructor(message: string = 'Permission denied for task operation') {
    super(message, 'TASK_PERMISSION_DENIED');
    this.name = 'TaskPermissionDeniedError';
  }
}

export class TaskCommentNotFoundError extends TaskDomainError {
  constructor(commentId: number) {
    super(`Task comment #${commentId} not found`, 'TASK_COMMENT_NOT_FOUND');
    this.name = 'TaskCommentNotFoundError';
  }
}

export class TaskCommentValidationError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'TASK_COMMENT_VALIDATION_ERROR');
    this.name = 'TaskCommentValidationError';
  }
}

export class TaskLabelNotFoundError extends TaskDomainError {
  constructor(labelId: number) {
    super(`Label #${labelId} not found`, 'TASK_LABEL_NOT_FOUND');
    this.name = 'TaskLabelNotFoundError';
  }
}

export class TaskLabelValidationError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'TASK_LABEL_VALIDATION_ERROR');
    this.name = 'TaskLabelValidationError';
  }
}

export class TaskLabelConflictError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'TASK_LABEL_CONFLICT');
    this.name = 'TaskLabelConflictError';
  }
}

export class TaskWatcherValidationError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'TASK_WATCHER_VALIDATION_ERROR');
    this.name = 'TaskWatcherValidationError';
  }
}

export class TaskLinkNotFoundError extends TaskDomainError {
  constructor(linkId: number) {
    super(`Task link #${linkId} not found`, 'TASK_LINK_NOT_FOUND');
    this.name = 'TaskLinkNotFoundError';
  }
}

export class TaskLinkValidationError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'TASK_LINK_VALIDATION_ERROR');
    this.name = 'TaskLinkValidationError';
  }
}

export class TaskLinkConflictError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'TASK_LINK_CONFLICT');
    this.name = 'TaskLinkConflictError';
  }
}

export class ProjectEpicNotFoundError extends TaskDomainError {
  constructor(epicId: number) {
    super(`Epic #${epicId} not found`, 'PROJECT_EPIC_NOT_FOUND');
    this.name = 'ProjectEpicNotFoundError';
  }
}

export class TaskWorkLogNotFoundError extends TaskDomainError {
  constructor(workLogId: number) {
    super(`Work log #${workLogId} not found`, 'TASK_WORK_LOG_NOT_FOUND');
    this.name = 'TaskWorkLogNotFoundError';
  }
}

export class ProjectEpicValidationError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'PROJECT_EPIC_VALIDATION_ERROR');
    this.name = 'ProjectEpicValidationError';
  }
}

export class IssueSearchValidationError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'ISSUE_SEARCH_VALIDATION_ERROR');
    this.name = 'IssueSearchValidationError';
  }
}

export class SavedFilterNotFoundError extends TaskDomainError {
  constructor(filterId: number) {
    super(`Saved filter #${filterId} not found`, 'SAVED_FILTER_NOT_FOUND');
    this.name = 'SavedFilterNotFoundError';
  }
}

export class SavedFilterValidationError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'SAVED_FILTER_VALIDATION_ERROR');
    this.name = 'SavedFilterValidationError';
  }
}

export class ProjectVersionNotFoundError extends TaskDomainError {
  constructor(versionId: number) {
    super(`Version #${versionId} not found`, 'PROJECT_VERSION_NOT_FOUND');
    this.name = 'ProjectVersionNotFoundError';
  }
}

export class ProjectVersionValidationError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'PROJECT_VERSION_VALIDATION_ERROR');
    this.name = 'ProjectVersionValidationError';
  }
}

export class ProjectVersionConflictError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'PROJECT_VERSION_CONFLICT');
    this.name = 'ProjectVersionConflictError';
  }
}

export class ProjectComponentNotFoundError extends TaskDomainError {
  constructor(componentId: number) {
    super(`Component #${componentId} not found`, 'PROJECT_COMPONENT_NOT_FOUND');
    this.name = 'ProjectComponentNotFoundError';
  }
}

export class ProjectComponentValidationError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'PROJECT_COMPONENT_VALIDATION_ERROR');
    this.name = 'ProjectComponentValidationError';
  }
}

export class ProjectComponentConflictError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'PROJECT_COMPONENT_CONFLICT');
    this.name = 'ProjectComponentConflictError';
  }
}

export class CustomFieldNotFoundError extends TaskDomainError {
  constructor(fieldId: number) {
    super(`Custom field #${fieldId} not found`, 'CUSTOM_FIELD_NOT_FOUND');
    this.name = 'CustomFieldNotFoundError';
  }
}

export class CustomFieldValidationError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'CUSTOM_FIELD_VALIDATION_ERROR');
    this.name = 'CustomFieldValidationError';
  }
}

export class CustomFieldConflictError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'CUSTOM_FIELD_CONFLICT');
    this.name = 'CustomFieldConflictError';
  }
}

export class TaskRecurrenceNotFoundError extends TaskDomainError {
  constructor(id: number) {
    super(`Recurrence rule #${id} not found`, 'TASK_RECURRENCE_NOT_FOUND');
    this.name = 'TaskRecurrenceNotFoundError';
  }
}

export class TaskRecurrenceValidationError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'TASK_RECURRENCE_VALIDATION_ERROR');
    this.name = 'TaskRecurrenceValidationError';
  }
}

export class TaskRecurrenceConflictError extends TaskDomainError {
  constructor(message: string) {
    super(message, 'TASK_RECURRENCE_CONFLICT');
    this.name = 'TaskRecurrenceConflictError';
  }
}
