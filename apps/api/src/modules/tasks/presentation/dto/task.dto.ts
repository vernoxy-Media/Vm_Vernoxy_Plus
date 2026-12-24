import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { TaskPriority, TaskSource, TaskStage } from '../../domain/entities/task.entity';
import { TaskLabelDto } from './task-label.dto';

export class TaskWorkLogItemDto {
  @ApiProperty({ type: String, example: 'log_12345' })
  log_id!: string;

  @ApiProperty({ type: Number, example: 1 })
  employee_id!: number;

  @ApiProperty({ type: String, example: 'Admin User' })
  employee_name!: string;

  @ApiProperty({ enum: ['start', 'pause', 'resume', 'finish'], example: 'start' })
  action!: 'start' | 'pause' | 'resume' | 'finish';

  @ApiProperty({ type: String, example: '2026-10-21T10:00:00.000Z' })
  timestamp!: string;

  @ApiPropertyOptional({ type: Number, nullable: true })
  duration_seconds?: number;

  @ApiPropertyOptional({ type: String, nullable: true })
  note?: string | null;

  @ApiPropertyOptional({ enum: ['qa'], description: 'qa = time logged by the tester while In QA; missing = development time' })
  phase?: 'qa';
}

export class TaskAssigneeSummaryDto {
  @ApiProperty({ type: Number, example: 5 })
  employee_id!: number;

  @ApiProperty({ type: String, example: 'John Doe' })
  name!: string;

  @ApiProperty({ type: String, example: 'john@vernoxy.com' })
  email!: string;

  @ApiPropertyOptional({ type: String, example: 'https://...', nullable: true })
  avatar_url!: string | null;
}

export class TaskBoardCardDto {
  @ApiProperty({ type: Number, example: 1 })
  task_id!: number;

  @ApiProperty({ type: String, example: 'TSK-2026-0001' })
  task_code!: string;

  @ApiProperty({ type: String, example: 'Implement Authentication' })
  title!: string;

  @ApiPropertyOptional({ type: String, example: 'Setup JWT and argon2', nullable: true })
  description!: string | null;

  @ApiProperty({ enum: ['low', 'medium', 'high'], example: 'high' })
  priority!: TaskPriority;

  @ApiPropertyOptional({ type: Number, example: 2, nullable: true })
  task_type_id!: number | null;

  @ApiPropertyOptional({ type: String, example: 'Development', nullable: true })
  task_type_label!: string | null;

  @ApiPropertyOptional({ type: Number, example: 10, nullable: true })
  issue_type_id!: number | null;

  @ApiPropertyOptional({ enum: ['story', 'task', 'bug', 'subtask'], example: 'task' })
  issue_type_code!: string;

  @ApiPropertyOptional({ type: String, example: 'Task' })
  issue_type_label!: string;

  @ApiPropertyOptional({ type: Number, nullable: true })
  epic_id!: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  epic_key!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  epic_name!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  epic_color!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  rank!: string | null;

  @ApiPropertyOptional({ type: String, example: '2026-10-25', nullable: true })
  due_date!: string | null;

  @ApiPropertyOptional({ type: Number, example: 180, nullable: true })
  allocated_minutes!: number | null;

  @ApiProperty({ enum: ['assigned', 'in_progress', 'hold', 'requested', 'completed'], example: 'assigned' })
  stage!: TaskStage;

  @ApiProperty({ enum: ['personal', 'project', 'quick'], example: 'personal' })
  source!: TaskSource;

  @ApiPropertyOptional({ type: String, example: 'Awaiting client approval', nullable: true })
  hold_reason!: string | null;

  @ApiProperty({ type: Boolean, example: false })
  has_sub_tasks!: boolean;

  @ApiProperty({ type: Number, example: 0 })
  sub_tasks_count!: number;

  @ApiPropertyOptional({ type: Number, nullable: true })
  lead_employee_id!: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  lead_employee_name!: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Manager of the task project' })
  project_manager_id?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'QA assignee of a project task' })
  qa_assignee_id?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  qa_assignee_name?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  other_task_type!: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  parent_task_id!: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  parent_task_code?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  parent_task_title?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  project_id?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  project_no?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  project_name?: string | null;

  @ApiProperty({ type: Boolean, example: false })
  is_overdue!: boolean;

  @ApiPropertyOptional({ type: Date, nullable: true })
  started_at?: Date | null;

  @ApiPropertyOptional({ type: Number, example: 0 })
  actual_minutes?: number;

  @ApiPropertyOptional({ type: Boolean, example: false })
  is_timer_running?: boolean;

  @ApiPropertyOptional({ type: Date, nullable: true })
  timer_started_at?: Date | null;

  @ApiPropertyOptional({ type: Date, nullable: true })
  requested_at!: Date | null;

  @ApiPropertyOptional({ type: Date, nullable: true })
  completed_at!: Date | null;

  @ApiProperty({ type: Date })
  created_at!: Date;

  @ApiPropertyOptional({ type: Number, nullable: true })
  created_by?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  created_by_name?: string | null;

  @ApiPropertyOptional({ description: 'The viewer only tests this task (not working on it); shown so they can plan the testing' })
  as_tester?: boolean;

  @ApiProperty({ type: [TaskAssigneeSummaryDto] })
  assignees!: TaskAssigneeSummaryDto[];

  @ApiPropertyOptional({ type: () => [TaskLabelDto] })
  labels?: TaskLabelDto[];

  @ApiPropertyOptional({ type: Boolean, example: false })
  is_blocked?: boolean;

  @ApiPropertyOptional({ type: Number, example: 0 })
  blocked_by_count?: number;

  @ApiPropertyOptional({ type: [String], example: [] })
  blocked_by_codes?: string[];

  @ApiPropertyOptional({ type: Number, nullable: true, example: 5 })
  story_points?: number | null;
}

export class TaskBoardColumnsDto {
  @ApiProperty({ type: () => [TaskBoardCardDto] })
  assigned!: TaskBoardCardDto[];

  @ApiProperty({ type: () => [TaskBoardCardDto] })
  in_progress!: TaskBoardCardDto[];

  @ApiProperty({ type: () => [TaskBoardCardDto] })
  hold!: TaskBoardCardDto[];

  @ApiProperty({ type: () => [TaskBoardCardDto] })
  requested!: TaskBoardCardDto[];

  @ApiProperty({ type: () => [TaskBoardCardDto] })
  completed!: TaskBoardCardDto[];
}

export class TaskBoardCountsDto {
  @ApiProperty({ type: Number, example: 4 })
  assigned!: number;

  @ApiProperty({ type: Number, example: 2 })
  in_progress!: number;

  @ApiProperty({ type: Number, example: 1 })
  hold!: number;

  @ApiProperty({ type: Number, example: 1 })
  requested!: number;

  @ApiProperty({ type: Number, example: 5 })
  completed!: number;

  @ApiProperty({ type: Number, example: 13 })
  total!: number;
}

export class TaskBoardResultDto {
  @ApiProperty({ type: () => TaskBoardColumnsDto })
  columns!: TaskBoardColumnsDto;

  @ApiProperty({ type: () => TaskBoardCountsDto })
  counts!: TaskBoardCountsDto;
}

export class TaskSummaryDto {
  @ApiProperty({ type: Number, example: 13 })
  total!: number;

  @ApiProperty({ type: Number, example: 6 })
  todo_or_in_progress!: number;

  @ApiProperty({ type: Number, example: 1 })
  on_hold!: number;

  @ApiProperty({ type: Number, example: 1 })
  submitted!: number;

  @ApiProperty({ type: Number, example: 5 })
  approved!: number;

  @ApiProperty({ type: Number, example: 4 })
  assigned!: number;

  @ApiProperty({ type: Number, example: 2 })
  in_progress!: number;

  @ApiProperty({ type: Number, example: 1 })
  requested!: number;

  @ApiProperty({ type: Number, example: 0 })
  overdue!: number;

  @ApiProperty({ type: Number, example: 1 })
  completed_today!: number;

  @ApiProperty({ type: Number, example: 5 })
  completed_this_month!: number;
}

export class TaskHistoryItemDto {
  @ApiProperty({ type: String, example: '1' })
  history_id!: string;

  @ApiProperty({ type: Number, example: 1 })
  task_id!: number;

  @ApiProperty({ type: String, example: 'stage_changed' })
  event_type!: string;

  @ApiPropertyOptional({ type: Number, nullable: true })
  actor_id!: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  actor_name!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  from_stage!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  to_stage!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  note!: string | null;

  @ApiProperty({ type: Date })
  created_at!: Date;
}

export class TaskDetailDto {
  @ApiProperty({ type: Number, example: 1 })
  task_id!: number;

  @ApiProperty({ type: String, example: 'TSK-2026-0001' })
  task_code!: string;

  @ApiProperty({ type: String, example: 'Implement Authentication' })
  title!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ enum: ['low', 'medium', 'high'] })
  priority!: TaskPriority;

  @ApiPropertyOptional({ type: Number, nullable: true })
  task_type_id!: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  task_type_label!: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  issue_type_id!: number | null;

  @ApiPropertyOptional({ enum: ['story', 'task', 'bug', 'subtask'] })
  issue_type_code!: string;

  @ApiPropertyOptional({ type: String })
  issue_type_label!: string;

  @ApiPropertyOptional({ type: Number, nullable: true })
  epic_id!: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  epic_key!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  epic_name!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  epic_color!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  rank!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  due_date!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  start_date!: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  allocated_minutes!: number | null;

  @ApiProperty({ enum: ['assigned', 'in_progress', 'hold', 'requested', 'completed'] })
  stage!: TaskStage;

  @ApiProperty({ enum: ['personal', 'project', 'quick'] })
  source!: TaskSource;

  @ApiPropertyOptional({ type: String, nullable: true })
  review_note!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  hold_reason!: string | null;

  @ApiProperty({ type: Boolean, example: false })
  has_sub_tasks!: boolean;

  @ApiPropertyOptional({ type: Number, nullable: true })
  lead_employee_id!: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  lead_employee_name!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  other_task_type!: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  parent_task_id!: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  parent_task_code?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  parent_task_title?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  project_id?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  project_no?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  project_name?: string | null;

  @ApiProperty({ type: Number, example: 0 })
  sub_tasks_count!: number;

  @ApiPropertyOptional({ type: () => [TaskDetailDto], nullable: true })
  sub_tasks?: TaskDetailDto[];

  @ApiPropertyOptional({ type: Date, nullable: true })
  started_at!: Date | null;

  @ApiProperty({ type: Number, example: 0 })
  actual_minutes!: number;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 90 })
  remaining_estimate_minutes?: number | null;

  @ApiPropertyOptional({ type: Number, example: 90 })
  effective_remaining_minutes?: number;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 60 })
  qa_estimate_minutes?: number | null;

  @ApiPropertyOptional({ type: Date, nullable: true })
  overrun_notified_at?: Date | null;

  @ApiPropertyOptional({ type: Boolean, example: false })
  is_over_estimate?: boolean;

  @ApiProperty({ type: Boolean, example: false })
  is_timer_running!: boolean;

  @ApiPropertyOptional({ type: Date, nullable: true })
  timer_started_at!: Date | null;

  @ApiProperty({ type: [TaskWorkLogItemDto] })
  work_logs!: TaskWorkLogItemDto[];

  @ApiPropertyOptional({ type: Date, nullable: true })
  requested_at!: Date | null;

  @ApiPropertyOptional({ type: Date, nullable: true })
  completed_at!: Date | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  completed_by!: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  completed_by_name!: string | null;

  @ApiProperty({ type: Boolean, example: false })
  self_approved!: boolean;

  @ApiProperty({ type: Number, example: 1 })
  row_version!: number;

  @ApiProperty({ type: Date })
  created_at!: Date;

  @ApiPropertyOptional({ type: Number, nullable: true })
  created_by!: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  created_by_name!: string | null;

  @ApiProperty({ type: [TaskAssigneeSummaryDto] })
  assignees!: TaskAssigneeSummaryDto[];

  @ApiProperty({ type: [TaskHistoryItemDto] })
  history!: TaskHistoryItemDto[];

  @ApiPropertyOptional({ type: () => [TaskLabelDto] })
  labels?: TaskLabelDto[];

  @ApiPropertyOptional({ type: Boolean, example: false })
  is_blocked?: boolean;

  @ApiPropertyOptional({ type: Number, example: 0 })
  blocked_by_count?: number;

  @ApiPropertyOptional({ type: [String], example: [] })
  blocked_by_codes?: string[];

  @ApiPropertyOptional({ type: Number, nullable: true, example: 5 })
  story_points?: number | null;
}

export class CreateSubTaskDto {
  @ApiProperty({ type: String, example: 'Frontend UI layout', maxLength: 150 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title!: string;

  @ApiPropertyOptional({ type: Number, example: 60, description: 'Allocated minutes for sub task' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  allocated_minutes?: number;

  @ApiPropertyOptional({ type: Number, example: 5, description: 'Story points for sub task (0..999.9)' })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsNumber({ maxDecimalPlaces: 1 }, { message: 'Story points can have at most 1 decimal place.' })
  @Min(0, { message: 'Story points cannot be negative.' })
  @Max(999.9, { message: 'Story points cannot exceed 999.9.' })
  story_points?: number | null;

  @ApiPropertyOptional({ type: [Number], example: [1], description: 'One or many employees of the main task' })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  assignee_ids!: number[];

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string;

  @ApiPropertyOptional({ enum: ['low', 'medium', 'high'] })
  @IsOptional()
  @IsEnum(['low', 'medium', 'high'], { message: 'Please select the Priority: High, Medium or Low.' })
  priority?: TaskPriority;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  task_type_id?: number;

  @ApiPropertyOptional({ type: String, maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  other_task_type?: string;

  @ApiPropertyOptional({ type: String, example: '2026-11-20', description: 'Due date of the sub task (YYYY-MM-DD)' })
  @IsOptional()
  @IsString()
  due_date?: string;

  @ApiPropertyOptional({ type: String, example: '2026-11-10', description: 'Start date (YYYY-MM-DD)' })
  @IsOptional()
  @IsString()
  start_date?: string;
}

export class CreateTaskDto {
  @ApiProperty({ type: String, example: 'Fix production crash in auth', maxLength: 150 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title!: string;

  @ApiPropertyOptional({ type: String, example: 'Stacktrace points to token refresh', maxLength: 10000 })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string;

  @ApiPropertyOptional({ enum: ['low', 'medium', 'high'], default: 'medium' })
  @IsOptional()
  @IsEnum(['low', 'medium', 'high'], { message: 'Please select the Priority: High, Medium or Low.' })
  priority?: TaskPriority;

  @ApiPropertyOptional({ type: Number, example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  task_type_id?: number;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 10 })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  issue_type_id?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 5 })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  epic_id?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 1 })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  fix_version_id?: number | null;

  @ApiPropertyOptional({ type: [Number], example: [1, 2] })
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  component_ids?: number[];

  @ApiPropertyOptional({ type: String, example: '2026-10-31' })
  @IsOptional()
  @IsString()
  due_date?: string;

  @ApiPropertyOptional({ type: String, example: '2026-11-10', description: 'Start date (YYYY-MM-DD)' })
  @IsOptional()
  @IsString()
  start_date?: string;

  @ApiPropertyOptional({ type: Number, example: 120, description: 'Allocated minutes (max 14400)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(14400)
  allocated_minutes?: number;

  @ApiPropertyOptional({ type: String, example: '1w 2d', description: 'Jira duration string for Original estimate' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  allocated_duration?: string;

  @ApiPropertyOptional({ type: [Number], example: [1, 2], description: 'List of active employee IDs' })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  assignee_ids?: number[];

  @ApiPropertyOptional({ enum: ['personal', 'project', 'quick'], default: 'personal' })
  @IsOptional()
  @IsEnum(['personal', 'project', 'quick'])
  source?: TaskSource;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional()
  @IsBoolean()
  has_sub_tasks?: boolean;

  @ApiPropertyOptional({ type: Number, example: 1, description: 'Lead employee ID if has_sub_tasks is true' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  lead_employee_id?: number;

  @ApiPropertyOptional({ type: String, example: 'Security Audit', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  other_task_type?: string;

  @ApiPropertyOptional({ type: Number, description: 'QA assignee (project tasks only)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  qa_assignee_id?: number;

  @ApiPropertyOptional({ type: [CreateSubTaskDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateSubTaskDto)
  sub_tasks?: CreateSubTaskDto[];

  @ApiPropertyOptional({ type: Number, nullable: true, example: 5 })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsNumber({ maxDecimalPlaces: 1 }, { message: 'Story points can have at most 1 decimal place.' })
  @Min(0, { message: 'Story points cannot be negative.' })
  @Max(999.9, { message: 'Story points cannot exceed 999.9.' })
  story_points?: number | null;

  @ApiPropertyOptional({ type: Object, description: 'Custom field values keyed by field_id' })
  @IsOptional()
  @IsObject()
  custom_fields?: Record<string, string | number | number[] | null>;
}

/** Create from Task Management. Kept apart from CreateTaskDto so the quick-task route cannot set a project. */
export class CreateManagedTaskDto extends CreateTaskDto {
  @ApiPropertyOptional({ type: Number, description: 'Required for a Project Manager; ignored for an Admin' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  project_id?: number;
}

export class ManagedProjectDto {
  @ApiProperty({ type: Number, example: 3 })
  project_id!: number;

  @ApiProperty({ type: String, example: 'VM-IN003' })
  project_no!: string;

  @ApiProperty({ type: String, example: 'Vernoxy Pulse' })
  project_name!: string;

  @ApiProperty({ type: [Number] })
  member_ids!: number[];
}

export class UpdateTaskDto {
  @ApiPropertyOptional({ type: String, maxLength: 150 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title?: string;

  @ApiPropertyOptional({ type: String, maxLength: 10000 })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string;

  @ApiPropertyOptional({ enum: ['low', 'medium', 'high'] })
  @IsOptional()
  @IsEnum(['low', 'medium', 'high'], { message: 'Please select the Priority: High, Medium or Low.' })
  priority?: TaskPriority;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  task_type_id?: number;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  issue_type_id?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  epic_id?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  fix_version_id?: number | null;

  @ApiPropertyOptional({ type: [Number], example: [1, 2] })
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  component_ids?: number[];

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  due_date?: string;

  @ApiPropertyOptional({ type: String, example: '2026-11-10', description: 'Start date (YYYY-MM-DD)' })
  @IsOptional()
  @IsString()
  start_date?: string;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(14400)
  allocated_minutes?: number;

  @ApiPropertyOptional({ type: String, example: '2h 30m', description: 'Jira duration string for Original estimate' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  allocated_duration?: string;

  @ApiPropertyOptional({ type: [Number], description: 'Optional new list of 1 to 50 active employee IDs' })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsInt({ each: true })
  assignee_ids?: number[];

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  lead_employee_id?: number;

  @ApiPropertyOptional({ type: String, maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  other_task_type?: string;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'QA assignee of a project task; null removes the QA step' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  qa_assignee_id?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 5 })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsNumber({ maxDecimalPlaces: 1 }, { message: 'Story points can have at most 1 decimal place.' })
  @Min(0, { message: 'Story points cannot be negative.' })
  @Max(999.9, { message: 'Story points cannot exceed 999.9.' })
  story_points?: number | null;

  @ApiPropertyOptional({ type: Object, description: 'Custom field values keyed by field_id' })
  @IsOptional()
  @IsObject()
  custom_fields?: Record<string, string | number | number[] | null>;
}

export class MoveTaskStageDto {
  @ApiProperty({ enum: ['assigned', 'in_progress', 'in_qa', 'hold', 'requested', 'completed'], example: 'in_progress' })
  @IsEnum(['assigned', 'in_progress', 'in_qa', 'hold', 'requested', 'completed'])
  @IsNotEmpty()
  target_stage!: TaskStage;

  @ApiPropertyOptional({ type: String, maxLength: 500, description: 'Optional approval/rejection note' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @ApiPropertyOptional({ type: String, maxLength: 500, description: 'Mandatory reason when moving to hold' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  hold_reason?: string;
}

export class TaskBoardQueryDto {
  @ApiPropertyOptional({ type: String, description: 'Search title or task code' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: ['low', 'medium', 'high'] })
  @IsOptional()
  @IsEnum(['low', 'medium', 'high'], { message: 'Please select the Priority: High, Medium or Low.' })
  priority?: TaskPriority;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  task_type_id?: number;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  issue_type_id?: number;

  @ApiPropertyOptional({ enum: ['story', 'task', 'bug', 'subtask'] })
  @IsOptional()
  @IsEnum(['story', 'task', 'bug', 'subtask'])
  issue_type?: 'story' | 'task' | 'bug' | 'subtask';

  @ApiPropertyOptional({ type: Number, description: 'Filter by epic ID' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  epic_id?: number;

  @ApiPropertyOptional({ type: Number, description: 'Filter by assignee employee ID' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  assignee_id?: number;

  @ApiPropertyOptional({ type: Number, description: 'Filter by component ID' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  component_id?: number;

  @ApiPropertyOptional({ enum: ['assigned', 'in_progress', 'hold', 'requested', 'completed'] })
  @IsOptional()
  @IsEnum(['assigned', 'in_progress', 'hold', 'requested', 'completed'])
  stage?: TaskStage;

  @ApiPropertyOptional({ enum: ['personal', 'project', 'quick'] })
  @IsOptional()
  @IsEnum(['personal', 'project', 'quick'])
  source?: TaskSource;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  overdue_only?: boolean;

  @ApiPropertyOptional({ type: String, description: 'Filter by active label name across projects' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  label?: string;

  @ApiPropertyOptional({ type: Boolean, description: 'When true on My Tasks, return tasks watched by the user (and not assigned to them)' })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  watching?: boolean;
}

export class PendingReviewCountDto {
  @ApiProperty({ type: Number, example: 3 })
  pending_count!: number;
}

export class AssignableEmployeeDto {
  @ApiProperty({ type: Number, example: 1 })
  emp_id!: number;

  @ApiProperty({ type: String, example: 'Admin User' })
  name!: string;

  @ApiProperty({ type: String, example: 'admin@vernoxy.com' })
  email!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  avatar_url!: string | null;

  @ApiProperty({ type: String, example: 'Lead Developer' })
  role_name!: string;

  @ApiProperty({ type: String, example: 'Engineering' })
  department_name!: string;
}

export class TrackWorkSessionDto {
  @ApiProperty({ enum: ['start', 'pause', 'finish'], example: 'start' })
  @IsIn(['start', 'pause', 'finish'])
  @IsNotEmpty()
  action!: 'start' | 'pause' | 'finish';

  @ApiPropertyOptional({ type: String, example: 'Completed initial draft', nullable: true })
  @IsOptional()
  @IsString()
  note?: string | null;
}

export class AccessibleProjectMemberDto {
  @ApiProperty({ type: Number, example: 2 })
  emp_id!: number;

  @ApiProperty({ type: String, example: 'Jane Doe' })
  name!: string;
}

export class AccessibleProjectDto {
  @ApiProperty({ type: Number, example: 3 })
  project_id!: number;

  @ApiProperty({ type: String, example: 'VM-IN003' })
  project_no!: string;

  @ApiProperty({ type: String, example: 'Vernoxy Pulse' })
  project_name!: string;

  @ApiProperty({ type: Boolean, example: false })
  is_pm!: boolean;

  @ApiProperty({ type: [Number] })
  member_ids!: number[];

  @ApiProperty({ type: [AccessibleProjectMemberDto] })
  members!: AccessibleProjectMemberDto[];
}

export class CreateQuickTaskDto extends CreateTaskDto {
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Optional project to attach this quick task to' })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  project_id?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Optional sprint when project_id is provided' })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  sprint_id?: number | null;
}

export class ConvertQuickTaskDto {
  @ApiProperty({ type: Number, example: 3 })
  @Transform(({ value }) => (value === null || value === '' ? undefined : Number(value)))
  @IsInt({ message: 'Please select a project.' })
  project_id!: number;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  issue_type_id?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  epic_id?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  fix_version_id?: number | null;

  @ApiPropertyOptional({ type: [Number], example: [1, 2] })
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  component_ids?: number[];

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  sprint_id?: number | null;
}

export class ReopenTaskDto {
  @ApiProperty({ type: String, example: 'Regression found in staging tests', maxLength: 500 })
  @IsString({ message: 'Please enter a reason for reopening this task.' })
  @IsNotEmpty({ message: 'Please enter a reason for reopening this task.' })
  @MaxLength(500, { message: 'Reopen reason cannot exceed 500 characters.' })
  reason!: string;
}
