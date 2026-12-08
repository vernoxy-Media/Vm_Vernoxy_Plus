import { ApiProperty } from '@nestjs/swagger';
import { IsNumber, Max, Min, ValidateIf } from 'class-validator';

export class UpdateTaskStoryPointsDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    example: 5,
    description: 'Story point estimate, 0 to 999.9 (one decimal). Send null to clear it.',
  })
  @ValidateIf((o: UpdateTaskStoryPointsDto) => o.story_points !== null)
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 1 })
  @Min(0)
  @Max(999.9)
  story_points!: number | null;
}
