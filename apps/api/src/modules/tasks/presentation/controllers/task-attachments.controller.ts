import {
  Controller,
  Delete,
  Get,
  Headers,
  Inject,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ACCESS_POLICY_TOKEN, AccessPolicy, JwtAuthGuard } from '../../../auth/public-api';
import { AttachmentsService, MAX_ISSUE_FILE_BYTES } from '../../../attachments/public-api';
import { EventsService } from '../../../websockets/public-api';
import { GetTaskDetailUseCase } from '../../application/use-cases/get-task-detail.use-case';
import { mapTaskErrorToHttp } from '../tasks-error.mapper';

type AuthReq = Request & { user?: { emp_id: number } };

@ApiTags('Task Attachments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('tasks/:id/attachments')
export class TaskAttachmentsController {
  constructor(
    private readonly getTaskDetail: GetTaskDetailUseCase,
    @Inject(ACCESS_POLICY_TOKEN) private readonly accessPolicy: AccessPolicy,
    private readonly attachmentsService: AttachmentsService,
    private readonly eventsService: EventsService,
  ) {}

  private async assertCanSeeTask(taskId: number, empId: number) {
    try {
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const { task } = await this.getTaskDetail.execute(taskId, empId, isAdmin);
      return task;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get()
  @ApiOperation({ summary: 'List active attachments on a task' })
  async list(@Req() req: AuthReq, @Param('id', ParseIntPipe) id: number) {
    await this.assertCanSeeTask(id, req.user!.emp_id);
    return this.attachmentsService.getAttachments('TASK', id);
  }

  @Post()
  @ApiOperation({ summary: 'Upload an attachment to a task' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_ISSUE_FILE_BYTES },
    }),
  )
  async upload(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const empId = req.user!.emp_id;
    const task = await this.assertCanSeeTask(id, empId);
    await this.attachmentsService.assertIssueUploadAllowed('TASK', id, file);

    const created = await this.attachmentsService.uploadAttachment('TASK', id, file, empId);
    await this.attachmentsService.logEntityActivity({
      entityType: 'TASK',
      entityId: id,
      event: 'attachment_added',
      summary: `Added attachment "${created.file_name}"`,
      actorEmpId: empId,
      details: { attachment_id: created.attachment_id, file_name: created.file_name },
    });

    if (task.project_id) {
      this.eventsService.emitToProject(task.project_id, 'task:attachments_updated', { task_id: id });
      this.eventsService.emitToProject(task.project_id, 'task:updated', { task_id: id });
    }
    this.eventsService.emitToBoard('task:attachments_updated', { task_id: id });
    this.eventsService.emitToBoard('task:updated', { task_id: id });

    return created;
  }

  @Get(':attachmentId/download')
  @ApiOperation({ summary: 'Download or stream a task attachment' })
  async download(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) id: number,
    @Param('attachmentId', ParseIntPipe) attachmentId: number,
    @Res({ passthrough: true }) res: Response,
    @Headers('range') range?: string,
  ): Promise<StreamableFile> {
    await this.assertCanSeeTask(id, req.user!.emp_id);
    const attachment = await this.attachmentsService.getAttachmentById(attachmentId);
    if (attachment.entity_type !== 'TASK' || attachment.entity_id !== id) {
      throw new NotFoundException(`Attachment #${attachmentId} not found on task #${id}`);
    }
    return this.attachmentsService.streamAttachmentFile(attachment, res, range);
  }

  @Delete(':attachmentId')
  @ApiOperation({ summary: 'Soft-delete a task attachment (uploader, PM, or Admin)' })
  async remove(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) id: number,
    @Param('attachmentId', ParseIntPipe) attachmentId: number,
  ) {
    const empId = req.user!.emp_id;
    const task = await this.assertCanSeeTask(id, empId);
    const existing = await this.attachmentsService.assertCanDeleteAttachment(attachmentId, empId);
    if (existing.entity_type !== 'TASK' || existing.entity_id !== id) {
      throw new NotFoundException(`Attachment #${attachmentId} not found on task #${id}`);
    }

    await this.attachmentsService.softDeleteAttachment(attachmentId, empId);
    await this.attachmentsService.logEntityActivity({
      entityType: 'TASK',
      entityId: id,
      event: 'attachment_removed',
      summary: `Removed attachment "${existing.file_name}"`,
      actorEmpId: empId,
      details: { attachment_id: attachmentId, file_name: existing.file_name },
    });

    if (task.project_id) {
      this.eventsService.emitToProject(task.project_id, 'task:attachments_updated', { task_id: id });
      this.eventsService.emitToProject(task.project_id, 'task:updated', { task_id: id });
    }
    this.eventsService.emitToBoard('task:attachments_updated', { task_id: id });
    this.eventsService.emitToBoard('task:updated', { task_id: id });

    return { attachment_id: attachmentId, deleted: true };
  }
}
