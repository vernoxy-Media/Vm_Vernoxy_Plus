import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class BulkTaskUpdatesDto {
  @ApiPropertyOptional({ type: [Number], description: 'Replace assignees on selected tasks' })
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  assignee_ids?: number[];

  @ApiPropertyOptional({ enum: ['assigned', 'in_progress', 'in_qa', 'hold', 'requested', 'completed'] })
  @IsOptional()
  @IsEnum(['assigned', 'in_progress', 'in_qa', 'hold', 'requested', 'completed'])
  stage?: 'assigned' | 'in_progress' | 'in_qa' | 'hold' | 'requested' | 'completed';

  @ApiPropertyOptional({ description: 'Mandatory when moving to hold' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  hold_reason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Move selected tasks to sprint_id or null for Backlog' })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  sprint_id?: number | null;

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

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  issue_type_id?: number | null;

  @ApiPropertyOptional({ type: [Number] })
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  add_label_ids?: number[];

  @ApiPropertyOptional({ type: [Number] })
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  remove_label_ids?: number[];

  @ApiPropertyOptional({ type: [Number] })
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  add_component_ids?: number[];

  @ApiPropertyOptional({ type: [Number] })
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  remove_component_ids?: number[];

  @ApiPropertyOptional({ enum: ['low', 'medium', 'high'] })
  @IsOptional()
  @IsEnum(['low', 'medium', 'high'])
  priority?: 'low' | 'medium' | 'high';

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0)
  @Max(999.9)
  story_points?: number | null;
}

export class BulkTasksRequestDto {
  @ApiProperty({ type: [Number], minItems: 1, maxItems: 200 })
  @IsArray()
  @ArrayMinSize(1, { message: 'Select at least 1 task.' })
  @ArrayMaxSize(200, { message: 'Bulk actions are limited to 200 tasks at a time.' })
  @Type(() => Number)
  @IsInt({ each: true })
  task_ids!: number[];

  @ApiPropertyOptional({ enum: ['update', 'delete'], default: 'update' })
  @IsOptional()
  @IsEnum(['update', 'delete'])
  action?: 'update' | 'delete';

  @ApiPropertyOptional({ type: BulkTaskUpdatesDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => BulkTaskUpdatesDto)
  updates?: BulkTaskUpdatesDto;
}

export class BulkTaskResultItemDto {
  @ApiProperty()
  task_id!: number;

  @ApiPropertyOptional({ nullable: true })
  task_code?: string | null;

  @ApiPropertyOptional({ nullable: true })
  title?: string | null;

  @ApiProperty({ enum: ['updated', 'will_update', 'skipped', 'will_skip'] })
  status!: 'updated' | 'will_update' | 'skipped' | 'will_skip';

  @ApiPropertyOptional({ nullable: true })
  reason?: string | null;
}

export class BulkTasksResponseDto {
  @ApiProperty()
  total!: number;

  @ApiProperty()
  updated_count!: number;

  @ApiProperty()
  skipped_count!: number;

  @ApiProperty({ type: [BulkTaskResultItemDto] })
  results!: BulkTaskResultItemDto[];
}
