import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateTaskCommentDto {
  @ApiProperty({ type: String, example: 'Please check the edge case on mobile view.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  body!: string;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  parent_comment_id?: number | null;

  @ApiPropertyOptional({ type: [Number], default: [] })
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @ArrayMaxSize(50)
  mentioned_emp_ids?: number[];

  @ApiPropertyOptional({ type: [Number], default: [] })
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @ArrayMaxSize(10)
  attachment_ids?: number[];
}

export class UpdateTaskCommentDto {
  @ApiProperty({ type: String, example: 'Updated comment body.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  body!: string;

  @ApiPropertyOptional({ type: [Number], default: [] })
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @ArrayMaxSize(50)
  mentioned_emp_ids?: number[];

  @ApiPropertyOptional({ type: [Number] })
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @ArrayMaxSize(10)
  attachment_ids?: number[];
}

export class ToggleCommentReactionDto {
  @ApiProperty({ type: String, example: '👍' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  emoji!: string;
}

export class TaskCommentAttachmentDto {
  @ApiProperty({ type: Number })
  attachment_id!: number;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: String })
  mime!: string;

  @ApiProperty({ type: Number })
  size!: number;

  @ApiProperty({ type: String })
  url!: string;
}

export class TaskCommentReactionSummaryDto {
  @ApiProperty({ type: String })
  emoji!: string;

  @ApiProperty({ type: Number })
  count!: number;

  @ApiProperty({ type: Boolean })
  reacted_by_me!: boolean;

  @ApiProperty({ type: [Number] })
  employee_ids!: number[];
}

export class TaskCommentMentionedEmployeeDto {
  @ApiProperty({ type: Number })
  emp_id!: number;

  @ApiProperty({ type: String })
  name!: string;
}

export class TaskCommentResponseDto {
  @ApiProperty({ type: Number })
  comment_id!: number;

  @ApiProperty({ type: Number })
  task_id!: number;

  @ApiPropertyOptional({ type: Number, nullable: true })
  parent_comment_id!: number | null;

  @ApiProperty({ type: Number })
  author_emp_id!: number;

  @ApiProperty({ type: String })
  author_name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  author_avatar!: string | null;

  @ApiProperty({ type: String })
  body!: string;

  @ApiProperty({ type: [Number] })
  mentioned_emp_ids!: number[];

  @ApiProperty({ type: [TaskCommentMentionedEmployeeDto] })
  mentioned_employees!: TaskCommentMentionedEmployeeDto[];

  @ApiProperty({ type: [TaskCommentAttachmentDto] })
  attachments!: TaskCommentAttachmentDto[];

  @ApiProperty({ type: [TaskCommentReactionSummaryDto] })
  reactions!: TaskCommentReactionSummaryDto[];

  @ApiProperty({ type: Boolean })
  is_edited!: boolean;

  @ApiPropertyOptional({ type: String, nullable: true })
  edited_at!: Date | null;

  @ApiPropertyOptional({ type: Boolean })
  is_deleted?: boolean;

  @ApiProperty({ type: String })
  created_at!: Date;

  @ApiPropertyOptional({ type: String, nullable: true })
  updated_at!: Date | null;

  @ApiProperty({ type: () => [TaskCommentResponseDto] })
  replies!: TaskCommentResponseDto[];
}

export class TaskMentionableEmployeeDto {
  @ApiProperty({ type: Number })
  emp_id!: number;

  @ApiProperty({ type: String })
  name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  role_name!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  profile_picture!: string | null;
}
