import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Min, ValidateIf } from 'class-validator';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../../auth/public-api';
import { TaskTimerUseCase } from '../../application/use-cases/task-timer.use-case';
import { mapTaskErrorToHttp } from '../tasks-error.mapper';

class DismissResumeDto {
  @ApiPropertyOptional({ type: Number, example: 42 })
  @ValidateIf((o: DismissResumeDto) => o.bug_id === undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  task_id?: number;

  @ApiPropertyOptional({ type: Number, example: 7 })
  @ValidateIf((o: DismissResumeDto) => o.task_id === undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  bug_id?: number;
}

@ApiTags('Time Tracking')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('my-timer')
export class MyTimerController {
  constructor(private readonly timers: TaskTimerUseCase) {}

  @Get()
  @ApiOperation({ summary: 'My running timer (task or bug), and one I can resume after a break' })
  async get(@Req() req: Request) {
    try {
      return await this.timers.getMine(req.user!.emp_id);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post('dismiss-resume')
  @HttpCode(204)
  @ApiOperation({ summary: 'Do not offer this task or bug again after the break' })
  async dismissResume(@Req() req: Request, @Body() dto: DismissResumeDto): Promise<void> {
    try {
      await this.timers.dismissResume(req.user!.emp_id, dto);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }
}
