import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CloneTaskDto {
  @ApiPropertyOptional({ maxLength: 150, description: 'Summary for the cloned issue (defaults to CLONE - <title>)' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  title?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  include_subtasks?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  include_links?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  include_labels_components?: boolean;
}

export class MoveTaskProjectDto {
  @ApiProperty({ type: Number, example: 2 })
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  target_project_id!: number;
}
