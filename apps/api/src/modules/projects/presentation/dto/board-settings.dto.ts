import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsIn, IsObject, IsOptional } from 'class-validator';
import { ALLOWED_SWIMLANES, type BoardSwimlane } from '../../domain/entities/board-settings.entity';

export class UpdateBoardSettingsDto {
  @ApiPropertyOptional({ enum: ALLOWED_SWIMLANES })
  @IsOptional()
  @IsIn(ALLOWED_SWIMLANES)
  swimlane?: BoardSwimlane;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  wip_limits?: Record<string, number | null>;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  card_fields?: string[];

  @ApiPropertyOptional({ type: [Object] })
  @IsOptional()
  @IsArray()
  quick_filters?: Array<{
    id?: string;
    name: string;
    criteria?: Record<string, unknown>;
  }>;
}
