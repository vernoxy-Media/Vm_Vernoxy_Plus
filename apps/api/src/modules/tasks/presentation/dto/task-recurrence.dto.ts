import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpsertTaskRecurrenceDto {
  @ApiProperty({ enum: ['daily', 'weekly', 'monthly'] })
  @IsIn(['daily', 'weekly', 'monthly'])
  frequency!: 'daily' | 'weekly' | 'monthly';

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  @Max(365)
  interval_count!: number;

  @ApiPropertyOptional({ type: [Number], example: [1, 4] })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  days_of_week?: number[] | null;

  @ApiPropertyOptional({ type: Number, example: 15 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  day_of_month?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_last_day_of_month?: boolean;

  @ApiProperty({ example: '2027-01-01' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  start_date!: string;

  @ApiProperty({ enum: ['never', 'on_date', 'after_count'] })
  @IsIn(['never', 'on_date', 'after_count'])
  end_type!: 'never' | 'on_date' | 'after_count';

  @ApiPropertyOptional({ example: '2027-12-31' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  end_date?: string | null;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @IsInt()
  @Min(1)
  max_occurrences?: number | null;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  due_offset_days?: number;
}

export class UpdateTaskRecurrenceStatusDto {
  @ApiProperty({ enum: ['active', 'paused'] })
  @IsIn(['active', 'paused'])
  status!: 'active' | 'paused';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  pause_reason?: string | null;
}
