import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseIntPipe, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeController, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../../auth/public-api';
import { SalesActor } from '../../application/ports/sales-access-policy.port';
import { CampaignWhatsAppUseCases } from '../../application/use-cases/campaign-whatsapp.use-cases';
import { WhatsAppAccountUseCases } from '../../application/use-cases/whatsapp-account.use-cases';
import { WhatsAppTemplateUseCases } from '../../application/use-cases/whatsapp-template.use-cases';
import { WhatsAppWebhookUseCases } from '../../application/use-cases/whatsapp-webhook.use-cases';
import { ComposeWhatsAppQueryDto, ConnectWhatsAppBodyDto, SendWhatsAppBodyDto, WhatsAppTemplateBodyDto } from '../dto/sales-whatsapp.dto';
import { CampaignAccessGuard } from '../guards/campaign-access.guard';
import { CurrentSalesActor } from '../guards/sales-actor.decorator';
import { mapSalesErrorToHttpException } from '../sales-error.mapper';

async function run<T>(fn: () => T | Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw mapSalesErrorToHttpException(err);
  }
}

@ApiTags('Sales - WhatsApp Business')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, CampaignAccessGuard)
@Controller('sales/whatsapp-account')
export class SalesWhatsAppAccountController {
  constructor(private readonly account: WhatsAppAccountUseCases) {}

  @Get()
  @ApiOperation({ summary: 'The connected WhatsApp Business number (Admin)' })
  get(@CurrentSalesActor() actor: SalesActor) {
    return run(() => this.account.get(actor));
  }

  @Put()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Connect or reconnect the number. The keys are tried at Meta first (Admin).' })
  connect(@Body() body: ConnectWhatsAppBodyDto, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.account.connect(body, actor));
  }

  @Delete()
  @ApiOperation({ summary: 'Disconnect the number and remove its keys (Admin)' })
  disconnect(@CurrentSalesActor() actor: SalesActor) {
    return run(() => this.account.disconnect(actor));
  }
}

@ApiTags('Sales - WhatsApp templates')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, CampaignAccessGuard)
@Controller('sales/whatsapp-templates')
export class SalesWhatsAppTemplateController {
  constructor(private readonly templates: WhatsAppTemplateUseCases) {}

  @Get('masters')
  @ApiOperation({ summary: 'Categories, languages and the fields a template can hold' })
  masters(@CurrentSalesActor() actor: SalesActor) {
    return run(() => this.templates.masters(actor));
  }

  @Get()
  @ApiOperation({ summary: 'All templates with their approval (Admin and campaign managers)' })
  list(@CurrentSalesActor() actor: SalesActor) {
    return run(() => this.templates.list(actor));
  }

  @Post()
  @ApiOperation({ summary: 'Add a template as a draft' })
  create(@Body() body: WhatsAppTemplateBodyDto, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.templates.create(body, actor));
  }

  @Get(':id')
  @ApiOperation({ summary: 'One template with its file and a preview' })
  get(@Param('id', ParseIntPipe) id: number, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.templates.get(id, actor));
  }

  @Get(':id/messages')
  @ApiOperation({ summary: 'The last 100 messages sent with this template' })
  uses(@Param('id', ParseIntPipe) id: number, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.templates.uses(id, actor));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change a draft or rejected template, or switch any template on or off' })
  update(@Param('id', ParseIntPipe) id: number, @Body() body: WhatsAppTemplateBodyDto, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.templates.update(id, body, actor));
  }

  @Post(':id/submit')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send the template to Meta for approval' })
  submit(@Param('id', ParseIntPipe) id: number, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.templates.submit(id, actor));
  }

  @Post(':id/refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Ask Meta for the approval status now' })
  refresh(@Param('id', ParseIntPipe) id: number, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.templates.refresh(id, actor));
  }
}

@ApiTags('Sales - Campaign WhatsApp')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, CampaignAccessGuard)
@Controller('sales/campaigns/:id/companies/:ccid/whatsapp')
export class SalesCampaignWhatsAppController {
  constructor(private readonly messages: CampaignWhatsAppUseCases) {}

  @Get('compose')
  @ApiOperation({ summary: 'What the WhatsApp form needs; with template_id the fields come filled with the details of the company' })
  compose(@Param('id', ParseIntPipe) id: number, @Param('ccid', ParseIntPipe) ccid: number, @Query() q: ComposeWhatsAppQueryDto, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.messages.compose(id, ccid, q, actor));
  }

  @Post()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Send a WhatsApp message. The answer says whether WhatsApp accepted it; Delivered and Read come later.' })
  send(@Param('id', ParseIntPipe) id: number, @Param('ccid', ParseIntPipe) ccid: number, @Body() body: SendWhatsAppBodyDto, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.messages.send(id, ccid, body, actor));
  }

  @Get(':messageId')
  @ApiOperation({ summary: 'One message with its status times and the replies' })
  get(@Param('id', ParseIntPipe) id: number, @Param('ccid', ParseIntPipe) ccid: number, @Param('messageId', ParseIntPipe) messageId: number, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.messages.get(id, ccid, messageId, actor));
  }
}

/** Called by Meta, not by a person: there is no login here. Every call is checked with the app secret instead. */
@ApiExcludeController()
@SkipThrottle()
@Controller('whatsapp/webhook')
export class WhatsAppWebhookController {
  constructor(private readonly webhook: WhatsAppWebhookUseCases) {}

  @Get()
  // Plain text: the answer repeats what came in the address
  @Header('content-type', 'text/plain')
  verify(@Query('hub.mode') mode: unknown, @Query('hub.verify_token') token: unknown, @Query('hub.challenge') challenge: unknown) {
    return run(() => this.webhook.verify({ mode, token, challenge }));
  }

  @Post()
  @HttpCode(200)
  async receive(@Req() req: Request & { rawBody?: Buffer }) {
    await run(() => this.webhook.receive(req.rawBody, req.header('x-hub-signature-256')));
    return { ok: true };
  }
}
