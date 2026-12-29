import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import type {
  AutomationActionType,
  AutomationConditionType,
  AutomationRuleDefinition,
  AutomationTriggerType,
} from '../../domain/entities/automation-rule.entity';

export class AutomationTriggerDto {
  @ApiProperty()
  @IsString()
  type!: AutomationTriggerType;

  @ApiProperty()
  @IsObject()
  config!: Record<string, any>;
}

export class AutomationConditionDto {
  @ApiProperty()
  @IsString()
  type!: AutomationConditionType;

  @ApiProperty()
  @IsObject()
  config!: Record<string, any>;
}

export class AutomationActionDto {
  @ApiProperty()
  @IsString()
  type!: AutomationActionType;

  @ApiProperty()
  @IsObject()
  config!: Record<string, any>;
}

export class AutomationRuleDefinitionDto implements AutomationRuleDefinition {
  @ApiProperty({ type: AutomationTriggerDto })
  @ValidateNested()
  @Type(() => AutomationTriggerDto)
  trigger!: AutomationTriggerDto;

  @ApiProperty({ type: [AutomationConditionDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AutomationConditionDto)
  conditions!: AutomationConditionDto[];

  @ApiProperty({ type: [AutomationActionDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AutomationActionDto)
  actions!: AutomationActionDto[];
}

export class CreateAutomationRuleDto {
  @ApiProperty()
  @IsString()
  @MaxLength(150)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_enabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  owner_emp_id?: number;

  @ApiProperty({ type: AutomationRuleDefinitionDto })
  @ValidateNested()
  @Type(() => AutomationRuleDefinitionDto)
  definition!: AutomationRuleDefinitionDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allow_other_rules?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notify_owner_on_error?: boolean;
}

export class UpdateAutomationRuleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_enabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  owner_emp_id?: number;

  @ApiPropertyOptional({ type: AutomationRuleDefinitionDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => AutomationRuleDefinitionDto)
  definition?: AutomationRuleDefinitionDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allow_other_rules?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notify_owner_on_error?: boolean;
}

export class ToggleAutomationRuleDto {
  @ApiProperty()
  @IsBoolean()
  is_enabled!: boolean;
}
