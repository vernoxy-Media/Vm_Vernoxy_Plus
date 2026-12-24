import type {
  RecurrenceEndType,
  RecurrenceFrequency,
  RecurrenceStatus,
  TaskRecurrenceEntity,
} from '../entities/task-recurrence.entity';

export interface UpsertTaskRecurrenceInput {
  project_id: number;
  template_task_id: number;
  frequency: RecurrenceFrequency;
  interval_count: number;
  days_of_week: number[] | null;
  day_of_month: number | null;
  is_last_day_of_month: boolean;
  start_date: string;
  end_type: RecurrenceEndType;
  end_date: string | null;
  max_occurrences: number | null;
  due_offset_days: number;
  next_run_date: string | null;
  actor_emp_id: number;
}

export interface TaskRecurrenceRepositoryPort {
  listByProject(projectId: number): Promise<TaskRecurrenceEntity[]>;
  findByTemplateTaskId(taskId: number): Promise<TaskRecurrenceEntity | null>;
  upsertForTemplate(input: UpsertTaskRecurrenceInput): Promise<TaskRecurrenceEntity>;
  setStatus(
    taskId: number,
    status: RecurrenceStatus,
    pauseReason: string | null,
    actorEmpId: number,
  ): Promise<TaskRecurrenceEntity>;
  softDeleteForTemplate(taskId: number, actorEmpId: number): Promise<void>;

  findDueActiveRules(todayIso: string): Promise<TaskRecurrenceEntity[]>;
  pauseWithReason(recurrenceId: number, reason: string): Promise<void>;
  recordRunError(recurrenceId: number, errorMessage: string): Promise<void>;
  executeOccurrence(input: {
    recurrence: TaskRecurrenceEntity;
    occurrenceDate: string;
    dueDate: string | null;
    nextRunDate: string | null;
    completed: boolean;
  }): Promise<{ createdTaskId: number | null; skipped: boolean }>;
}
