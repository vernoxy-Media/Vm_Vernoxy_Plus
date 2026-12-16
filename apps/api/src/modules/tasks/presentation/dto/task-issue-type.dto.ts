import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';

export class UpdateTaskIssueTypeDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    example: 12,
    description: 'ID of an active issue_type row in master_lookup, or null to reset to default Task.',
  })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : Number(value)))
  @IsInt()
  @Min(1)
  issue_type_id!: number | null;
}
