import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class IssueSearchQueryDto {
  @IsOptional()
  @IsString()
  project_id?: string;

  @IsOptional()
  @IsString()
  issue_type?: string;

  @IsOptional()
  @IsString()
  stage?: string;

  @IsOptional()
  @IsString()
  assignee_id?: string;

  @IsOptional()
  @IsString()
  reporter_id?: string;

  @IsOptional()
  @IsString()
  qa_assignee_id?: string;

  @IsOptional()
  @IsString()
  label?: string;

  @IsOptional()
  @IsString()
  epic_id?: string;

  @IsOptional()
  @IsString()
  sprint_id?: string;

  @IsOptional()
  @IsString()
  fix_version_id?: string;

  @IsOptional()
  @IsString()
  component_id?: string;

  @IsOptional()
  @IsString()
  priority?: string;

  @IsOptional()
  @IsString()
  due_from?: string;

  @IsOptional()
  @IsString()
  due_to?: string;

  @IsOptional()
  @IsString()
  created_from?: string;

  @IsOptional()
  @IsString()
  created_to?: string;

  @IsOptional()
  @IsString()
  updated_from?: string;

  @IsOptional()
  @IsString()
  updated_to?: string;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  watching?: boolean | string;

  @IsOptional()
  cf?: unknown;

  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @IsString()
  sort_by?: string;

  @IsOptional()
  @IsString()
  sort_dir?: string;

  @IsOptional()
  @IsString()
  page?: string;

  @IsOptional()
  @IsString()
  page_size?: string;

  @IsOptional()
  @IsIn(['xlsx', 'csv'])
  format?: 'xlsx' | 'csv';
}

export class CreateSavedFilterDto {
  @IsString()
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsIn(['private', 'project'])
  share_scope?: 'private' | 'project';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  project_id?: number | null;

  @IsOptional()
  @IsObject()
  criteria?: Record<string, unknown>;
}

export class UpdateSavedFilterDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsIn(['private', 'project'])
  share_scope?: 'private' | 'project';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  project_id?: number | null;

  @IsOptional()
  @IsObject()
  criteria?: Record<string, unknown>;
}

export class StarSavedFilterDto {
  @IsBoolean()
  starred!: boolean;
}
