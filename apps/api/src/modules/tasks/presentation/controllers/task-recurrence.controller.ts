import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../../auth/public-api';
import {
  DeleteTaskRecurrenceUseCase,
  GetTaskRecurrenceUseCase,
  ListProjectRecurrencesUseCase,
  UpdateTaskRecurrenceStatusUseCase,
  UpsertTaskRecurrenceUseCase,
} from '../../application/use-cases/task-recurrence.use-cases';
import {
  UpdateTaskRecurrenceStatusDto,
  UpsertTaskRecurrenceDto,
} from '../dto/task-recurrence.dto';
import { mapTaskErrorToHttp } from '../tasks-error.mapper';

type AuthReq = Request & { user?: { emp_id: number } };

@ApiTags('Recurring Tasks')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class TaskRecurrenceController {
  constructor(
    private readonly listByProjectUseCase: ListProjectRecurrencesUseCase,
    private readonly getByTaskUseCase: GetTaskRecurrenceUseCase,
    private readonly upsertUseCase: UpsertTaskRecurrenceUseCase,
    private readonly updateStatusUseCase: UpdateTaskRecurrenceStatusUseCase,
    private readonly deleteUseCase: DeleteTaskRecurrenceUseCase,
  ) {}

  @Get('projects/:projectId/recurrences')
  async listByProject(
    @Req() req: AuthReq,
    @Param('projectId', ParseIntPipe) projectId: number,
  ) {
    try {
      return await this.listByProjectUseCase.execute({
        projectId,
        actorEmpId: req.user!.emp_id,
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get('tasks/:id/recurrence')
  async getForTask(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) taskId: number,
  ) {
    try {
      return await this.getByTaskUseCase.execute({
        taskId,
        actorEmpId: req.user!.emp_id,
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post('tasks/:id/recurrence')
  async upsertForTask(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) taskId: number,
    @Body() dto: UpsertTaskRecurrenceDto,
  ) {
    try {
      return await this.upsertUseCase.execute({
        taskId,
        frequency: dto.frequency,
        interval_count: dto.interval_count,
        days_of_week: dto.days_of_week,
        day_of_month: dto.day_of_month,
        is_last_day_of_month: dto.is_last_day_of_month,
        start_date: dto.start_date,
        end_type: dto.end_type,
        end_date: dto.end_date,
        max_occurrences: dto.max_occurrences,
        due_offset_days: dto.due_offset_days,
        actorEmpId: req.user!.emp_id,
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Patch('tasks/:id/recurrence')
  async updateStatus(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) taskId: number,
    @Body() dto: UpdateTaskRecurrenceStatusDto,
  ) {
    try {
      return await this.updateStatusUseCase.execute({
        taskId,
        status: dto.status,
        pause_reason: dto.pause_reason,
        actorEmpId: req.user!.emp_id,
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Delete('tasks/:id/recurrence')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) taskId: number,
  ) {
    try {
      await this.deleteUseCase.execute({
        taskId,
        actorEmpId: req.user!.emp_id,
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }
}
