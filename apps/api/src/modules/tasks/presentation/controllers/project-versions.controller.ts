import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../../../auth/public-api';
import { EventsService } from '../../../websockets/public-api';
import {
  CreateProjectVersionUseCase,
  DeleteProjectVersionUseCase,
  GetVersionReleaseNotesUseCase,
  ListProjectVersionsUseCase,
  ReleaseProjectVersionUseCase,
  SetTaskFixVersionUseCase,
  UpdateProjectVersionUseCase,
} from '../../application/use-cases/project-versions.use-cases';
import {
  CreateProjectVersionDto,
  ReleaseNotesQueryDto,
  ReleaseProjectVersionDto,
  SetTaskFixVersionDto,
  UpdateProjectVersionDto,
} from '../dto/project-version.dto';
import { releaseNotesXlsx } from '../project-versions-export';
import { mapTaskErrorToHttp } from '../tasks-error.mapper';

type AuthReq = Request & { user?: { emp_id: number; name?: string } };

@ApiTags('Project Versions / Releases')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class ProjectVersionsController {
  constructor(
    private readonly listVersionsUseCase: ListProjectVersionsUseCase,
    private readonly createVersionUseCase: CreateProjectVersionUseCase,
    private readonly updateVersionUseCase: UpdateProjectVersionUseCase,
    private readonly releaseVersionUseCase: ReleaseProjectVersionUseCase,
    private readonly deleteVersionUseCase: DeleteProjectVersionUseCase,
    private readonly getReleaseNotesUseCase: GetVersionReleaseNotesUseCase,
    private readonly setTaskFixVersionUseCase: SetTaskFixVersionUseCase,
    private readonly eventsService: EventsService,
  ) {}

  @Get('projects/:projectId/versions')
  async listByProject(
    @Req() req: AuthReq,
    @Param('projectId', ParseIntPipe) projectId: number,
  ) {
    try {
      return await this.listVersionsUseCase.execute({
        projectId,
        actorEmpId: req.user!.emp_id,
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post('projects/:projectId/versions')
  async create(
    @Req() req: AuthReq,
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateProjectVersionDto,
  ) {
    try {
      const created = await this.createVersionUseCase.execute({
        projectId,
        name: dto.name,
        description: dto.description,
        start_date: dto.start_date,
        release_date: dto.release_date,
        actorEmpId: req.user!.emp_id,
      });
      this.eventsService.emitToProject(projectId, 'project:versions_updated', {
        project_id: projectId,
        version_id: created.version_id,
      });
      return created;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Patch('projects/:projectId/versions/:versionId')
  async update(
    @Req() req: AuthReq,
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('versionId', ParseIntPipe) versionId: number,
    @Body() dto: UpdateProjectVersionDto,
  ) {
    try {
      const updated = await this.updateVersionUseCase.execute({
        versionId,
        name: dto.name,
        description: dto.description,
        start_date: dto.start_date,
        release_date: dto.release_date,
        status: dto.status,
        actorEmpId: req.user!.emp_id,
      });
      this.eventsService.emitToProject(projectId, 'project:versions_updated', {
        project_id: projectId,
        version_id: versionId,
      });
      return updated;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post('projects/:projectId/versions/:versionId/release')
  async release(
    @Req() req: AuthReq,
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('versionId', ParseIntPipe) versionId: number,
    @Body() dto: ReleaseProjectVersionDto,
  ) {
    try {
      const res = await this.releaseVersionUseCase.execute({
        versionId,
        release_date: dto.release_date,
        unresolved_action: dto.unresolved_action,
        move_to_version_id: dto.move_to_version_id,
        actorEmpId: req.user!.emp_id,
        actorName: req.user?.name,
      });
      this.eventsService.emitToProject(projectId, 'project:versions_updated', {
        project_id: projectId,
        version_id: versionId,
      });
      for (const tid of res.moved_task_ids) {
        this.eventsService.emitToProject(projectId, 'task:updated', { task_id: tid });
      }
      return res;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Delete('projects/:projectId/versions/:versionId')
  async remove(
    @Req() req: AuthReq,
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('versionId', ParseIntPipe) versionId: number,
  ) {
    try {
      const out = await this.deleteVersionUseCase.execute({
        versionId,
        actorEmpId: req.user!.emp_id,
      });
      this.eventsService.emitToProject(projectId, 'project:versions_updated', {
        project_id: projectId,
        version_id: versionId,
      });
      return out;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get('projects/:projectId/versions/:versionId/release-notes')
  @ApiParam({ name: 'projectId', type: Number })
  async releaseNotes(
    @Req() req: AuthReq,
    @Param('versionId', ParseIntPipe) versionId: number,
    @Query() query: ReleaseNotesQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const notes = await this.getReleaseNotesUseCase.execute({
        versionId,
        actorEmpId: req.user!.emp_id,
      });
      if (query.format === 'xlsx') {
        const buf = await releaseNotesXlsx(notes);
        const safeName = notes.version.name.replace(/[^A-Za-z0-9._-]+/g, '-');
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="release-notes-${safeName}.xlsx"`,
        );
        res.send(buf);
        return;
      }
      return notes;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Patch('tasks/:id/fix-version')
  async setTaskFixVersion(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) taskId: number,
    @Body() dto: SetTaskFixVersionDto,
  ) {
    try {
      const out = await this.setTaskFixVersionUseCase.execute({
        taskId,
        fixVersionId: dto.fix_version_id ?? null,
        actorEmpId: req.user!.emp_id,
      });
      if (out.project_id) {
        this.eventsService.emitToBoard('task:updated', {
          task_id: out.task_id,
          project_id: out.project_id,
          fix_version_id: out.next_version_id,
          fix_version_name: out.next_version_name,
        });
        this.eventsService.emitToProject(out.project_id, 'task:updated', {
          task_id: out.task_id,
          project_id: out.project_id,
          fix_version_id: out.next_version_id,
          fix_version_name: out.next_version_name,
        });
      }
      return out;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }
}
