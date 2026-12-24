import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';

export class UpdateTaskIssueTypeDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    required: false,
    example: 12,
    description: 'ID of an active issue_type row in master_lookup, or null to reset to default Task.',
  })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' || value === undefined ? null : Number(value)))
  @IsInt()
  @Min(1)
  issue_type_id?: number | null;

  @ApiProperty({
    type: Boolean,
    required: false,
    description: 'True to convert a top-level issue to a sub-task; false to convert a sub-task to a top-level issue.',
  })
  @IsOptional()
  convert_to_subtask?: boolean;

  @ApiProperty({
    type: Number,
    nullable: true,
    required: false,
    description: 'Parent task ID when converting a top-level issue to a sub-task.',
  })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' || value === undefined ? null : Number(value)))
  @IsInt()
  @Min(1)
  parent_task_id?: number | null;
}
