export const TASK_TOKENS = {
  ProjectScope: Symbol('TaskProjectScope'),
  TaskRepository: Symbol('TaskRepositoryPort'),
  EmployeeDirectory: Symbol('EmployeeDirectoryPort'),
  ApproverResolver: Symbol('ApproverResolverPort'),
  Clock: Symbol('TaskClockPort'),
} as const;
