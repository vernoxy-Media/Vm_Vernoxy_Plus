export const TASK_TOKENS = {
  ProjectScope: Symbol('TaskProjectScope'),
  TaskRepository: Symbol('TaskRepositoryPort'),
  TaskCommentRepository: Symbol('TaskCommentRepositoryPort'),
  TaskLabelRepository: Symbol('TaskLabelRepositoryPort'),
  TaskWatcherRepository: Symbol('TaskWatcherRepositoryPort'),
  EmployeeDirectory: Symbol('EmployeeDirectoryPort'),
  ApproverResolver: Symbol('ApproverResolverPort'),
  Clock: Symbol('TaskClockPort'),
} as const;
