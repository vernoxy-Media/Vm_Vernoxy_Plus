import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Put, Query, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../../auth/public-api';
import { SalesActor } from '../../application/ports/sales-access-policy.port';
import { CampaignEmailUseCases } from '../../application/use-cases/campaign-email.use-cases';
import { EmailTemplateUseCases } from '../../application/use-cases/email-template.use-cases';
import { MailboxUseCases } from '../../application/use-cases/mailbox.use-cases';
import { ComposeEmailQueryDto, ConnectMailboxBodyDto, EmailTemplateBodyDto, ListEmailTemplatesQueryDto, SendEmailBodyDto } from '../dto/sales-email.dto';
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
const me = (req: Request): number => {
  if (!req.user?.emp_id) throw new UnauthorizedException();
  return req.user.emp_id;
};

/** The email account of the signed-in person. Nobody, not even the Admin, reaches the account of someone else. */
@ApiTags('Email account')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('my-mailbox')
export class MyMailboxController {
  constructor(private readonly mailbox: MailboxUseCases) {}

  @Get()
  @ApiOperation({ summary: 'My connected email account and its status' })
  get(@Req() req: Request) {
    return run(() => this.mailbox.mine(me(req)));
  }

  @Put()
  // Each try is a login at the mail server: too many wrong ones would lock the mailbox
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Connect or reconnect my mailbox. The password is tried at the mail server first.' })
  connect(@Req() req: Request, @Body() body: ConnectMailboxBodyDto) {
    return run(() => this.mailbox.connect(me(req), body));
  }

  @Delete()
  @ApiOperation({ summary: 'Disconnect my mailbox and remove its password' })
  disconnect(@Req() req: Request) {
    return run(() => this.mailbox.disconnect(me(req)));
  }
}

@ApiTags('Sales - Email templates')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, CampaignAccessGuard)
@Controller('sales/email-templates')
export class SalesEmailTemplateController {
  constructor(private readonly templates: EmailTemplateUseCases) {}

  @Get('masters')
  @ApiOperation({ summary: 'Categories and the fields a template can hold' })
  masters(@CurrentSalesActor() actor: SalesActor) {
    return run(() => this.templates.masters(actor));
  }

  @Get()
  @ApiOperation({ summary: 'All templates (Admin and campaign managers)' })
  list(@Query() q: ListEmailTemplatesQueryDto, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.templates.list(q, actor));
  }

  @Post('preview')
  @HttpCode(200)
  @ApiOperation({ summary: 'The template with sample values; nothing is saved' })
  preview(@Body() body: EmailTemplateBodyDto, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.templates.preview(body, actor));
  }

  @Post()
  @ApiOperation({ summary: 'Add a template' })
  create(@Body() body: EmailTemplateBodyDto, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.templates.create(body, actor));
  }

  @Get(':id')
  @ApiOperation({ summary: 'One template with its text and documents' })
  get(@Param('id', ParseIntPipe) id: number, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.templates.get(id, actor));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change a template, or switch it on or off' })
  update(@Param('id', ParseIntPipe) id: number, @Body() body: EmailTemplateBodyDto, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.templates.update(id, body, actor));
  }
}

@ApiTags('Sales - Campaign emails')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, CampaignAccessGuard)
@Controller('sales/campaigns/:id/companies/:ccid/emails')
export class SalesCampaignEmailController {
  constructor(private readonly emails: CampaignEmailUseCases) {}

  @Get()
  @ApiOperation({ summary: 'Emails sent to this company in this campaign, newest first' })
  list(@Param('id', ParseIntPipe) id: number, @Param('ccid', ParseIntPipe) ccid: number, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.emails.list(id, ccid, actor));
  }

  @Get('compose')
  @ApiOperation({ summary: 'What the email form needs; with template_id the text comes filled with the details of the company' })
  compose(@Param('id', ParseIntPipe) id: number, @Param('ccid', ParseIntPipe) ccid: number, @Query() q: ComposeEmailQueryDto, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.emails.compose(id, ccid, q, actor));
  }

  @Post()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Send an email from my own mailbox. The answer says whether it was Sent or Failed.' })
  send(@Param('id', ParseIntPipe) id: number, @Param('ccid', ParseIntPipe) ccid: number, @Body() body: SendEmailBodyDto, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.emails.send(id, ccid, body, actor));
  }

  @Get(':emailId')
  @ApiOperation({ summary: 'One email with its text and documents' })
  get(@Param('id', ParseIntPipe) id: number, @Param('ccid', ParseIntPipe) ccid: number, @Param('emailId', ParseIntPipe) emailId: number, @CurrentSalesActor() actor: SalesActor) {
    return run(() => this.emails.get(id, ccid, emailId, actor));
  }
}
