import { Body, Controller, Get, Headers, NotFoundException, Param, ParseIntPipe, Patch, Post, Query, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AttachmentsService } from '../../../attachments/public-api';
import { JwtAuthGuard } from '../../../auth/public-api';
import { SalesActor } from '../../application/ports/sales-access-policy.port';
import { DocumentUseCases, UploadedDocumentFile } from '../../application/use-cases/document.use-cases';
import { MAX_DOCUMENT_BYTES } from '../../domain/services/document-file.service';
import { DocumentBodyDto, DocumentFileQueryDto, DocumentVersionBodyDto, ListDocumentsQueryDto } from '../dto/sales-document.dto';
import { CampaignAccessGuard } from '../guards/campaign-access.guard';
import { CurrentSalesActor } from '../guards/sales-actor.decorator';
import { mapSalesErrorToHttpException } from '../sales-error.mapper';

async function run<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw mapSalesErrorToHttpException(err);
  }
}

const oneFile = () => FileInterceptor('file', { limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1 } });
/** The upload library reads names as latin1; Hindi and other names arrive broken without this. */
const uploaded = (file?: Express.Multer.File): UploadedDocumentFile | null => {
  if (!file) return null;
  const utf8 = Buffer.from(file.originalname, 'latin1').toString('utf8');
  return { name: utf8.includes('\uFFFD') ? file.originalname : utf8, buffer: file.buffer };
};

/** Document Catalogue: brochures, profiles, images and videos the team shares by Email and WhatsApp. */
@ApiTags('Sales - Documents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, CampaignAccessGuard)
@Controller('sales/documents')
export class SalesDocumentController {
  constructor(
    private readonly documents: DocumentUseCases,
    private readonly attachments: AttachmentsService,
  ) {}

  @Get('masters')
  @ApiOperation({ summary: 'Categories, allowed formats and size limits, and whether I may manage documents' })
  masters(@CurrentSalesActor() actor: SalesActor) {
    return run(() => this.documents.masters(actor));
  }

  @Get()
  @ApiOperation({ summary: 'Documents, by name. People who do not manage the catalogue get the active ones only.' })
  list(@Query() q: ListDocumentsQueryDto, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.documents.list({ ...q, q: q.q?.trim() || undefined, page: q.page ?? 1, limit: q.limit ?? 20 }, actor));
  }

  @Post()
  @ApiOperation({ summary: 'Upload a document' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(oneFile())
  create(@UploadedFile() file: Express.Multer.File | undefined, @Body() body: DocumentBodyDto, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.documents.create(body, uploaded(file), actor));
  }

  @Get(':id')
  @ApiOperation({ summary: 'One document; with its versions and history for those who manage the catalogue' })
  get(@Param('id', ParseIntPipe) id: number, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.documents.get(id, actor));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change the details, or make it active / inactive' })
  update(@Param('id', ParseIntPipe) id: number, @Body() body: DocumentBodyDto, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.documents.update(id, body, actor));
  }

  @Post(':id/versions')
  @ApiOperation({ summary: 'Replace the file. The old one stays as an earlier version.' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(oneFile())
  addVersion(@Param('id', ParseIntPipe) id: number, @UploadedFile() file: Express.Multer.File | undefined, @Body() body: DocumentVersionBodyDto, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.documents.addVersion(id, uploaded(file), body.note, actor));
  }

  @Get(':id/file')
  @ApiOperation({ summary: 'The file, to preview or download' })
  async file(
    @Param('id', ParseIntPipe) id: number,
    @Query() q: DocumentFileQueryDto,
    @CurrentSalesActor() actor: SalesActor,
    @Res({ passthrough: true }) res: Response,
    @Headers('range') range?: string,
  ): Promise<StreamableFile> {
    const f = await run(() => this.documents.file(id, q.version_id, actor));
    return this.attachments.streamAttachmentFile(f, res, range);
  }

  @Get(':id/thumbnail')
  @ApiOperation({ summary: 'A small picture of an image' })
  async thumbnail(@Param('id', ParseIntPipe) id: number, @CurrentSalesActor() actor: SalesActor, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const f = await run(() => this.documents.file(id, undefined, actor));
    if (!f.thumb_url) throw new NotFoundException('This document has no picture.');
    return this.attachments.streamAttachmentFile({ file_url: f.thumb_url, file_name: 'thumbnail.webp', mime_type: 'image/webp' }, res);
  }
}
