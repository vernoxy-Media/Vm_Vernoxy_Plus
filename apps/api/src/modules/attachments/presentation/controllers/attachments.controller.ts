import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Req,
  Res,
  Headers,
  ParseIntPipe,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  StreamableFile,
  NotFoundException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiConsumes } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { JwtAuthGuard } from '../../../auth/presentation/guards/jwt-auth.guard';
import { AttachmentsService } from '../../application/services/attachments.service';
import { findStoredFile } from '../../application/services/storage-root';
import { AttachmentFileStore, CLOUD_URL_PREFIX } from '../../application/services/attachment-file-store';
import { Readable } from 'stream';
import {
  CreateAttachmentDto,
  ReorderAttachmentsDto,
} from '../dto/attachment.dto';
import { isShareableType } from '../../../projects/domain/services/discussion-attachments';
import * as path from 'path';
import * as fs from 'fs';

@ApiTags('Attachments')
@Controller('attachments')
export class AttachmentsController {
  constructor(
    private readonly attachmentsService: AttachmentsService,
    private readonly store: AttachmentFileStore,
  ) {}

  // NOTE: the download route is declared first on purpose. Express matches routes in order, and
  // ':entityType/:entityId' below would otherwise take '/7/download' and fail with "numeric string is expected".
  // ---------------------------------------------------------------------------
  // 3. DOWNLOAD / STREAM ATTACHMENT FILE (Publicly streamable inline)
  // ---------------------------------------------------------------------------

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get(':id/download')
  @ApiOperation({ summary: 'Download or stream attachment file' })
  async downloadAttachment(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
    @Headers('range') range?: string,
  ): Promise<StreamableFile> {
    const attachment = await this.attachmentsService.getAttachmentById(id);
    await this.attachmentsService.assertCanAccessEntity(
      attachment.entity_type,
      attachment.entity_id,
      req.user!.emp_id,
    );
    return this.attachmentsService.streamAttachmentFile(attachment, res, range);
  }

  // ---------------------------------------------------------------------------
  // 1. GET ALL FOR AN ENTITY
  // ---------------------------------------------------------------------------

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get(':entityType/:entityId')
  @ApiOperation({ summary: 'Get all active attachments for an entity' })
  async getEntityAttachments(
    @Param('entityType') entityType: string,
    @Param('entityId', ParseIntPipe) entityId: number,
    @Req() req: any,
  ) {
    await this.attachmentsService.assertCanAccessEntity(
      entityType,
      entityId,
      req.user!.emp_id,
    );
    return this.attachmentsService.getAttachments(entityType, entityId);
  }

  // ---------------------------------------------------------------------------
  // 2. GET SINGLE ATTACHMENT METADATA
  // ---------------------------------------------------------------------------

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get(':id')
  @ApiOperation({ summary: 'Get attachment metadata by ID' })
  async getAttachmentById(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    const attachment = await this.attachmentsService.getAttachmentById(id);
    await this.attachmentsService.assertCanAccessEntity(
      attachment.entity_type,
      attachment.entity_id,
      req.user!.emp_id,
    );
    return attachment;
  }

  // ---------------------------------------------------------------------------
  // 4. CREATE FROM METADATA / URL
  // ---------------------------------------------------------------------------

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post()
  @ApiOperation({ summary: 'Create attachment from URL/metadata' })
  async createAttachment(@Body() dto: CreateAttachmentDto, @Req() req: any) {
    const userId = req.user?.emp_id || 1;
    return this.attachmentsService.createAttachment(dto, userId);
  }

  // ---------------------------------------------------------------------------
  // 5. UPLOAD PHYSICAL FILE
  // ---------------------------------------------------------------------------

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('upload')
  @ApiOperation({ summary: 'Upload file and attach to entity (multipart/form-data)' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 25 * 1024 * 1024 }, // 25 MB max limit
    }),
  )
  async uploadFile(
    @UploadedFile() file: Express.Multer.File,
    @Body('entity_type') entityType: string,
    @Body('entity_id') entityIdStr: string,
    @Body('display_order') displayOrder: string,
    @Req() req: any,
  ) {
    if (!file) {
      throw new BadRequestException('File is required for upload');
    }
    if (!entityType) {
      throw new BadRequestException('entity_type is required');
    }
    const normalizedEntityType = entityType.trim().toLowerCase();
    if (normalizedEntityType === 'attendance_regularization') {
      throw new BadRequestException('A proof is sent together with the regularization request.');
    }
    const userId = req.user?.emp_id || 1;
    const entityId = entityIdStr ? parseInt(entityIdStr, 10) || 0 : 0;

    if (
      normalizedEntityType === 'project_discussion' ||
      normalizedEntityType === 'task_comment' ||
      normalizedEntityType === 'task' ||
      normalizedEntityType === 'project_bug'
    ) {
      await this.attachmentsService.assertCanAccessEntity(entityType, entityId, userId);
      await this.attachmentsService.assertIssueUploadAllowed(entityType, entityId, file);
    } else if (file.size <= 0) {
      throw new BadRequestException('Empty files cannot be uploaded.');
    }

    const orderNum = displayOrder ? parseInt(displayOrder, 10) || 1 : 1;

    return this.attachmentsService.uploadAttachment(
      entityType,
      entityId,
      file,
      userId,
      orderNum,
    );
  }

  // ---------------------------------------------------------------------------
  // 6. REORDER ATTACHMENTS
  // ---------------------------------------------------------------------------

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Put(':entityType/:entityId/reorder')
  @ApiOperation({ summary: 'Reorder attachments for an entity' })
  async reorderAttachments(
    @Param('entityType') entityType: string,
    @Param('entityId', ParseIntPipe) entityId: number,
    @Body() dto: ReorderAttachmentsDto,
    @Req() req: any,
  ) {
    const userId = req.user?.emp_id || 1;
    return this.attachmentsService.reorderAttachments(
      entityType,
      entityId,
      dto.attachment_ids,
      userId,
    );
  }

  // ---------------------------------------------------------------------------
  // 7. SOFT DELETE ATTACHMENT
  // ---------------------------------------------------------------------------

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  @ApiOperation({ summary: 'Soft delete attachment' })
  async deleteAttachment(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    const userId = req.user?.emp_id || 1;
    await this.attachmentsService.assertCanDeleteAttachment(id, userId);
    return this.attachmentsService.softDeleteAttachment(id, userId);
  }
}

