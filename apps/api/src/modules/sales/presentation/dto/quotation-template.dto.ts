import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsArray, IsBoolean, IsInt, IsNumber, IsOptional, IsString, MaxLength, Min, ValidateNested } from 'class-validator';

const bool = ({ value }: { value: unknown }) =>
  value === 'true' || value === true ? true : value === 'false' || value === false ? false : value;

export class ListQuotationTemplatesQueryDto {
  @ApiPropertyOptional({ description: 'Search by template name, service type, or title' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @ApiPropertyOptional({ description: 'Filter by active status' })
  @IsOptional()
  @Transform(bool)
  @IsBoolean()
  is_active?: boolean;
}

export class QuotationTemplateItemDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sr_no?: number;

  @ApiProperty({ example: 'User & Role Management' })
  @IsString()
  @MaxLength(200)
  service_name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  key_features?: string | null;

  @ApiPropertyOptional({ example: 'Each' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  unit?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  amount?: number | null;

  @ApiPropertyOptional({ example: 'Inclusive' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  amount_note?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sort_order?: number;
}

export class QuotationTemplateBodyDto {
  @ApiProperty({ example: 'Student Teacher Data Management System' })
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiProperty({ example: 'Custom Software / ERP / CRM' })
  @IsString()
  @MaxLength(150)
  service_type!: string;

  @ApiProperty({ example: 'Quotation For Student & Teacher Management System' })
  @IsString()
  @MaxLength(250)
  title!: string;

  @ApiProperty()
  @IsString()
  about_us!: string;

  @ApiProperty()
  @IsString()
  major_services!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  system_overview?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  key_highlights?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  objective?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  terms_and_conditions?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  signature_block?: string | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiProperty({ type: [QuotationTemplateItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuotationTemplateItemDto)
  items!: QuotationTemplateItemDto[];
}

export class QuotationTemplateStatusBodyDto {
  @ApiProperty()
  @IsBoolean()
  is_active!: boolean;
}
