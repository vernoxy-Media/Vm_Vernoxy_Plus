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
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../auth/public-api';
import { SalesActor } from '../../application/ports/sales-access-policy.port';
import { QuotationTemplateUseCases } from '../../application/use-cases/quotation-template.use-cases';
import {
  ListQuotationTemplatesQueryDto,
  QuotationTemplateBodyDto,
  QuotationTemplateStatusBodyDto,
} from '../dto/quotation-template.dto';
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

/** Quotation Template Master: Admin creates/edits/duplicates/toggles/deletes; other Sales users can view. */
@ApiTags('Sales - Quotation Templates')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SalesAccessGuard)
@Controller('sales/quotation-templates')
export class QuotationTemplateController {
  constructor(private readonly templates: QuotationTemplateUseCases) {}

  @Get('defaults')
  @ApiOperation({ summary: 'Default About Us, Our Major Services, and Signature Block for a new quotation template' })
  defaults() {
    return this.templates.defaults();
  }

  @Get()
  @ApiOperation({ summary: 'List quotation templates with optional search and active filter' })
  list(@Query() q: ListQuotationTemplatesQueryDto) {
    return run(() => this.templates.list(q));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single quotation template with all items' })
  get(@Param('id', ParseIntPipe) id: number) {
    return run(() => this.templates.get(id));
  }

  @Post()
  @ApiOperation({ summary: 'Admin: create a new quotation template' })
  create(@Body() body: QuotationTemplateBodyDto, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.templates.create(body, actor));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Admin: update a quotation template and its items' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: QuotationTemplateBodyDto,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.templates.update(id, body, actor));
  }

  @Post(':id/duplicate')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Admin: duplicate an existing quotation template' })
  duplicate(@Param('id', ParseIntPipe) id: number, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.templates.duplicate(id, actor));
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Admin: activate or deactivate a quotation template' })
  setStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: QuotationTemplateStatusBodyDto,
    @CurrentSalesActor() actor: SalesActor,
  ) {
    return run(() => this.templates.setActive(id, body.is_active, actor));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Admin: soft-delete a quotation template' })
  remove(@Param('id', ParseIntPipe) id: number, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.templates.remove(id, actor));
  }
}
