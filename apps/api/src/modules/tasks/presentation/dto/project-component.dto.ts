import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateProjectComponentDto {
  @ApiProperty({ example: 'Backend API' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Transform(({ value }) =>
    value === null || value === ''
      ? null
      : value === undefined
        ? undefined
        : Number(value),
  )
  @IsInt()
  lead_emp_id?: number | null;

  @ApiPropertyOptional({
    enum: ['none', 'component_lead', 'project_lead'],
    default: 'none',
  })
  @IsOptional()
  @IsIn(['none', 'component_lead', 'project_lead'])
  default_assignee?: 'none' | 'component_lead' | 'project_lead';
}

export class UpdateProjectComponentDto {
  @ApiPropertyOptional({ example: 'Backend API' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @Transform(({ value }) =>
    value === null || value === ''
      ? null
      : value === undefined
        ? undefined
        : Number(value),
  )
  @IsInt()
  lead_emp_id?: number | null;

  @ApiPropertyOptional({ enum: ['none', 'component_lead', 'project_lead'] })
  @IsOptional()
  @IsIn(['none', 'component_lead', 'project_lead'])
  default_assignee?: 'none' | 'component_lead' | 'project_lead';
}

export class SetTaskComponentsDto {
  @ApiProperty({ type: [Number], example: [1, 2] })
  @IsArray()
  @IsInt({ each: true })
  component_ids!: number[];
}
