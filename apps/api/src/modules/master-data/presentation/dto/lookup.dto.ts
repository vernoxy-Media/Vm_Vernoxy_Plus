import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsInt,
  IsBoolean,
  Min,
  IsIn,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';

export const ALLOWED_LOOKUP_TYPES = [
  'task_type',
  'issue_type',
  // Task Module and Project Management BFD dropdowns
  'task_priority',
  'task_stage',
  'task_source',
  'task_link_type',
  'bug_type',
  'bug_priority',
  'bug_status',
  'break_type',
  'project_status',
  'project_type',
  'lead_source',
  'lost_reason',
  'person_department',
  'request_type',
  'attendance_reason',
  'shift_type',
  'leave_type',
  'leave_applies_to',
  'leave_calendar_color',
  'expense_payment_mode',
  'employment_type',
  'gender',
  'blood_group',
  'deactivation_reason',
  'candidate_source',
  'job_portal',
  'notice_period',
  'probation_period',
  'candidate_stage',
  'rejection_reason',
  'addition_category',
  'deduction_category',
  'day_adjustment_reason',
  // Sales CRM masters kept by the Admin
  'service_fit',
  'designation',
  'nature_of_business',
  'document_category',
  'gidc_name',
  'gidc_phase',
  'city',
  'state',
  'country',
  'call_not_received_reason',
  // Project Tech Stack lists kept by the Admin
  'tech_frontend',
  'tech_backend',
  'tech_cloud',
  'tech_database',
];

export class LookupOptionsQueryDto {
  @ApiProperty({
    type: String,
    description: `Lookup type. Allowed: ${ALLOWED_LOOKUP_TYPES.join(', ')}`,
    example: 'task_type',
  })
  @IsString()
  @IsNotEmpty()
  type!: string;
}

export class LookupOptionDto {
  @ApiProperty({ type: Number, example: 1 })
  id!: number;

  @ApiProperty({ type: String, example: 'engineering' })
  code!: string;

  @ApiProperty({ type: String, example: 'Engineering' })
  label!: string;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'The row this one belongs to, such as the GIDC of an area' })
  parent_id?: number | null;
}

// ---- Full Lookup Item DTO (for CRUD management) ----

export class MasterLookupItemDto {
  @ApiProperty({ type: Number, example: 1 })
  id!: number;

  @ApiProperty({ type: String, example: 'task_type' })
  lookup_type!: string;

  @ApiProperty({ type: String, example: 'bug_fix' })
  code!: string;

  @ApiProperty({ type: String, example: 'Bug Fix' })
  label!: string;

  @ApiProperty({ type: Number, example: 10 })
  sort_order!: number;

  @ApiProperty({ type: Boolean, example: true })
  is_active!: boolean;

  @ApiProperty({ type: String, example: '2024-01-01T00:00:00.000Z' })
  created_at!: string;

  @ApiPropertyOptional({ type: Number, nullable: true })
  parent_id?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  parent_label?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  industry_id?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  industry_name?: string | null;
}

// ---- List Query ----

export class ListLookupsQueryDto {
  @ApiProperty({
    type: String,
    description: `Lookup type to list. Allowed: ${ALLOWED_LOOKUP_TYPES.join(', ')}`,
    example: 'task_type',
  })
  @IsString()
  @IsNotEmpty()
  @IsIn(ALLOWED_LOOKUP_TYPES, { message: `type must be one of: ${ALLOWED_LOOKUP_TYPES.join(', ')}` })
  type!: string;
}

// ---- Create DTO ----

export class CreateLookupDto {
  @ApiProperty({ type: String, description: 'Display label', example: 'Bug Fix' })
  @IsString()
  @IsNotEmpty()
  label!: string;

  @ApiPropertyOptional({ type: String, description: 'Unique code (auto-generated if not provided)', example: 'bug_fix' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  code?: string;

  @ApiPropertyOptional({ type: Number, description: 'Sort order', example: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sort_order?: number;

  @ApiPropertyOptional({ type: Boolean, description: 'Active status', default: true })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Parent row. Only a GIDC Area / Phase has one (a GIDC Name)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  parent_id?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Industry it belongs to. Only a Nature of Business has one; null means every industry' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  industry_id?: number | null;
}

// ---- Update DTO ----

export class UpdateLookupDto {
  @ApiPropertyOptional({ type: String, description: 'Display label', example: 'Critical Bug Fix' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  label?: string;

  @ApiPropertyOptional({ type: String, description: 'Code', example: 'critical_bug_fix' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  code?: string;

  @ApiPropertyOptional({ type: Number, description: 'Sort order', example: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sort_order?: number;

  @ApiPropertyOptional({ type: Boolean, description: 'Active status' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Parent row. Only a GIDC Area / Phase has one (a GIDC Name)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  parent_id?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Industry it belongs to. Only a Nature of Business has one; null means every industry' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  industry_id?: number | null;
}
