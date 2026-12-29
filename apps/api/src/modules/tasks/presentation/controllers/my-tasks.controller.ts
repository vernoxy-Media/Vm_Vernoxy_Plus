import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  Req,
  UseGuards,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  Inject,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import { ACCESS_POLICY_TOKEN, AccessPolicy, JwtAuthGuard } from '../../../auth/public-api';
import { CreateTaskUseCase } from '../../application/use-cases/create-task.use-case';
import { GetMyBoardUseCase } from '../../application/use-cases/get-my-board.use-case';
import { GetMySummaryUseCase } from '../../application/use-cases/get-my-summary.use-case';
import { GetTaskDetailUseCase } from '../../application/use-cases/get-task-detail.use-case';
import { GetSubTasksUseCase } from '../../application/use-cases/get-sub-tasks.use-case';
import { MoveTaskStageUseCase } from '../../application/use-cases/move-task-stage.use-case';
import { ConvertQuickTaskUseCase } from '../../application/use-cases/convert-quick-task.use-case';
import { TrackWorkSessionUseCase } from '../../application/use-cases/track-work-session.use-case';
import {
  AccessibleProjectDto,
  ConvertQuickTaskDto,
  CreateQuickTaskDto,
  ManagedProjectDto,
  MoveTaskStageDto,
  TaskBoardQueryDto,
  TaskBoardResultDto,
  TaskDetailDto,
  TaskSummaryDto,
  TrackWorkSessionDto,
} from '../dto/task.dto';
import { ManagerScopeService } from '../../application/services/manager-scope.service';
import { mapTaskErrorToHttp } from '../tasks-error.mapper';
import { EventsService } from '../../../websockets/public-api';

@ApiTags('My Tasks')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('my-tasks')
export class MyTasksController {
  constructor(
    @Inject(ACCESS_POLICY_TOKEN)
    private readonly accessPolicy: AccessPolicy,
    private readonly eventsService: EventsService,
    private readonly getMyBoardUseCase: GetMyBoardUseCase,
    private readonly getMySummaryUseCase: GetMySummaryUseCase,
    private readonly getTaskDetailUseCase: GetTaskDetailUseCase,
    private readonly getSubTasksUseCase: GetSubTasksUseCase,
    private readonly moveTaskStageUseCase: MoveTaskStageUseCase,
    private readonly createTaskUseCase: CreateTaskUseCase,
    private readonly trackWorkSessionUseCase: TrackWorkSessionUseCase,
    private readonly managerScope: ManagerScopeService,
    private readonly convertQuickTaskUseCase?: ConvertQuickTaskUseCase,
  ) {}

  @Get('board')
  @ApiOperation({ summary: 'Get employee personal task kanban board' })
  @ApiResponse({ status: 200, type: TaskBoardResultDto })
  async getBoard(
    @Req() req: Request,
    @Query() query: TaskBoardQueryDto,
  ): Promise<TaskBoardResultDto> {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = query.watching ? await this.accessPolicy.canManageTasks(empId) : false;
      return await this.getMyBoardUseCase.execute(empId, { ...query, is_admin: isAdmin });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get('summary')
  @ApiOperation({ summary: 'Get employee personal task summary metrics' })
  @ApiResponse({ status: 200, type: TaskSummaryDto })
  async getSummary(@Req() req: Request): Promise<TaskSummaryDto> {
    try {
      const empId = req.user!.emp_id;
      return await this.getMySummaryUseCase.execute(empId);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get('managed-projects')
  @ApiOperation({ summary: 'Projects the current employee manages (empty if they are not a Project Manager)' })
  @ApiResponse({ status: 200, type: [ManagedProjectDto] })
  async getManagedProjects(@Req() req: Request): Promise<ManagedProjectDto[]> {
    return this.managerScope.listManagedProjects(req.user!.emp_id);
  }

  @Get('projects')
  @ApiOperation({ summary: 'Active projects accessible to the signed-in employee for quick create' })
  @ApiResponse({ status: 200, type: [AccessibleProjectDto] })
  async getAccessibleProjects(@Req() req: Request): Promise<AccessibleProjectDto[]> {
    const empId = req.user!.emp_id;
    const isAdmin = await this.accessPolicy.canManageTasks(empId);
    return this.managerScope.listAccessibleProjects(empId, isAdmin);
  }

  @Post('quick-task')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a quick task (personal or scoped to an accessible project)' })
  @ApiResponse({ status: 201, type: TaskDetailDto })
  async createQuickTask(
    @Req() req: Request,
    @Body() dto: CreateQuickTaskDto,
  ): Promise<any> {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const projectId = dto.project_id ?? null;

      let assigneeIds = [empId];
      if (projectId !== null) {
        const proj = await this.managerScope.getAccessibleProject(projectId, empId, isAdmin);
        if (!proj) {
          throw new ForbiddenException('You do not have access to this project.');
        }
        const requested = dto.assignee_ids?.length
          ? Array.from(new Set(dto.assignee_ids.map(Number)))
          : [empId];
        if (requested.some((id) => !proj.member_ids.includes(id))) {
          throw new BadRequestException(
            'Quick tasks inside a project can only be assigned to active members of that project.',
          );
        }
        assigneeIds = requested;
      }

      const res = await this.createTaskUseCase.execute({
        ...dto,
        creator_emp_id: empId,
        source: 'quick',
        project_id: projectId,
        sprint_id: dto.sprint_id ?? null,
        assignee_ids: assigneeIds,
        allow_optional_estimate: true,
      });
      this.eventsService.emitToBoard('task:created', res);
      for (const aId of assigneeIds) {
        this.eventsService.emitToUser(aId, 'task:assigned', res);
      }
      if ((res as any)?.project_id) {
        this.eventsService.emitToProject((res as any).project_id, 'task:created', res);
      }
      return res;
    } catch (err) {
      if (err instanceof ForbiddenException || err instanceof BadRequestException) throw err;
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post(':id/convert')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Convert a personal quick task into a project task' })
  @ApiResponse({ status: 200, type: TaskDetailDto })
  async convertQuickTask(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ConvertQuickTaskDto,
  ): Promise<any> {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const task = await this.convertQuickTaskUseCase!.execute({
        taskId: id,
        project_id: dto.project_id,
        issue_type_id: dto.issue_type_id,
        epic_id: dto.epic_id,
        sprint_id: dto.sprint_id,
        actorEmpId: empId,
        actorName: (req.user as any).name || undefined,
        isAdmin,
      });
      this.eventsService.emitToBoard('task:updated', task);
      if (task.project_id) {
        this.eventsService.emitToProject(task.project_id, 'task:created', task);
        this.eventsService.emitToProject(task.project_id, 'task:updated', task);
      }
      return task;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get details of a task assigned to current employee' })
  @ApiResponse({ status: 200, type: TaskDetailDto })
  async getTaskDetail(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<TaskDetailDto> {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const res = await this.getTaskDetailUseCase.execute(id, empId, isAdmin);
      return { ...res.task, history: res.history } as any;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get(':id/subtasks')
  @ApiOperation({ summary: 'Get sub tasks for a parent task' })
  @ApiResponse({ status: 200, type: [TaskDetailDto] })
  async getSubTasks(@Req() req: Request, @Param('id', ParseIntPipe) id: number): Promise<any> {
    try {
      // Only someone who may open the parent task sees its sub-tasks, and an employee sees just their own.
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const res = await this.getTaskDetailUseCase.execute(id, empId, isAdmin);
      return res.task.sub_tasks ?? [];
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post(':id/move')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Move assigned task stage (e.g. to in_progress, hold, or requested)' })
  @ApiResponse({ status: 200, type: TaskDetailDto })
  async moveStage(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: MoveTaskStageDto,
  ): Promise<any> {
    try {
      const user = req.user!;
      const res = await this.moveTaskStageUseCase.execute({
        taskId: id,
        targetStage: dto.target_stage,
        actorEmpId: user.emp_id,
        actorName: (user as any).name || 'Employee',
        isAdmin: false,
        note: dto.note,
        hold_reason: dto.hold_reason,
      });
      this.eventsService.emitToBoard('task:stage_changed', res);
      if ((res as any)?.project_id) {
        this.eventsService.emitToProject((res as any).project_id, 'task:stage_changed', res);
      }
      return res;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post(':id/work-session')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Track work session (start, pause, finish)' })
  @ApiResponse({ status: 200, type: TaskDetailDto })
  async trackWorkSession(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: TrackWorkSessionDto,
  ): Promise<any> {
    try {
      const user = req.user!;
      const res = await this.trackWorkSessionUseCase.execute({
        taskId: id,
        action: dto.action,
        actorEmpId: user.emp_id,
        actorName: (user as any).name || 'Employee',
        isAdmin: false,
        note: dto.note,
      });
      this.eventsService.emitToBoard('task:stage_changed', res);
      if ((res as any)?.project_id) {
        this.eventsService.emitToProject((res as any).project_id, 'task:stage_changed', res);
      }
      return res;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }
}
