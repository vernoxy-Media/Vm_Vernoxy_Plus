import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  CREATABLE_TEMPLATE_CATEGORIES,
  TEMPLATE_MASTER_CATEGORY_KEYS,
} from '../../domain/entities/template-master';

export class ListTemplateMasterQueryDto {
  @ApiPropertyOptional({ description: 'Search by template name or purpose' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({ enum: TEMPLATE_MASTER_CATEGORY_KEYS })
  @IsOptional()
  @IsIn(TEMPLATE_MASTER_CATEGORY_KEYS)
  category?: (typeof TEMPLATE_MASTER_CATEGORY_KEYS)[number];

  @ApiPropertyOptional({ enum: ['active', 'inactive', 'all'], default: 'all' })
  @IsOptional()
  @IsIn(['active', 'inactive', 'all'])
  status?: 'active' | 'inactive' | 'all';

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}

export class CreateTemplateMasterDto {
  @ApiProperty({ example: 'Standard Monthly Salary Slip' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiProperty({ enum: CREATABLE_TEMPLATE_CATEGORIES })
  @IsIn(CREATABLE_TEMPLATE_CATEGORIES)
  category!: (typeof CREATABLE_TEMPLATE_CATEGORIES)[number];

  @ApiProperty({ example: 'Monthly compensation statement for active employees.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  purpose!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiProperty({ description: 'HTML template format content' })
  @IsString()
  @IsNotEmpty()
  content_html!: string;

  @ApiProperty({ default: true })
  @IsBoolean()
  is_active!: boolean;
}

export class UpdateTemplateMasterDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional({ enum: CREATABLE_TEMPLATE_CATEGORIES })
  @IsOptional()
  @IsIn(CREATABLE_TEMPLATE_CATEGORIES)
  category?: (typeof CREATABLE_TEMPLATE_CATEGORIES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  purpose?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  content_html?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
