import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsDateString, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class BugTimerDto {
  @ApiProperty({ enum: ['pause', 'resume'] })
  @IsIn(['pause', 'resume'])
  action!: 'pause' | 'resume';
}

export class BugHoldDto {
  @ApiProperty({ example: 'Waiting for the client to share the login' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Please enter why this bug is on hold.' })
  @MaxLength(500)
  reason!: string;
}

export class BugWorkLogDto {
  @ApiProperty({ example: '1h 30m' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the time spent, e.g. 1h 30m.' })
  @MaxLength(50)
  time_spent!: string;

  @ApiPropertyOptional({ description: 'When the work started; now minus the time spent when left out' })
  @IsOptional()
  @IsDateString({}, { message: 'Date started is not a valid date and time.' })
  started_at?: string;

  @ApiPropertyOptional({ enum: ['development', 'qa'] })
  @IsOptional()
  @IsIn(['development', 'qa'], { message: 'Work type must be Development or QA.' })
  category?: 'development' | 'qa';

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  description?: string;
}
