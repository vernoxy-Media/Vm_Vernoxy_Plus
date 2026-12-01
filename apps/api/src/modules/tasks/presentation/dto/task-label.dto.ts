import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';

export class TaskLabelDto {
  @ApiProperty({ type: Number })
  label_id!: number;

  @ApiProperty({ type: Number })
  project_id!: number;

  @ApiProperty({ type: String, example: 'Backend' })
  name!: string;

  @ApiProperty({ type: String, example: '#0052CC' })
  color!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  description!: string | null;
}

export class CreateProjectLabelDto {
  @ApiProperty({ type: String, example: 'Backend', maxLength: 40 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  name!: string;

  @ApiProperty({ type: String, example: '#0052CC' })
  @IsString()
  @IsNotEmpty()
  @Matches(/^#[0-9A-Fa-f]{6}$/, { message: 'Color must be a 6-digit hex code like #0052CC' })
  color!: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string | null;
}

export class UpdateProjectLabelDto {
  @ApiPropertyOptional({ type: String, maxLength: 40 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  name?: string;

  @ApiPropertyOptional({ type: String, example: '#00875A' })
  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/, { message: 'Color must be a 6-digit hex code like #00875A' })
  color?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string | null;
}

export class AttachTaskLabelDto {
  @ApiProperty({ type: Number, example: 12 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  label_id!: number;
}
