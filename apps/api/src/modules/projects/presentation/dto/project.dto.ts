import {
  IsString,
  IsNotEmpty,
  IsEnum,
  IsOptional,
  IsDateString,
  IsInt,
  IsNumber,
  IsObject,
  IsArray,
  ArrayMaxSize,
  MaxLength,
  ValidateNested,
  IsBoolean,
  Min,
  Max,
  ValidateIf,
} from 'class-validator';
import { CreateSubTaskDto } from '../../../tasks/presentation/dto/task.dto';
import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateDeploymentDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  vercel_account?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  vercel_link?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  domain_link?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  storage_account?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  deployment_date?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  go_live_date?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  deployment_done_by?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  admin_login_link?: string;
}

export class CreateCredentialDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  admin_label?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  admin_id!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  admin_password!: string;
}

export class CreateProjectDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  project_name!: string;

  @ApiPropertyOptional({ description: 'Jira-style project key, 2-10 capital letters or digits starting with a letter (PWA). Suggested from the name when left out.', example: 'PWA' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  project_key?: string;

  @ApiProperty({ description: 'Project type (client, internal, product, maintenance, or custom lookup code)' })
  @IsString()
  @IsNotEmpty()
  project_type!: string;

  @ApiProperty({ description: 'Code of an active Service Fit in Master Data (Settings > Sales > Service Fits)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  category!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  other_category?: string;

  @ApiProperty()
  @IsDateString()
  start_date!: string;

  @ApiProperty()
  @IsDateString()
  deadline!: string;

  @ApiProperty()
  @IsInt()
  project_manager_id!: number;

  @ApiPropertyOptional({
    enum: [
      'new',
      'planning',
      'in_progress',
      'pending',
      'review',
      'delivered',
      'on_hold',
      'cancelled',
    ],
  })
  @IsOptional()
  @IsEnum([
    'new',
    'planning',
    'in_progress',
    'pending',
    'review',
    'delivered',
    'on_hold',
    'cancelled',
  ])
  project_status?:
    | 'new'
    | 'planning'
    | 'in_progress'
    | 'pending'
    | 'review'
    | 'delivered'
    | 'on_hold'
    | 'cancelled';

  @ApiProperty({ type: [Number] })
  @IsArray()
  @IsInt({ each: true })
  member_ids!: number[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  client_name?: string;

  @ApiPropertyOptional({ description: 'Detailed project description' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  lead_received_date?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  project_approved_date?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tech_frontend?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tech_backend?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tech_cloud?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tech_database?: string;

  @ApiPropertyOptional({ type: CreateDeploymentDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CreateDeploymentDto)
  deployment?: CreateDeploymentDto;

  @ApiPropertyOptional({ type: [CreateCredentialDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateCredentialDto)
  credentials?: CreateCredentialDto[];
}

export class UpdateProjectDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  project_name?: string;

  @ApiPropertyOptional({ description: 'Project type (client, internal, product, maintenance, or custom lookup code)' })
  @IsOptional()
  @IsString()
  project_type?: string;

  @ApiPropertyOptional({ description: 'Code of an active Service Fit in Master Data (Settings > Sales > Service Fits)' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  other_category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  start_date?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  deadline?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  project_manager_id?: number;

  @ApiPropertyOptional({
    enum: [
      'new',
      'planning',
      'in_progress',
      'pending',
      'review',
      'delivered',
      'on_hold',
      'cancelled',
    ],
  })
  @IsOptional()
  @IsEnum([
    'new',
    'planning',
    'in_progress',
    'pending',
    'review',
    'delivered',
    'on_hold',
    'cancelled',
  ])
  project_status?:
    | 'new'
    | 'planning'
    | 'in_progress'
    | 'pending'
    | 'review'
    | 'delivered'
    | 'on_hold'
    | 'cancelled';

  @ApiPropertyOptional({ type: [Number] })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  member_ids?: number[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  client_name?: string;

  @ApiPropertyOptional({ description: 'Detailed project description' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  lead_received_date?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  project_approved_date?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tech_frontend?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tech_backend?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tech_cloud?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tech_database?: string;

  @ApiPropertyOptional({ type: CreateDeploymentDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CreateDeploymentDto)
  deployment?: CreateDeploymentDto;

  @ApiPropertyOptional({ type: [CreateCredentialDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateCredentialDto)
  credentials?: CreateCredentialDto[];
}

export class UpdateProjectStatusDto {
  @ApiProperty({
    enum: [
      'new',
      'planning',
      'in_progress',
      'pending',
      'review',
      'delivered',
      'on_hold',
      'cancelled',
    ],
  })
  @IsEnum([
    'new',
    'planning',
    'in_progress',
    'pending',
    'review',
    'delivered',
    'on_hold',
    'cancelled',
  ])
  status!:
    | 'new'
    | 'planning'
    | 'in_progress'
    | 'pending'
    | 'review'
    | 'delivered'
    | 'on_hold'
    | 'cancelled';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional({ description: 'Admin only: deliver the project even though work is still open (a reason is required)' })
  @IsOptional()
  @IsBoolean()
  force?: boolean;
}

export class ProjectsFilterDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  project_type?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  project_manager_id?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  start_date?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  end_date?: string;
}

export class CreateSprintDto {
  @ApiProperty({ example: 'Sprint 1 - Foundation' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  sprint_name!: string;

  @ApiProperty({ example: '2026-10-21' })
  @IsDateString()
  start_date!: string;

  @ApiProperty({ example: '2026-11-04' })
  @IsDateString()
  end_date!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sprint_goal?: string;

  @ApiPropertyOptional({ enum: ['planned', 'active', 'completed'], default: 'planned' })
  @IsOptional()
  @IsEnum(['planned', 'active', 'completed'])
  status?: 'planned' | 'active' | 'completed';
}

export class UpdateSprintDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  sprint_name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  start_date?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  end_date?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sprint_goal?: string;

  @ApiPropertyOptional({ enum: ['planned', 'active', 'completed'] })
  @IsOptional()
  @IsEnum(['planned', 'active', 'completed'])
  status?: 'planned' | 'active' | 'completed';
}

export class StartSprintDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  sprint_name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  start_date?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  end_date?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sprint_goal?: string;
}

export class SprintReportQueryDto {
  @ApiPropertyOptional({ enum: ['points', 'count'], default: 'points' })
  @IsOptional()
  @IsEnum(['points', 'count'])
  metric?: 'points' | 'count';
}

/** Same fields and rules as Create Task in the Task Module, plus Sprint (Project BFD 2.7). */
export class CreateProjectTaskDto {
  @ApiProperty({ example: 'Design Homepage UI' })
  @IsString({ message: 'Please enter the Task Name.' })
  @IsNotEmpty({ message: 'Please enter the Task Name.' })
  @MaxLength(150, { message: 'Task Name cannot be longer than 150 characters.' })
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string;

  @ApiPropertyOptional({ example: 180, nullable: true })
  @ValidateIf((o) => !o.is_quick_create || (o.allocated_minutes !== undefined && o.allocated_minutes !== null))
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt({ message: 'Allocated Time is mandatory and must be greater than zero.' })
  @Min(1, { message: 'Allocated Time is mandatory and must be greater than zero.' })
  @Max(14400)
  allocated_minutes?: number | null;

  @ApiPropertyOptional({ type: [Number], example: [1] })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  assignee_ids?: number[];

  @ApiPropertyOptional({ type: [Number], example: [1, 2] })
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  component_ids?: number[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  has_sub_tasks?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  lead_employee_id?: number;

  @ApiPropertyOptional({ type: [CreateSubTaskDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateSubTaskDto)
  sub_tasks?: CreateSubTaskDto[];

  @ApiPropertyOptional({ enum: ['low', 'medium', 'high'], default: 'medium' })
  @IsOptional()
  @IsEnum(['low', 'medium', 'high'], { message: 'Please select the Priority: High, Medium or Low.' })
  priority?: 'low' | 'medium' | 'high';

  @ApiPropertyOptional({ example: 1, nullable: true })
  @ValidateIf((o) => !o.is_quick_create || (o.task_type_id !== undefined && o.task_type_id !== null))
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt({ message: 'Please select the Task Type.' })
  task_type_id?: number | null;

  @ApiPropertyOptional({ description: 'Compact inline + Create mode makes allocated_minutes and task_type_id optional' })
  @IsOptional()
  @IsBoolean()
  is_quick_create?: boolean;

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

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100, { message: 'Other Task Type cannot be longer than 100 characters.' })
  other_task_type?: string;

  @ApiPropertyOptional({ example: 2, description: 'Optional QA assignee who tests the task after the developer finishes' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  qa_assignee_id?: number;

  @ApiPropertyOptional({ example: 1, nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  sprint_id?: number | null;

  @ApiPropertyOptional({ example: '2026-11-10', description: 'Start date (YYYY-MM-DD)' })
  @IsOptional()
  @IsString()
  start_date?: string;

  @ApiPropertyOptional({ example: '2026-11-20', description: 'Due date (YYYY-MM-DD)' })
  @IsOptional()
  @IsString()
  due_date?: string;

  @ApiPropertyOptional({ example: 5, nullable: true })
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

export class CreateDiscussionDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  message!: string;

  @ApiPropertyOptional({ description: 'Files shared with the message: [{ attachment_id, name, mime, size, url }], at most 10' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  attachments?: Array<{ attachment_id: number; name: string; mime: string; size: number; url: string }>;

  @ApiPropertyOptional({ type: [Number], description: 'Employee IDs tagged with @ in the message' })
  @IsOptional()
  @IsArray()
  tagged_employee_ids?: number[];
}

/** Project BFD 3.5 Create Bug. Status is system-set (New). */
export class CreateBugDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  task_id?: number;

  @ApiProperty()
  @IsString({ message: 'Please enter the Title.' })
  @IsNotEmpty({ message: 'Please enter the Title.' })
  @MaxLength(200)
  title!: string;

  @ApiProperty()
  @IsString({ message: 'Please enter the Description.' })
  @IsNotEmpty({ message: 'Please enter the Description.' })
  @MaxLength(5000)
  description!: string;

  @ApiProperty()
  @IsString({ message: 'Please enter the Steps to Reproduce.' })
  @IsNotEmpty({ message: 'Please enter the Steps to Reproduce.' })
  @MaxLength(5000)
  steps_to_reproduce!: string;

  @ApiProperty()
  @IsString({ message: 'Please enter the Expected Result.' })
  @IsNotEmpty({ message: 'Please enter the Expected Result.' })
  @MaxLength(5000)
  expected_result!: string;

  @ApiProperty()
  @IsString({ message: 'Please enter the Actual Result.' })
  @IsNotEmpty({ message: 'Please enter the Actual Result.' })
  @MaxLength(5000)
  actual_result!: string;

  @ApiProperty()
  @Type(() => Number)
  @IsInt({ message: 'Please select the employee in Assigned To.' })
  assigned_to!: number;

  @ApiPropertyOptional({ nullable: true, description: 'Who tests the fix; left out, the person who reports the bug does' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Please select a valid QA person.' })
  qa_assignee_id?: number | null;

  @ApiPropertyOptional({ type: String, default: 'low', description: 'Code of an active Bug Priority in Master Data' })
  @IsOptional()
  @IsString({ message: 'Please select the Priority.' })
  @MaxLength(50)
  priority?: string;

  @ApiProperty({ type: String, description: 'Code of an active Bug Type in Master Data' })
  @IsString({ message: 'Please select the Bug Type.' })
  @IsNotEmpty({ message: 'Please select the Bug Type.' })
  @MaxLength(50)
  bug_type!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  other_bug_type?: string;

  @ApiPropertyOptional({ description: 'Storage key or URL of the uploaded file (max 5 MB)' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  attachment_url?: string;

  @ApiPropertyOptional({ example: '2026-11-10', description: 'Start date (YYYY-MM-DD)' })
  @IsOptional()
  @IsString()
  start_date?: string;

  @ApiPropertyOptional({ example: '2026-11-20', description: 'Due date (YYYY-MM-DD)' })
  @IsOptional()
  @IsString()
  due_date?: string;

  @ApiPropertyOptional({ example: 5, nullable: true })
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

export class UpdateBugStatusDto {
  @ApiProperty({
    enum: [
      'new',
      'open',
      'ready_for_dev',
      'dev_in_progress',
      'ready_for_qa',
      'qa_in_progress',
      'done',
      'not_a_bug',
    ],
  })
  @IsEnum([
    'new',
    'open',
    'ready_for_dev',
    'dev_in_progress',
    'ready_for_qa',
    'qa_in_progress',
    'done',
    'not_a_bug',
  ])
  @IsNotEmpty()
  status!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;
}

export class UpdateBugQaAssigneeDto {
  @ApiProperty({ type: Number, nullable: true, description: 'A project member, or null for the person who reported the bug' })
  @ValidateIf((o: UpdateBugQaAssigneeDto) => o.qa_assignee_id !== null)
  @IsInt({ message: 'Please select a valid QA person.' })
  @Min(1, { message: 'Please select a valid QA person.' })
  qa_assignee_id!: number | null;
}

export class AddBugCommentDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  comment!: string;
}

export class MoveTaskSprintDto {
  @ApiPropertyOptional({ nullable: true, description: 'Target sprint id; null or omitted sends the task to the backlog' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sprint_id?: number | null;
}

export class RankProjectTaskDto {
  @ApiProperty({ type: Number, example: 42 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  task_id!: number;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Target sprint id; null moves to backlog; omitted keeps current sprint',
  })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  sprint_id?: number | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Place the moved task immediately before (above) this task ID',
  })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  before_task_id?: number | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Place the moved task immediately after (below) this task ID',
  })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  after_task_id?: number | null;
}

export class CompleteSprintDto {
  @ApiPropertyOptional({ nullable: true, description: 'Sprint that receives the unfinished tasks; omitted means the backlog' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  move_to_sprint_id?: number | null;
}

/** Change the start and / or due date of a bug. A date left out stays as it is; null clears it. */
export class UpdateBugDatesDto {
  @ApiPropertyOptional({ nullable: true, example: '2026-11-10' })
  @IsOptional()
  @IsString()
  start_date?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '2026-11-20' })
  @IsOptional()
  @IsString()
  due_date?: string | null;
}
