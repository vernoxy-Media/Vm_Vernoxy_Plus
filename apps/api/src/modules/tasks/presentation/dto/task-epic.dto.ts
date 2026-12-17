import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { EpicStatusCategory } from '../../domain/entities/project-epic.entity';

export class CreateProjectEpicDto {
  @ApiProperty({ type: String, maxLength: 150, example: 'Authentication & SSO' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  summary?: string | null;

  @ApiPropertyOptional({ type: String, example: '#6554C0' })
  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/, { message: 'Color must be a 6-digit hex code such as #6554C0.' })
  color?: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: '2026-06-01' })
  @IsOptional()
  @IsString()
  start_date?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '2026-06-30' })
  @IsOptional()
  @IsString()
  due_date?: string | null;

  @ApiPropertyOptional({ enum: ['todo', 'in_progress', 'done'], default: 'todo' })
  @IsOptional()
  @IsEnum(['todo', 'in_progress', 'done'])
  status_category?: EpicStatusCategory;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(1)
  owner_emp_id?: number | null;
}

export class UpdateProjectEpicDto {
  @ApiPropertyOptional({ type: String, maxLength: 150 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  summary?: string | null;

  @ApiPropertyOptional({ type: String, example: '#0052CC' })
  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/, { message: 'Color must be a 6-digit hex code such as #6554C0.' })
  color?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  start_date?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  due_date?: string | null;

  @ApiPropertyOptional({ enum: ['todo', 'in_progress', 'done'] })
  @IsOptional()
  @IsEnum(['todo', 'in_progress', 'done'])
  status_category?: EpicStatusCategory;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(1)
  owner_emp_id?: number | null;
}

export class UpdateTaskEpicDto {
  @ApiProperty({ type: Number, nullable: true, example: 5 })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? null : Number(value)))
  @Type(() => Number)
  @IsInt()
  @Min(1)
  epic_id!: number | null;
}
