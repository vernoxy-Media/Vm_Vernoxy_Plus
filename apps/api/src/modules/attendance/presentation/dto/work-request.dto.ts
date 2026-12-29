import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsNumber, IsObject, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateIf, ValidateNested,
} from 'class-validator';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const KINDS = ['wfh', 'remote', 'on_duty', 'partial_day', 'overtime'] as const;
const dateMsg = { message: 'The date must be written as YYYY-MM-DD.' };
const timeMsg = { message: 'The time must be written as HH:MM.' };

export class CreateWorkRequestDto {
  @ApiPropertyOptional({ description: 'Administrators only: raise it for this employee' })
  @IsOptional() @IsInt()
  emp_id?: number;

  @ApiProperty({ enum: KINDS })
  @IsIn(KINDS)
  kind!: (typeof KINDS)[number];

  @ApiProperty({ example: '2026-11-14' })
  @Matches(DATE, dateMsg)
  from_date!: string;

  @ApiPropertyOptional({ example: '2026-11-15', description: 'The same day when left out' })
  @IsOptional() @Matches(DATE, dateMsg)
  to_date?: string;

  @ApiPropertyOptional({ enum: ['FULL_DAY', 'FIRST_HALF', 'SECOND_HALF'] })
  @IsOptional() @IsIn(['FULL_DAY', 'FIRST_HALF', 'SECOND_HALF'])
  day_part?: 'FULL_DAY' | 'FIRST_HALF' | 'SECOND_HALF';

  @ApiPropertyOptional({ enum: ['late_arrival', 'early_leaving', 'time_off'] })
  @IsOptional() @IsIn(['late_arrival', 'early_leaving', 'time_off'])
  partial_kind?: 'late_arrival' | 'early_leaving' | 'time_off';

  @ApiPropertyOptional({ example: '14:00' })
  @IsOptional() @Matches(TIME, timeMsg)
  start_time?: string;

  @ApiPropertyOptional({ example: 60 })
  @IsOptional() @IsInt() @Min(1) @Max(1440)
  minutes?: number;

  @ApiPropertyOptional({ example: 'Client office, Vapi' })
  @IsOptional() @IsString() @MaxLength(150)
  place?: string;

  @ApiProperty()
  @IsString() @IsNotEmpty() @MaxLength(500)
  reason!: string;
}

export class WorkRequestQueryDto {
  @IsOptional() @IsIn(['me', 'team']) scope?: string;
  @IsOptional() @IsIn(['pending', 'approved', 'rejected', 'cancelled']) status?: string;
  @IsOptional() @IsIn(KINDS) kind?: string;
  @IsOptional() @Matches(DATE, dateMsg) from?: string;
  @IsOptional() @Matches(DATE, dateMsg) to?: string;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
}

export class DecideWorkRequestDto {
  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(300)
  comment?: string;
}

export class BulkWorkRequestDto {
  @ApiProperty({ type: [Number] })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsInt({ each: true })
  ids!: number[];
}

export class SaveRosterDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @IsInt({ each: true })
  emp_ids!: number[];

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(62) @Matches(DATE, { ...dateMsg, each: true })
  dates!: string[];

  @ApiProperty({ enum: ['shift', 'off', 'usual'], description: 'usual takes the roster away: the normal shift counts again' })
  @IsIn(['shift', 'off', 'usual'])
  set!: 'shift' | 'off' | 'usual';

  @ValidateIf((o) => o.set === 'shift') @IsInt()
  shift_id?: number;
}

export class DayBreakDto {
  @Matches(TIME, timeMsg) start!: string;
  @Matches(TIME, timeMsg) end!: string;
  @IsOptional() @IsString() @MaxLength(50) type?: string | null;
}

export class EditDayDto {
  @ApiPropertyOptional({ example: '09:30', description: 'Left out or null: the person was not at work and the day is cleared' })
  @IsOptional() @Matches(TIME, timeMsg)
  check_in?: string | null;

  @IsOptional() @Matches(TIME, timeMsg)
  check_out?: string | null;

  @IsOptional() @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => DayBreakDto)
  breaks?: DayBreakDto[];

  @IsOptional() @IsIn(['Web', 'Work From Home', 'Remote', 'On Duty'])
  mode?: string;

  @IsString() @IsNotEmpty({ message: 'Say why the day is changed.' }) @MaxLength(300)
  reason!: string;
}

export class RulesDto {
  @IsObject() rules!: Record<string, unknown>;
}

export class WaivePenaltyDto {
  @IsString() @IsNotEmpty({ message: 'Say why the penalty is waived.' }) @MaxLength(300)
  reason!: string;
}

export class OfficeDto {
  @IsString() @IsNotEmpty() @MaxLength(100) name!: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string | null;
  @IsNumber() @Min(-90) @Max(90) latitude!: number;
  @IsNumber() @Min(-180) @Max(180) longitude!: number;
  @IsInt() @Min(50) @Max(5000) radius_m!: number;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class NewDeviceDto {
  @IsString() @IsNotEmpty() @MaxLength(100) name!: string;
  @IsOptional() @IsInt() location_id?: number | null;
}

export class UpdateDeviceDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(100) name?: string;
  @IsOptional() @IsInt() location_id?: number | null;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class DeviceCodeDto {
  @IsOptional() @IsString() @MaxLength(50) code?: string | null;
}

export class DevicePunchDto {
  @ApiProperty({ example: '1042', description: 'The number of the person on the device' })
  @IsString() @IsNotEmpty() @MaxLength(50)
  code!: string;

  @ApiProperty({ example: '2026-11-14 09:31:05', description: 'Indian time, or a full ISO time with its zone' })
  @IsString() @MaxLength(40)
  time!: string;
}

export class DevicePunchesDto {
  @ApiProperty({ type: [DevicePunchDto] })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(2000) @ValidateNested({ each: true }) @Type(() => DevicePunchDto)
  punches!: DevicePunchDto[];
}
