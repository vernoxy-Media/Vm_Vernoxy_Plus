import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { DOCUMENT_CHANNELS, DOCUMENT_FILE_TYPES, DocumentFileType, SendChannel } from '../../domain/services/document-file.service';

const bool = ({ value }: { value: unknown }) => (value === undefined || value === '' ? undefined : value === true || value === 'true');

export class ListDocumentsQueryDto {
  @ApiPropertyOptional({ description: 'Name, description or category' }) @IsOptional() @IsString() @MaxLength(150) q?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() category_id?: number;
  @ApiPropertyOptional({ enum: DOCUMENT_FILE_TYPES }) @IsOptional() @IsIn([...DOCUMENT_FILE_TYPES]) file_type?: DocumentFileType;
  @ApiPropertyOptional({ enum: ['Email', 'WhatsApp'], description: 'Documents offered for this channel' }) @IsOptional() @IsIn(['Email', 'WhatsApp']) channel?: SendChannel;
  @ApiPropertyOptional({ description: 'Managers only; everybody else gets the active ones' }) @IsOptional() @Transform(bool) @IsBoolean() is_active?: boolean;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional({ default: 20, maximum: 100 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

/** Sent as form data with the file, or as JSON when only the details change. The rules live in the use case. */
export class DocumentBodyDto {
  @ApiPropertyOptional() @IsOptional() @IsString() name?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() category_id?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string | null;
  @ApiPropertyOptional({ enum: DOCUMENT_CHANNELS }) @IsOptional() @IsString() available_for?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(bool) @IsBoolean() is_active?: boolean;
}

export class DocumentVersionBodyDto {
  @ApiPropertyOptional({ description: 'What changed in this file' }) @IsOptional() @IsString() note?: string;
}

export class DocumentFileQueryDto {
  @ApiPropertyOptional({ description: 'An older version (managers only)' }) @IsOptional() @Type(() => Number) @IsInt() version_id?: number;
}
