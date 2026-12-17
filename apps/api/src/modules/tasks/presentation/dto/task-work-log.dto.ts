import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class ListTaskWorkLogsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  include_subtasks?: boolean;
}

export class TaskWorkLogEntryDto {
  @ApiProperty() work_log_id!: number;
  @ApiProperty() task_id!: number;
  @ApiPropertyOptional() task_code?: string;
  @ApiPropertyOptional() task_title?: string;
  @ApiProperty() employee_id!: number;
  @ApiProperty() employee_name!: string;
  @ApiPropertyOptional({ nullable: true }) employee_avatar_url?: string | null;
  @ApiProperty({ enum: ['development', 'qa', 'bug_fix'] }) category!: string;
  @ApiProperty() started_at!: Date;
  @ApiProperty() duration_minutes!: number;
  @ApiPropertyOptional({ nullable: true }) description!: string | null;
  @ApiProperty({ enum: ['timer', 'manual', 'legacy'] }) source!: string;
  @ApiPropertyOptional({ nullable: true }) edited_at!: Date | null;
  @ApiPropertyOptional({ nullable: true }) edited_by!: number | null;
  @ApiPropertyOptional({ nullable: true }) edited_by_name?: string | null;
  @ApiProperty() created_at!: Date;
}

export class TaskCategoryTotalsDto {
  @ApiProperty() development_minutes!: number;
  @ApiProperty() qa_minutes!: number;
  @ApiProperty() bug_fix_minutes!: number;
  @ApiProperty() total_minutes!: number;
}

export class TaskWorkLogsResponseDto {
  @ApiProperty() task_id!: number;
  @ApiProperty() include_subtasks!: boolean;
  @ApiProperty({ type: [TaskWorkLogEntryDto] }) items!: TaskWorkLogEntryDto[];
  @ApiProperty({ type: TaskCategoryTotalsDto }) totals!: TaskCategoryTotalsDto;
  @ApiPropertyOptional({ enum: ['development', 'qa', 'bug_fix'], description: 'Category the Log work dialog pre-selects for the caller' })
  default_category?: string;
}

export class CreateTaskWorkLogDto {
  @ApiPropertyOptional({ description: 'Jira duration string, e.g. "1h 30m", "2d", "90m"' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  duration?: string;

  @ApiPropertyOptional({ description: 'Explicit duration in minutes (> 0)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(144000)
  duration_minutes?: number;

  @ApiPropertyOptional({ description: 'ISO timestamp when work started (cannot be in the future; default: now minus the duration)' })
  @IsOptional()
  @IsDateString()
  started_at?: string;

  @ApiPropertyOptional({ enum: ['development', 'qa', 'bug_fix'], description: 'Default: the category rule for the caller' })
  @IsOptional()
  @IsIn(['development', 'qa', 'bug_fix'])
  category?: 'development' | 'qa' | 'bug_fix';

  @ApiPropertyOptional({ enum: ['auto', 'leave', 'set'], default: 'auto' })
  @IsOptional()
  @IsIn(['auto', 'leave', 'set'])
  remaining_mode?: 'auto' | 'leave' | 'set';

  @ApiPropertyOptional({ description: 'New remaining estimate when remaining_mode = set (Jira duration string)' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  remaining_duration?: string;

  @ApiPropertyOptional({ description: 'New remaining estimate in minutes when remaining_mode = set' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(144000)
  remaining_minutes?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiPropertyOptional({ description: 'Required when PM/Admin logs work on a completed task' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string | null;
}

export class UpdateTaskWorkLogDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  duration?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(144000)
  duration_minutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  started_at?: string;

  @ApiPropertyOptional({ enum: ['development', 'qa', 'bug_fix'] })
  @IsOptional()
  @IsIn(['development', 'qa', 'bug_fix'])
  category?: 'development' | 'qa' | 'bug_fix';

  @ApiPropertyOptional({ enum: ['auto', 'leave', 'set'], default: 'auto' })
  @IsOptional()
  @IsIn(['auto', 'leave', 'set'])
  remaining_mode?: 'auto' | 'leave' | 'set';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  remaining_duration?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(144000)
  remaining_minutes?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiPropertyOptional({ description: 'Required when PM/Admin edits a log on a completed task' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string | null;
}

export class DeleteTaskWorkLogDto {
  @ApiPropertyOptional({ enum: ['auto', 'leave', 'set'], default: 'auto' })
  @IsOptional()
  @IsIn(['auto', 'leave', 'set'])
  remaining_mode?: 'auto' | 'leave' | 'set';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  remaining_duration?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(144000)
  remaining_minutes?: number;

  @ApiPropertyOptional({ description: 'Required when PM/Admin deletes a log on a completed task' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string | null;
}

export class UpdateTaskEstimatesDto {
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Original estimate in minutes (1..14400) or null to clear' })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(1)
  @Max(14400)
  allocated_minutes?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'Original estimate Jira duration string (e.g. "2h 30m", "1w 2d") or empty to clear' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  allocated_duration?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Explicit remaining estimate in minutes (0..144000) or null to resume automatic calculation' })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(0)
  @Max(144000)
  remaining_estimate_minutes?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'Remaining estimate Jira duration string (e.g. "1d 2h", "0m") or empty to resume auto' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  remaining_duration?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'QA estimate in minutes (0..14400) or null to clear' })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(0)
  @Max(14400)
  qa_estimate_minutes?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'QA estimate Jira duration string (e.g. "1h 30m") or empty to clear' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  qa_duration?: string | null;
}
