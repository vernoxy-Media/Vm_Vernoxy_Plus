import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';

export class TaskWatcherDto {
  @ApiProperty({ type: Number })
  task_watcher_id!: number;

  @ApiProperty({ type: Number })
  task_id!: number;

  @ApiProperty({ type: Number })
  employee_id!: number;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: String })
  email!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  avatar_url!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  role_name!: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  added_by!: number | null;

  @ApiProperty({ type: Date })
  created_at!: Date;
}

export class TaskWatcherListResponseDto {
  @ApiProperty({ type: [TaskWatcherDto] })
  watchers!: TaskWatcherDto[];

  @ApiProperty({ type: Boolean })
  is_watching!: boolean;

  @ApiProperty({ type: Boolean })
  can_manage!: boolean;
}

export class AddTaskWatcherDto {
  @ApiProperty({ type: Number, example: 5 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  employee_id!: number;
}
