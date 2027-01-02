import {
  Controller,
  Delete,
  ForbiddenException,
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
import { JwtAuthGuard } from '../../../auth/public-api';
import { AttachmentsService, MAX_ISSUE_FILE_BYTES } from '../../../attachments/public-api';
import { EventsService } from '../../../websockets/public-api';
import { ProjectAccessService } from '../../application/services/project-access.service';
import { canSeeBug } from '../../domain/services/visibility';
import { PROJECT_TOKENS, ProjectRepositoryPort } from '../../domain/ports/project.repository.port';

type AuthReq = Request & { user?: { emp_id: number } };

@ApiTags('Bug Attachments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('projects/:id/bugs/:bugId/attachments')
export class BugAttachmentsController {
  constructor(
    private readonly access: ProjectAccessService,
    @Inject(PROJECT_TOKENS.ProjectRepository) private readonly projectRepo: ProjectRepositoryPort,
    private readonly attachmentsService: AttachmentsService,
    private readonly eventsService: EventsService,
  ) {}

  private async assertCanSeeBug(projectId: number, bugId: number, empId: number) {
    const role = await this.access.assertMember(projectId, empId);
    const bugRef = await this.access.bugInProject(projectId, bugId);
    if (!bugRef) {
      throw new NotFoundException('Bug not found in this project.');
    }
    const viewer = { empId, isAdmin: role.isAdmin, isPM: role.isPM, isQA: role.isQA };
    if (!canSeeBug(viewer, bugRef)) {
      throw new ForbiddenException(
        'You can open only the bugs assigned to you or reported by you.',
      );
    }
    return { role, bugRef };
  }

  @Get()
  @ApiOperation({ summary: 'List active attachments and legacy URL for a bug' })
  async list(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) id: number,
    @Param('bugId', ParseIntPipe) bugId: number,
  ) {
    await this.assertCanSeeBug(id, bugId, req.user!.emp_id);
    const [items, detail] = await Promise.all([
      this.attachmentsService.getAttachments('PROJECT_BUG', bugId),
      this.projectRepo.getBugDetail(bugId),
    ]);
    return {
      items,
      legacy_attachment_url: detail?.attachment_url ?? null,
    };
  }

  @Post()
  @ApiOperation({ summary: 'Upload an attachment to a project bug' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_ISSUE_FILE_BYTES },
    }),
  )
  async upload(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) id: number,
    @Param('bugId', ParseIntPipe) bugId: number,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const empId = req.user!.emp_id;
    await this.assertCanSeeBug(id, bugId, empId);
    await this.attachmentsService.assertIssueUploadAllowed('PROJECT_BUG', bugId, file);

    const created = await this.attachmentsService.uploadAttachment(
      'PROJECT_BUG',
      bugId,
      file,
      empId,
    );
    await this.attachmentsService.logEntityActivity({
      entityType: 'BUG',
      entityId: bugId,
      event: 'attachment_added',
      summary: `Added attachment "${created.file_name}"`,
      actorEmpId: empId,
      details: { attachment_id: created.attachment_id, file_name: created.file_name },
    });

    this.eventsService.emitToProject(id, 'bug:updated', { project_id: id, bug_id: bugId });
    return created;
  }

  @Get(':attachmentId/download')
  @ApiOperation({ summary: 'Download or stream a bug attachment' })
  async download(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) id: number,
    @Param('bugId', ParseIntPipe) bugId: number,
    @Param('attachmentId', ParseIntPipe) attachmentId: number,
    @Res({ passthrough: true }) res: Response,
    @Headers('range') range?: string,
  ): Promise<StreamableFile> {
    await this.assertCanSeeBug(id, bugId, req.user!.emp_id);
    const attachment = await this.attachmentsService.getAttachmentById(attachmentId);
    if (attachment.entity_type !== 'PROJECT_BUG' || attachment.entity_id !== bugId) {
      throw new NotFoundException(`Attachment #${attachmentId} not found on bug #${bugId}`);
    }
    return this.attachmentsService.streamAttachmentFile(attachment, res, range);
  }

  @Delete(':attachmentId')
  @ApiOperation({ summary: 'Soft-delete a bug attachment (uploader, PM, or Admin)' })
  async remove(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) id: number,
    @Param('bugId', ParseIntPipe) bugId: number,
    @Param('attachmentId', ParseIntPipe) attachmentId: number,
  ) {
    const empId = req.user!.emp_id;
    await this.assertCanSeeBug(id, bugId, empId);
    const existing = await this.attachmentsService.assertCanDeleteAttachment(attachmentId, empId);
    if (existing.entity_type !== 'PROJECT_BUG' || existing.entity_id !== bugId) {
      throw new NotFoundException(`Attachment #${attachmentId} not found on bug #${bugId}`);
    }

    await this.attachmentsService.softDeleteAttachment(attachmentId, empId);
    await this.attachmentsService.logEntityActivity({
      entityType: 'BUG',
      entityId: bugId,
      event: 'attachment_removed',
      summary: `Removed attachment "${existing.file_name}"`,
      actorEmpId: empId,
      details: { attachment_id: attachmentId, file_name: existing.file_name },
    });

    this.eventsService.emitToProject(id, 'bug:updated', { project_id: id, bug_id: bugId });
    return { attachment_id: attachmentId, deleted: true };
  }
}
