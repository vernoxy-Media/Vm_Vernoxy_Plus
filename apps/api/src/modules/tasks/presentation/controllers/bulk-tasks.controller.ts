import { Body, Controller, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../../auth/public-api';
import { EventsService } from '../../../websockets/public-api';
import { BulkTasksUseCase } from '../../application/use-cases/bulk-tasks.use-case';
import { BulkTasksRequestDto, BulkTasksResponseDto } from '../dto/bulk-tasks.dto';
import { mapTaskErrorToHttp } from '../tasks-error.mapper';

@ApiTags('Tasks')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('tasks/bulk')
export class BulkTasksController {
  constructor(
    private readonly bulkTasksUseCase: BulkTasksUseCase,
    private readonly eventsService: EventsService,
  ) {}

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Preview per-item eligibility for a bulk task update or delete (max 200)' })
  @ApiResponse({ status: 200, type: BulkTasksResponseDto })
  async preview(@Req() req: Request, @Body() dto: BulkTasksRequestDto): Promise<BulkTasksResponseDto> {
    try {
      const res = await this.bulkTasksUseCase.execute(
        {
          task_ids: dto.task_ids,
          action: dto.action,
          updates: dto.updates,
          actorEmpId: req.user!.emp_id,
          actorName: req.user!.name || 'Employee',
        },
        'preview',
      );
      return {
        total: res.total,
        updated_count: res.updated_count,
        skipped_count: res.skipped_count,
        results: res.results,
      };
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Apply bulk updates or soft-delete across up to 200 tasks with per-item permissions' })
  @ApiResponse({ status: 200, type: BulkTasksResponseDto })
  async apply(@Req() req: Request, @Body() dto: BulkTasksRequestDto): Promise<BulkTasksResponseDto> {
    try {
      const res = await this.bulkTasksUseCase.execute(
        {
          task_ids: dto.task_ids,
          action: dto.action,
          updates: dto.updates,
          actorEmpId: req.user!.emp_id,
          actorName: req.user!.name || 'Employee',
        },
        'apply',
      );

      const notifiedProjects = new Set<number>();
      for (const item of res.affected) {
        if (item.project_id && !notifiedProjects.has(item.project_id)) {
          notifiedProjects.add(item.project_id);
          this.eventsService.emitToProject(item.project_id, 'task:updated', {
            project_id: item.project_id,
            task_id: item.task_id,
          });
        }
        for (const empId of item.viewer_emp_ids) {
          this.eventsService.emitToUser(empId, 'task:updated', {
            task_id: item.task_id,
            project_id: item.project_id,
          });
        }
      }

      return {
        total: res.total,
        updated_count: res.updated_count,
        skipped_count: res.skipped_count,
        results: res.results,
      };
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }
}
