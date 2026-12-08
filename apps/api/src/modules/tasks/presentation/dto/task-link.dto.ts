import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class TaskLinkTypeDto {
  @ApiProperty({ type: Number })
  link_type_id!: number;

  @ApiProperty({ type: String })
  code!: string;

  @ApiProperty({ type: String })
  label!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  label_inward!: string | null;

  @ApiProperty({ type: Boolean })
  is_symmetric!: boolean;
}

export class CreateTaskLinkDto {
  @ApiProperty({ type: Number })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  link_type_id!: number;

  @ApiProperty({ type: Number })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  target_task_id!: number;

  @ApiPropertyOptional({ enum: ['outward', 'inward'], default: 'outward' })
  @IsOptional()
  @IsIn(['outward', 'inward'])
  direction?: 'outward' | 'inward';
}

export class SearchTasksQueryDto {
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  project_id?: number;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  exclude_id?: number;
}
