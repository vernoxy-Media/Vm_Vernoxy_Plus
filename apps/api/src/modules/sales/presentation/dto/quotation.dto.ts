import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ListQuotationsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: ['draft', 'sent', 'accepted', 'rejected'] })
  @IsOptional()
  @IsString()
  @IsIn(['draft', 'sent', 'accepted', 'rejected'])
  status?: string;
}

export class ListQuotationProjectsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;
}

export class QuotationItemBodyDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sr_no!: number;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  service_name!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  key_features?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  unit?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  amount?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  amount_note?: string | null;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sort_order!: number;
}

export class QuotationBodyDto {
  @ApiProperty()
  @IsString()
  quotation_date!: string;

  @ApiPropertyOptional({ nullable: true, type: String, description: 'The last day the offer can be accepted, YYYY-MM-DD' })
  @IsOptional()
  @IsString()
  valid_until?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  template_id?: number | null;

  @ApiProperty()
  @IsString()
  @MaxLength(150)
  service_type!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  project_id?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  client_id?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  lead_id?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  company_id?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  contact_person?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  kind_attn_client_name?: string | null;

  @ApiProperty()
  @IsString()
  @MaxLength(150)
  kind_attn_company_name!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  kind_attn_location?: string | null;

  @ApiProperty()
  @IsString()
  @MaxLength(150)
  prepared_by_name!: string;

  @ApiProperty()
  @IsString()
  prepared_by_date!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  prepared_by_email?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  prepared_by_phone?: string | null;

  @ApiProperty()
  @IsString()
  @MaxLength(250)
  title!: string;

  @ApiProperty()
  @IsString()
  about_us!: string;

  @ApiProperty()
  @IsString()
  major_services!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  system_overview?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  key_highlights?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  objective?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  terms_and_conditions?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  signature_block?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  cover_photo?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  about_photo?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  logo_photo?: string | null;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  gst_percent?: number;

  @ApiProperty({ type: [QuotationItemBodyDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuotationItemBodyDto)
  items!: QuotationItemBodyDto[];
}

export class QuotationStatusBodyDto {
  @ApiProperty({ enum: ['draft', 'sent', 'accepted', 'rejected'] })
  @IsString()
  @IsIn(['draft', 'sent', 'accepted', 'rejected'])
  status!: string;
}
