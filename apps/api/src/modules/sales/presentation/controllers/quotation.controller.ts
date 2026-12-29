import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../../auth/public-api';
import {
  SALES_ACCESS_POLICY_PORT_TOKEN,
  SalesAccessPolicyPort,
  SalesActor,
} from '../../application/ports/sales-access-policy.port';
import { QuotationUseCases } from '../../application/use-cases/quotation.use-cases';
import { buildQuotationFileName } from '../../domain/services/quotation-html.service';
import { QuotationPdfTokenService } from '../../infrastructure/pdf/quotation-pdf-token.service';
import { QuotationPdfService } from '../../infrastructure/pdf/quotation-pdf.service';
import { QuotationDocxService } from '../../infrastructure/docx/quotation-docx.service';
import {
  ListQuotationProjectsQueryDto,
  ListQuotationsQueryDto,
  QuotationBodyDto,
  QuotationStatusBodyDto,
} from '../dto/quotation.dto';
import { CurrentSalesActor } from '../guards/sales-actor.decorator';
import { SalesAccessGuard } from '../guards/sales-access.guard';
import { mapSalesErrorToHttpException } from '../sales-error.mapper';

async function run<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw mapSalesErrorToHttpException(err);
  }
}

@ApiTags('Sales - Quotations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SalesAccessGuard)
@Controller('sales/clients/:clientId/quotations')
export class QuotationController {
  constructor(
    private readonly quotations: QuotationUseCases,
    private readonly pdfTokens: QuotationPdfTokenService,
  ) {}

  @Get('defaults')
  @ApiOperation({ summary: 'Prepared By defaults for the logged-in sales user or admin' })
  defaults(
    @Param('clientId', ParseIntPipe) clientId: number,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.getDefaults(clientId, actor));
  }

  @Get('projects')
  @ApiOperation({ summary: 'Searchable safe project options belonging to this client' })
  listProjects(
    @Param('clientId', ParseIntPipe) clientId: number,
    @Query() q: ListQuotationProjectsQueryDto,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.listProjects(clientId, actor, q.search));
  }

  @Get('projects/:projectId')
  @ApiOperation({ summary: 'Get safe project overview fields for a project belonging to this client' })
  getProjectOverview(
    @Param('clientId', ParseIntPipe) clientId: number,
    @Param('projectId', ParseIntPipe) projectId: number,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.getProjectOverview(clientId, projectId, actor));
  }

  @Get()
  @ApiOperation({ summary: 'List quotations for this client with optional search and status filter' })
  list(
    @Param('clientId', ParseIntPipe) clientId: number,
    @Query() q: ListQuotationsQueryDto,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.list(clientId, q, actor));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single quotation belonging to this client with items and revision history' })
  get(
    @Param('clientId', ParseIntPipe) clientId: number,
    @Param('id', ParseIntPipe) id: number,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.get(clientId, id, actor));
  }

  @Post()
  @ApiOperation({ summary: 'Create a new draft quotation for this client with server-generated offer number' })
  create(
    @Param('clientId', ParseIntPipe) clientId: number,
    @Body() body: QuotationBodyDto,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.create(clientId, body, actor));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an existing draft quotation belonging to this client' })
  update(
    @Param('clientId', ParseIntPipe) clientId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: QuotationBodyDto,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.updateDraft(clientId, id, body, actor));
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Update quotation status (e.g. mark draft as sent, accepted, or rejected)' })
  setStatus(
    @Param('clientId', ParseIntPipe) clientId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: QuotationStatusBodyDto,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.setStatus(clientId, id, body.status, actor));
  }

  @Post(':id/revise')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new draft revision from a sent/locked quotation belonging to this client' })
  revise(
    @Param('clientId', ParseIntPipe) clientId: number,
    @Param('id', ParseIntPipe) id: number,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.revise(clientId, id, actor));
  }

  @Post(':id/pdf-link')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Issue a short-lived signed URL for viewing or downloading the quotation PDF or Word (.docx)' })
  createPdfLink(
    @Param('clientId', ParseIntPipe) clientId: number,
    @Param('id', ParseIntPipe) id: number,
    @Query('format') format: string | undefined,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(async () => {
      const q = await this.quotations.get(clientId, id, actor);
      const ext = format === 'docx' ? 'docx' : 'pdf';
      const filename = `${buildQuotationFileName({
        offerNumber: q.offer_number,
        clientName: q.kind_attn_company_name || q.kind_attn_client_name || 'Client',
      })}.${ext}`;
      const token = this.pdfTokens.sign({
        ownerType: 'client',
        ownerId: clientId,
        quotationId: id,
        empId: actor.emp_id,
      });
      return {
        url: `/api/v1/sales/quotations/pdf/${encodeURIComponent(filename)}?token=${encodeURIComponent(token)}${ext === 'docx' ? '&format=docx' : ''}`,
        filename,
      };
    });
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a draft quotation belonging to this client' })
  remove(
    @Param('clientId', ParseIntPipe) clientId: number,
    @Param('id', ParseIntPipe) id: number,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.remove(clientId, id, actor));
  }
}

@ApiTags('Sales - Lead Quotations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SalesAccessGuard)
@Controller('sales/leads/:leadId/quotations')
export class LeadQuotationController {
  constructor(
    private readonly quotations: QuotationUseCases,
    private readonly pdfTokens: QuotationPdfTokenService,
  ) {}

  @Get('defaults')
  @ApiOperation({ summary: 'Prepared By defaults for a lead quotation' })
  defaults(
    @Param('leadId', ParseIntPipe) leadId: number,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.getDefaultsForLead(leadId, actor));
  }

  @Get('projects')
  @ApiOperation({ summary: 'Projects linked to this lead (empty unless linked to a client with projects)' })
  listProjects(
    @Param('leadId', ParseIntPipe) leadId: number,
    @Query() q: ListQuotationProjectsQueryDto,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.listProjectsForLead(leadId, actor, q.search));
  }

  @Get('projects/:projectId')
  @ApiOperation({ summary: 'Get safe project overview fields for a project linked to this lead' })
  getProjectOverview(
    @Param('leadId', ParseIntPipe) leadId: number,
    @Param('projectId', ParseIntPipe) projectId: number,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.getProjectOverviewForLead(leadId, projectId, actor));
  }

  @Get()
  @ApiOperation({ summary: 'List quotations for this lead with optional search and status filter' })
  list(
    @Param('leadId', ParseIntPipe) leadId: number,
    @Query() q: ListQuotationsQueryDto,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.listForLead(leadId, q, actor));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single quotation belonging to this lead with items and revision history' })
  get(
    @Param('leadId', ParseIntPipe) leadId: number,
    @Param('id', ParseIntPipe) id: number,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.getForLead(leadId, id, actor));
  }

  @Post()
  @ApiOperation({ summary: 'Create a new draft quotation for this lead with server-generated offer number' })
  create(
    @Param('leadId', ParseIntPipe) leadId: number,
    @Body() body: QuotationBodyDto,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.createForLead(leadId, body, actor));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an existing draft quotation belonging to this lead' })
  update(
    @Param('leadId', ParseIntPipe) leadId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: QuotationBodyDto,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.updateDraftForLead(leadId, id, body, actor));
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Update lead quotation status (e.g. mark draft as sent, accepted, or rejected)' })
  setStatus(
    @Param('leadId', ParseIntPipe) leadId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: QuotationStatusBodyDto,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.setStatusForLead(leadId, id, body.status, actor));
  }

  @Post(':id/revise')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new draft revision from a sent/locked quotation belonging to this lead' })
  revise(
    @Param('leadId', ParseIntPipe) leadId: number,
    @Param('id', ParseIntPipe) id: number,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.reviseForLead(leadId, id, actor));
  }

  @Post(':id/pdf-link')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Issue a short-lived signed URL for viewing or downloading a lead quotation PDF or Word (.docx)' })
  createPdfLink(
    @Param('leadId', ParseIntPipe) leadId: number,
    @Param('id', ParseIntPipe) id: number,
    @Query('format') format: string | undefined,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(async () => {
      const q = await this.quotations.getForLead(leadId, id, actor);
      const ext = format === 'docx' ? 'docx' : 'pdf';
      const filename = `${buildQuotationFileName({
        offerNumber: q.offer_number,
        clientName: q.kind_attn_company_name || q.kind_attn_client_name || 'Client',
      })}.${ext}`;
      const token = this.pdfTokens.sign({
        ownerType: 'lead',
        ownerId: leadId,
        quotationId: id,
        empId: actor.emp_id,
      });
      return {
        url: `/api/v1/sales/quotations/pdf/${encodeURIComponent(filename)}?token=${encodeURIComponent(token)}${ext === 'docx' ? '&format=docx' : ''}`,
        filename,
      };
    });
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a draft quotation belonging to this lead' })
  remove(
    @Param('leadId', ParseIntPipe) leadId: number,
    @Param('id', ParseIntPipe) id: number,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.quotations.removeForLead(leadId, id, actor));
  }
}

@ApiTags('Sales - Quotation PDF')
@Controller('sales/quotations/pdf')
export class QuotationPdfController {
  constructor(
    private readonly quotations: QuotationUseCases,
    private readonly pdfTokens: QuotationPdfTokenService,
    private readonly pdfService: QuotationPdfService,
    private readonly docxService: QuotationDocxService,
    @Inject(SALES_ACCESS_POLICY_PORT_TOKEN)
    private readonly accessPolicy: SalesAccessPolicyPort,
  ) {}

  @Get(':filename')
  @ApiOperation({ summary: 'Stream a quotation PDF or Word (.docx) using a short-lived signed token' })
  async streamPdf(
    @Param('filename') _filename: string,
    @Query('token') token: string,
    @Query('download') download: string | undefined,
    @Query('format') format: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const payload = this.pdfTokens.verify(token);
    const actor = await this.accessPolicy.getActor(payload.empId);
    if (!actor || (!actor.is_admin && !actor.is_sales)) {
      throw new ForbiddenException('Access denied: Sales team or Admin access required');
    }

    const q = await run(() =>
      payload.ownerType === 'lead'
        ? this.quotations.getForLead(payload.ownerId, payload.quotationId, actor)
        : this.quotations.get(payload.ownerId, payload.quotationId, actor),
    );

    const isDocx = format === 'docx';
    const baseName = buildQuotationFileName({
      offerNumber: q.offer_number,
      clientName: q.kind_attn_company_name || q.kind_attn_client_name || 'Client',
    });
    const filename = `${baseName}.${isDocx ? 'docx' : 'pdf'}`;

    const buffer = isDocx
      ? await this.docxService.renderQuotationDocx(q)
      : await this.pdfService.renderQuotationPdf(q);
    const disposition = isDocx || download === '1' ? 'attachment' : 'inline';

    res.set({
      'Content-Type': isDocx
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/pdf',
      'Content-Length': String(buffer.length),
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `${disposition}; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    });

    return new StreamableFile(buffer);
  }
}
