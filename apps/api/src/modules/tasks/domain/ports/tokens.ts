export const TASK_TOKENS = {
  ProjectScope: Symbol('TaskProjectScope'),
  TaskRepository: Symbol('TaskRepositoryPort'),
  TaskCommentRepository: Symbol('TaskCommentRepositoryPort'),
  TaskLabelRepository: Symbol('TaskLabelRepositoryPort'),
  ProjectEpicRepository: Symbol('ProjectEpicRepositoryPort'),
  TaskWatcherRepository: Symbol('TaskWatcherRepositoryPort'),
  TaskLinkRepository: Symbol('TaskLinkRepositoryPort'),
  EmployeeDirectory: Symbol('EmployeeDirectoryPort'),
  ApproverResolver: Symbol('ApproverResolverPort'),
  Clock: Symbol('TaskClockPort'),
} as const;
