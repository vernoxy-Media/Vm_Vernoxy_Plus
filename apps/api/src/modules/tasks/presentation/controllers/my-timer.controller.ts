import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../../auth/public-api';
import { TaskTimerUseCase } from '../../application/use-cases/task-timer.use-case';
import { mapTaskErrorToHttp } from '../tasks-error.mapper';

class DismissResumeDto {
  @ApiProperty({ type: Number, example: 42 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  task_id!: number;
}

@ApiTags('Time Tracking')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('my-timer')
export class MyTimerController {
  constructor(private readonly timers: TaskTimerUseCase) {}

  @Get()
  @ApiOperation({ summary: 'My running task timer, and a timer I can resume after a break' })
  async get(@Req() req: Request) {
    try {
      return await this.timers.getMine(req.user!.emp_id);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post('dismiss-resume')
  @HttpCode(204)
  @ApiOperation({ summary: 'Do not offer this task again after the break' })
  async dismissResume(@Req() req: Request, @Body() dto: DismissResumeDto): Promise<void> {
    try {
      await this.timers.dismissResume(req.user!.emp_id, dto.task_id);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }
}
