import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import {
  AssigneeValidationError,
  InvalidStageTransitionError,
  TaskCommentNotFoundError,
  TaskCommentValidationError,
  TaskCompletedLockedError,
  TaskLabelConflictError,
  TaskLabelNotFoundError,
  TaskLabelValidationError,
  TaskLinkConflictError,
  TaskLinkNotFoundError,
  TaskLinkValidationError,
  TaskNotFoundError,
  TaskPermissionDeniedError,
  TaskWatcherValidationError,
  ProjectEpicNotFoundError,
  ProjectEpicValidationError,
  TaskWorkLogNotFoundError,
  IssueSearchValidationError,
  SavedFilterNotFoundError,
  SavedFilterValidationError,
  ProjectVersionNotFoundError,
  ProjectVersionValidationError,
  ProjectVersionConflictError,
  ProjectComponentNotFoundError,
  ProjectComponentValidationError,
  ProjectComponentConflictError,
  CustomFieldNotFoundError,
  CustomFieldValidationError,
  CustomFieldConflictError,
  TaskRecurrenceNotFoundError,
  TaskRecurrenceValidationError,
  TaskRecurrenceConflictError,
} from '../domain/errors/task.errors';

export function mapTaskErrorToHttp(err: unknown): HttpException {
  if (
    err instanceof TaskNotFoundError ||
    err instanceof TaskWorkLogNotFoundError ||
    err instanceof TaskCommentNotFoundError ||
    err instanceof TaskLabelNotFoundError ||
    err instanceof TaskLinkNotFoundError ||
    err instanceof ProjectEpicNotFoundError ||
    err instanceof SavedFilterNotFoundError ||
    err instanceof ProjectVersionNotFoundError ||
    err instanceof ProjectComponentNotFoundError ||
    err instanceof CustomFieldNotFoundError ||
    err instanceof TaskRecurrenceNotFoundError
  ) {
    return new NotFoundException(err.message);
  }
  if (
    err instanceof InvalidStageTransitionError ||
    err instanceof AssigneeValidationError ||
    err instanceof TaskCommentValidationError ||
    err instanceof TaskLabelValidationError ||
    err instanceof TaskWatcherValidationError ||
    err instanceof TaskLinkValidationError ||
    err instanceof ProjectEpicValidationError ||
    err instanceof IssueSearchValidationError ||
    err instanceof SavedFilterValidationError ||
    err instanceof ProjectVersionValidationError ||
    err instanceof ProjectComponentValidationError ||
    err instanceof CustomFieldValidationError ||
    err instanceof TaskRecurrenceValidationError
  ) {
    return new BadRequestException(err.message);
  }
  if (
    err instanceof TaskCompletedLockedError ||
    err instanceof TaskLabelConflictError ||
    err instanceof TaskLinkConflictError ||
    err instanceof ProjectVersionConflictError ||
    err instanceof ProjectComponentConflictError ||
    err instanceof CustomFieldConflictError ||
    err instanceof TaskRecurrenceConflictError
  ) {
    return new ConflictException(err.message);
  }
  if (err instanceof TaskPermissionDeniedError) {
    return new ForbiddenException(err.message);
  }
  if (err instanceof HttpException) {
    return err;
  }
  const message = err instanceof Error ? err.message : 'An unexpected task error occurred';
  return new InternalServerErrorException(message);
}
