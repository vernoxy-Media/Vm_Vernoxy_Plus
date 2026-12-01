export const TASK_TOKENS = {
  TaskRepository: Symbol('TaskRepositoryPort'),
  TaskCommentRepository: Symbol('TaskCommentRepositoryPort'),
  TaskLabelRepository: Symbol('TaskLabelRepositoryPort'),
  EmployeeDirectory: Symbol('EmployeeDirectoryPort'),
  ApproverResolver: Symbol('ApproverResolverPort'),
  Clock: Symbol('TaskClockPort'),
} as const;
