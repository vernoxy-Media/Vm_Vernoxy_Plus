import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import type { Lang } from '../domain/help-topic';

export const LANGS = ['en', 'hi', 'gu'] as const;

export class AskAssistantDto {
  @ApiProperty({ maxLength: 500 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Type a question first.' })
  @MaxLength(500, { message: 'Keep the question under 500 characters.' })
  question!: string;

  @ApiPropertyOptional({ enum: LANGS, description: 'Left out: the language of the question' })
  @IsOptional()
  @IsIn(LANGS)
  lang?: Lang;

  @ApiPropertyOptional({ type: [String], description: "The person's own last questions, never the answers" })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  previous?: string[];
}

export class AssistantTopicsQueryDto {
  @ApiPropertyOptional({ enum: LANGS })
  @IsOptional()
  @IsIn(LANGS)
  lang?: Lang;
}
