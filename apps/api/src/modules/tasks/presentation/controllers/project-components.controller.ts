import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../../auth/public-api';
import { EventsService } from '../../../websockets/public-api';
import {
  CreateProjectComponentUseCase,
  DeleteProjectComponentUseCase,
  ListProjectComponentsUseCase,
  SetTaskComponentsUseCase,
  UpdateProjectComponentUseCase,
} from '../../application/use-cases/project-components.use-cases';
import {
  CreateProjectComponentDto,
  SetTaskComponentsDto,
  UpdateProjectComponentDto,
} from '../dto/project-component.dto';
import { mapTaskErrorToHttp } from '../tasks-error.mapper';

type AuthReq = Request & { user?: { emp_id: number; name?: string } };

@ApiTags('Project Components')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class ProjectComponentsController {
  constructor(
    private readonly listComponentsUseCase: ListProjectComponentsUseCase,
    private readonly createComponentUseCase: CreateProjectComponentUseCase,
    private readonly updateComponentUseCase: UpdateProjectComponentUseCase,
    private readonly deleteComponentUseCase: DeleteProjectComponentUseCase,
    private readonly setTaskComponentsUseCase: SetTaskComponentsUseCase,
    private readonly eventsService: EventsService,
  ) {}

  @Get('projects/:projectId/components')
  async listByProject(
    @Req() req: AuthReq,
    @Param('projectId', ParseIntPipe) projectId: number,
  ) {
    try {
      return await this.listComponentsUseCase.execute({
        projectId,
        actorEmpId: req.user!.emp_id,
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post('projects/:projectId/components')
  async create(
    @Req() req: AuthReq,
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateProjectComponentDto,
  ) {
    try {
      const created = await this.createComponentUseCase.execute({
        projectId,
        name: dto.name,
        description: dto.description,
        lead_emp_id: dto.lead_emp_id,
        default_assignee: dto.default_assignee,
        actorEmpId: req.user!.emp_id,
      });
      this.eventsService.emitToProject(projectId, 'project:components_updated', {
        project_id: projectId,
        component_id: created.component_id,
      });
      return created;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Patch('projects/:projectId/components/:componentId')
  async update(
    @Req() req: AuthReq,
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('componentId', ParseIntPipe) componentId: number,
    @Body() dto: UpdateProjectComponentDto,
  ) {
    try {
      const updated = await this.updateComponentUseCase.execute({
        projectId,
        componentId,
        name: dto.name,
        description: dto.description,
        lead_emp_id: dto.lead_emp_id,
        default_assignee: dto.default_assignee,
        actorEmpId: req.user!.emp_id,
      });
      this.eventsService.emitToProject(projectId, 'project:components_updated', {
        project_id: projectId,
        component_id: updated.component_id,
      });
      return updated;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Delete('projects/:projectId/components/:componentId')
  async remove(
    @Req() req: AuthReq,
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('componentId', ParseIntPipe) componentId: number,
  ) {
    try {
      const res = await this.deleteComponentUseCase.execute({
        projectId,
        componentId,
        actorEmpId: req.user!.emp_id,
      });
      this.eventsService.emitToProject(projectId, 'project:components_updated', {
        project_id: projectId,
        component_id: componentId,
      });
      return res;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Put('tasks/:id/components')
  async setTaskComponents(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetTaskComponentsDto,
  ) {
    try {
      const res = await this.setTaskComponentsUseCase.execute({
        taskId: id,
        componentIds: dto.component_ids,
        actorEmpId: req.user!.emp_id,
      });
      if (res.project_id) {
        this.eventsService.emitToProject(res.project_id, 'task:updated', {
          task_id: id,
          components: res.next_components,
        });
      }
      this.eventsService.emitToBoard('task:updated', {
        task_id: id,
        components: res.next_components,
      });
      return res;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }
}
