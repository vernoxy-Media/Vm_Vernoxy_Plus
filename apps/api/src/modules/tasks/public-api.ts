export { TasksModule } from './tasks.module';
export { TASK_TOKENS } from './domain/ports/tokens';
export { CreateTaskUseCase } from './application/use-cases/create-task.use-case';
export { AddSubTaskUseCase } from './application/use-cases/add-sub-task.use-case';
export { MoveTaskStageUseCase } from './application/use-cases/move-task-stage.use-case';
export { UpdateTaskUseCase } from './application/use-cases/update-task.use-case';
export { CreateTaskCommentUseCase } from './application/use-cases/create-task-comment.use-case';
export {
  AttachTaskLabelUseCase,
  DetachTaskLabelUseCase,
} from './application/use-cases/manage-task-labels.use-case';
export { SetTaskCustomFieldsUseCase } from './application/use-cases/custom-fields.use-cases';
export { GetTaskDetailUseCase } from './application/use-cases/get-task-detail.use-case';
export { TaskEmailOutboxService } from './application/services/task-email-outbox.service';
export { AutomationDispatchBridge } from './infrastructure/repositories/prisma-automation-event.repository';
export type {
  TaskAutomationContext,
  AutomationEventQueuePort,
  AutomationDispatchPort,
} from './domain/ports/automation-event.port';
export { TaskTimerUseCase } from './application/use-cases/task-timer.use-case';
export type { BugWorkRefusal, BugWorkRepositoryPort } from './domain/ports/bug-work.repository.port';
export type { TimeTrackingSettingsPort } from './domain/ports/time-tracking-settings.port';
export { isBugWorkStatus, totalBugSeconds } from './domain/services/bug-time';
export type { BugTimeEntry, BugWorkKind } from './domain/services/bug-time';
export { parseJiraDuration } from './domain/services/duration-format';
export { loadBugTimeEntries, loadBugTimes, refreshBugTotal } from './infrastructure/repositories/bug-time.helper';
export {
  CreateProjectLabelDto,
  UpdateProjectLabelDto,
  TaskLabelDto,
} from './presentation/dto/task-label.dto';
export {
  ListProjectLabelsUseCase,
  CreateProjectLabelUseCase,
  UpdateProjectLabelUseCase,
  DeleteProjectLabelUseCase,
} from './application/use-cases/manage-project-labels.use-case';
export {
  CreateProjectEpicDto,
  UpdateProjectEpicDto,
} from './presentation/dto/task-epic.dto';
export {
  ListProjectEpicsUseCase,
  GetProjectEpicDetailUseCase,
  CreateProjectEpicUseCase,
  UpdateProjectEpicUseCase,
  DeleteProjectEpicUseCase,
} from './application/use-cases/manage-project-epics.use-case';
export type {
  EpicStatusCategory,
  ProjectEpicEntity,
  ProjectEpicSummary,
  ProjectEpicDetailEntity,
} from './domain/entities/project-epic.entity';
export {
  ProjectEpicNotFoundError,
  ProjectEpicValidationError,
} from './domain/errors/task.errors';
export type { TaskLabelEntity } from './domain/entities/task-label.entity';
export type {
  TaskWatcherEntity,
  TaskWatcherListResult,
} from './domain/entities/task-watcher.entity';
export {
  TaskWatcherValidationError,
} from './domain/errors/task.errors';
export { canEditIssueCollaborationFields } from './domain/services/issue-collaboration-policy';
export { resolveDerivedIssueType } from './domain/services/issue-type-rules';
export type { ResolvedIssueType } from './domain/services/issue-type-rules';
export { generateBalancedRanks, rankBetween } from './domain/services/lexorank';
export { computeStoryPointsSummary } from './domain/services/story-points';
export { recordActiveSprintScopeEventTx } from './infrastructure/repositories/sprint-scope-event.helper';
export { ISSUE_CREATE_TX, nextProjectIssueKeyTx } from './infrastructure/repositories/project-issue-key.helper';
export type {
  SprintScopeEventType,
  RecordSprintScopeEventParams,
} from './infrastructure/repositories/sprint-scope-event.helper';
export type { StoryPointsSummary } from './domain/services/story-points';
export type { IssueCollaborationContext } from './domain/services/issue-collaboration-policy';
export {
  TaskLabelNotFoundError,
  TaskLabelValidationError,
  TaskLabelConflictError,
} from './domain/errors/task.errors';
export type { CreateTaskCommand } from './application/use-cases/create-task.use-case';
export type {
  TaskEntity,
  TaskStage,
  TaskPriority,
  TaskAssigneeEntity,
  TaskHistoryEntity,
} from './domain/entities/task.entity';
export type {
  TaskRepositoryPort,
  TaskBoardCard,
  TaskBoardResult,
  TaskSummaryResult,
  TaskBoardFilters,
} from './domain/ports/task.repository.port';
export {
  TaskDomainError,
  TaskNotFoundError,
  InvalidStageTransitionError,
  TaskCompletedLockedError,
  AssigneeValidationError,
  TaskPermissionDeniedError,
  TaskCommentNotFoundError,
  TaskCommentValidationError,
} from './domain/errors/task.errors';
export type {
  TaskCommentEntity,
  TaskCommentAttachment,
  TaskCommentReactionSummary,
  TaskCommentMentionedEmployee,
  MentionableEmployee,
} from './domain/entities/task-comment.entity';
export {
  validateAssigneeIds,
  canTransitionStage,
  isOverdue,
  formatAllocatedMinutes,
  parseDurationToMinutes,
  parseDueDate,
  validateDateRange,
} from './domain/services/task-rules';
export {
  loggedSeconds,
  qaSeconds,
  timeByEmployee,
  timeByEmployeeFromRows,
  roundTimerSecondsToMinutes,
  defaultWorkLogCategory,
} from './domain/services/work-time';
export type { EmployeeTime, WorkLogMinuteRow, DefaultWorkLogCategoryInput } from './domain/services/work-time';
export type {
  WorkLogCategory,
  WorkLogSource,
  TaskWorkLogEntryEntity,
  TaskCategoryTotals,
} from './domain/entities/task-work-log.entity';
export { SearchIssuesUseCase } from './application/use-cases/issue-search.use-cases';
export type { IssueSearchItem } from './domain/entities/issue-search.entity';
export { GetTimesheetUseCase } from './application/use-cases/get-timesheet.use-case';
