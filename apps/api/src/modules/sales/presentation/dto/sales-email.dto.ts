import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { Transform, Type } from 'class-transformer';

const bool = ({ value }: { value: unknown }) => (value === undefined || value === '' ? undefined : value === true || value === 'true');

export class ConnectMailboxBodyDto {
  @ApiProperty() @IsOptional() @IsString() @MaxLength(254) email?: string;
  @ApiProperty({ description: 'The password of the mailbox. It is checked, stored encrypted, and never sent back.' }) @IsOptional() @IsString() @MaxLength(500) password?: string;
}

export class ListEmailTemplatesQueryDto {
  @ApiPropertyOptional({ description: 'Name or subject' }) @IsOptional() @IsString() @MaxLength(150) q?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) category?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(bool) @IsBoolean() is_active?: boolean;
}

/** The rules live in the use case. */
export class EmailTemplateBodyDto {
  @ApiPropertyOptional() @IsOptional() @IsString() name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() category?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() subject?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() body_html?: string;
  @ApiPropertyOptional({ type: [Number] }) @IsOptional() @IsArray() @ArrayMaxSize(50) @IsInt({ each: true }) document_ids?: number[];
  @ApiPropertyOptional() @IsOptional() @IsBoolean() is_active?: boolean;
}

export class ComposeEmailQueryDto {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() template_id?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() contact_id?: number;
}

export class SendEmailBodyDto {
  @ApiProperty({ description: 'New for every email. Sending the same key again never sends twice.' }) @IsUUID() request_key!: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() contact_id?: number;
  @ApiProperty() @IsString() to!: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) cc?: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) bcc?: string[];
  @ApiPropertyOptional() @IsOptional() @IsInt() template_id?: number;
  @ApiProperty() @IsString() subject!: string;
  @ApiProperty() @IsString() body_html!: string;
  @ApiPropertyOptional({ type: [Number] }) @IsOptional() @IsArray() @ArrayMaxSize(50) @IsInt({ each: true }) document_ids?: number[];
}
