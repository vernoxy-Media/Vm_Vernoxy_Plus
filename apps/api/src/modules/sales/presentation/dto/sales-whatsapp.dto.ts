import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';

export class ConnectWhatsAppBodyDto {
  @ApiProperty() @IsOptional() @IsString() @MaxLength(40) phone_number_id?: string;
  @ApiProperty({ description: 'WhatsApp Business account ID' }) @IsOptional() @IsString() @MaxLength(40) waba_id?: string;
  @ApiProperty() @IsOptional() @IsString() @MaxLength(40) app_id?: string;
  @ApiProperty({ description: 'Stored encrypted and never sent back' }) @IsOptional() @IsString() @MaxLength(200) app_secret?: string;
  @ApiProperty({ description: 'Stored encrypted and never sent back' }) @IsOptional() @IsString() @MaxLength(2000) access_token?: string;
}

/** The rules live in the use case. */
export class WhatsAppTemplateBodyDto {
  @ApiPropertyOptional() @IsOptional() @IsString() name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() category?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() language?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() body?: string;
  @ApiPropertyOptional({ nullable: true, description: 'An image, video or PDF of the catalogue on top of the message' }) @IsOptional() @IsInt() document_id?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() is_active?: boolean;
}

export class ComposeWhatsAppQueryDto {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() template_id?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() contact_id?: number;
  @ApiPropertyOptional({ description: 'Another number than the one of the contact' }) @IsOptional() @IsString() @MaxLength(40) to?: string;
}

export class SendWhatsAppBodyDto {
  @ApiProperty({ description: 'New for every message. Sending the same key again never sends twice.' }) @IsUUID() request_key!: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() contact_id?: number;
  @ApiProperty() @IsString() @MaxLength(40) to!: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() template_id?: number;
  @ApiPropertyOptional({ description: 'The value of every field of the template' }) @IsOptional() @IsObject() values?: Record<string, unknown>;
  @ApiPropertyOptional({ description: 'Only without a template, within 24 hours after the customer wrote' }) @IsOptional() @IsString() text?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() document_id?: number;
}
