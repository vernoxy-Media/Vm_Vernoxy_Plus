export const TASK_TOKENS = {
  ProjectScope: Symbol('TaskProjectScope'),
  TaskRepository: Symbol('TaskRepositoryPort'),
  TaskCommentRepository: Symbol('TaskCommentRepositoryPort'),
  TaskLabelRepository: Symbol('TaskLabelRepositoryPort'),
  ProjectEpicRepository: Symbol('ProjectEpicRepositoryPort'),
  TaskWatcherRepository: Symbol('TaskWatcherRepositoryPort'),
  TaskLinkRepository: Symbol('TaskLinkRepositoryPort'),
  TaskWorkLogRepository: Symbol('TaskWorkLogRepositoryPort'),
  EmployeeDirectory: Symbol('EmployeeDirectoryPort'),
  ApproverResolver: Symbol('ApproverResolverPort'),
  Clock: Symbol('TaskClockPort'),
  TimeTrackingSettings: Symbol('TimeTrackingSettingsPort'),
} as const;
