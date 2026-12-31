import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class AllowedNetworkDto {
  @ApiProperty({ type: String, example: '203.0.113.7', description: 'A public IP address, or a range such as 203.0.113.0/28' })
  @IsString()
  @MaxLength(50)
  network!: string;

  @ApiProperty({ type: String, example: 'Main office' })
  @IsString()
  @MaxLength(60, { message: 'The name can have 60 characters at most' })
  label!: string;
}

export class UpdateNetworkAccessDto {
  @ApiProperty({ enum: ['off', 'monitor', 'enforce'] })
  @IsIn(['off', 'monitor', 'enforce'])
  mode!: 'off' | 'monitor' | 'enforce';

  @ApiProperty({ type: [AllowedNetworkDto] })
  @IsArray()
  @ArrayMaxSize(50, { message: 'You can add 50 networks at most' })
  @ValidateNested({ each: true })
  @Type(() => AllowedNetworkDto)
  allowed_networks!: AllowedNetworkDto[];

  @ApiProperty({ type: Boolean, description: 'Admins outside the office also need a code from their email to sign in' })
  @IsBoolean()
  admin_otp_outside!: boolean;
}

export class GrantRemoteAccessDto {
  @ApiProperty({ type: String, example: '2027-01-05T18:29:00.000Z' })
  @IsISO8601({ strict: true }, { message: 'Choose a valid end date and time' })
  until!: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'The reason can have 200 characters at most' })
  reason?: string;
}

export class NetworkAccessEventsQueryDto {
  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  emp_id?: number;

  @ApiPropertyOptional({ type: Number, description: 'Events older than this event_id' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  before?: number;

  @ApiPropertyOptional({ type: Number, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
