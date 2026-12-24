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
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../../auth/public-api';
import { EventsService } from '../../../websockets/public-api';
import {
  CreateProjectCustomFieldUseCase,
  DeleteProjectCustomFieldUseCase,
  GetTaskCustomFieldsUseCase,
  ListProjectCustomFieldsUseCase,
  ReorderProjectCustomFieldsUseCase,
  SetTaskCustomFieldsUseCase,
  UpdateProjectCustomFieldUseCase,
} from '../../application/use-cases/custom-fields.use-cases';
import {
  CreateCustomFieldDto,
  ReorderCustomFieldsDto,
  SetTaskCustomFieldsDto,
  UpdateCustomFieldDto,
} from '../dto/custom-field.dto';
import { mapTaskErrorToHttp } from '../tasks-error.mapper';

type AuthReq = Request & { user?: { emp_id: number; name?: string } };

@ApiTags('Custom Fields')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class CustomFieldsController {
  constructor(
    private readonly listFieldsUseCase: ListProjectCustomFieldsUseCase,
    private readonly createFieldUseCase: CreateProjectCustomFieldUseCase,
    private readonly updateFieldUseCase: UpdateProjectCustomFieldUseCase,
    private readonly reorderFieldsUseCase: ReorderProjectCustomFieldsUseCase,
    private readonly deleteFieldUseCase: DeleteProjectCustomFieldUseCase,
    private readonly getTaskFieldsUseCase: GetTaskCustomFieldsUseCase,
    private readonly setTaskFieldsUseCase: SetTaskCustomFieldsUseCase,
    private readonly eventsService: EventsService,
  ) {}

  @Get('projects/:projectId/custom-fields')
  async listByProject(
    @Req() req: AuthReq,
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query('includeArchived') includeArchived?: string,
  ) {
    try {
      return await this.listFieldsUseCase.execute({
        projectId,
        actorEmpId: req.user!.emp_id,
        includeArchived: includeArchived === 'true',
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post('projects/:projectId/custom-fields')
  async create(
    @Req() req: AuthReq,
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateCustomFieldDto,
  ) {
    try {
      const created = await this.createFieldUseCase.execute({
        projectId,
        name: dto.name,
        field_type: dto.field_type,
        description: dto.description,
        is_required: dto.is_required,
        options: dto.options,
        actorEmpId: req.user!.emp_id,
      });
      this.eventsService.emitToProject(projectId, 'project:custom_fields_updated', {
        project_id: projectId,
        field_id: created.field_id,
      });
      return created;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Patch('projects/:projectId/custom-fields/reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  async reorder(
    @Req() req: AuthReq,
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: ReorderCustomFieldsDto,
  ) {
    try {
      await this.reorderFieldsUseCase.execute({
        projectId,
        fieldIds: dto.field_ids,
        actorEmpId: req.user!.emp_id,
      });
      this.eventsService.emitToProject(projectId, 'project:custom_fields_updated', {
        project_id: projectId,
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Patch('projects/:projectId/custom-fields/:fieldId')
  async update(
    @Req() req: AuthReq,
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('fieldId', ParseIntPipe) fieldId: number,
    @Body() dto: UpdateCustomFieldDto,
  ) {
    try {
      const updated = await this.updateFieldUseCase.execute({
        projectId,
        fieldId,
        name: dto.name,
        description: dto.description,
        is_required: dto.is_required,
        is_archived: dto.is_archived,
        options: dto.options,
        actorEmpId: req.user!.emp_id,
      });
      this.eventsService.emitToProject(projectId, 'project:custom_fields_updated', {
        project_id: projectId,
        field_id: updated.field_id,
      });
      return updated;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Delete('projects/:projectId/custom-fields/:fieldId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Req() req: AuthReq,
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('fieldId', ParseIntPipe) fieldId: number,
  ) {
    try {
      await this.deleteFieldUseCase.execute({
        projectId,
        fieldId,
        actorEmpId: req.user!.emp_id,
      });
      this.eventsService.emitToProject(projectId, 'project:custom_fields_updated', {
        project_id: projectId,
        field_id: fieldId,
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get('tasks/:id/custom-fields')
  async getTaskValues(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) taskId: number,
  ) {
    try {
      return await this.getTaskFieldsUseCase.execute({
        taskId,
        actorEmpId: req.user!.emp_id,
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Put('tasks/:id/custom-fields')
  async setTaskValues(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) taskId: number,
    @Body() dto: SetTaskCustomFieldsDto,
  ) {
    try {
      const updated = await this.setTaskFieldsUseCase.execute({
        taskId,
        values: dto.values,
        actorEmpId: req.user!.emp_id,
      });
      this.eventsService.emitToBoard('task:updated', { task_id: taskId });
      return updated;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }
}
