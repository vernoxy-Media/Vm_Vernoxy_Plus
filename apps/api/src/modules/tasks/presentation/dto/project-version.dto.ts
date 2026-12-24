import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateProjectVersionDto {
  @IsString()
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string | null;

  @IsOptional()
  @IsString()
  start_date?: string | null;

  @IsOptional()
  @IsString()
  release_date?: string | null;
}

export class UpdateProjectVersionDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string | null;

  @IsOptional()
  @IsString()
  start_date?: string | null;

  @IsOptional()
  @IsString()
  release_date?: string | null;

  @IsOptional()
  @IsIn(['unreleased', 'released', 'archived'])
  status?: 'unreleased' | 'released' | 'archived';
}

export class ReleaseProjectVersionDto {
  @IsOptional()
  @IsString()
  release_date?: string | null;

  @IsOptional()
  @IsIn(['leave', 'move'])
  unresolved_action?: 'leave' | 'move';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  move_to_version_id?: number | null;
}

export class SetTaskFixVersionDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  fix_version_id?: number | null;
}

export class ReleaseNotesQueryDto {
  @IsOptional()
  @IsIn(['json', 'xlsx'])
  format?: 'json' | 'xlsx';
}
