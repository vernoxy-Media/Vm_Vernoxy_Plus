import { Body, Controller, Get, HttpCode, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { createHash } from 'crypto';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../auth/public-api';
import { AssistantService } from '../application/assistant.service';
import { AskAssistantDto, AssistantTopicsQueryDto } from './assistant.dto';

/** A whole office shares one address, so questions are counted for each signed-in session, not for each address. */
export const bySession = (req: Record<string, any>): string =>
  req.headers?.authorization ? createHash('sha256').update(String(req.headers.authorization)).digest('hex') : String(req.ip);

@ApiTags('Assistant')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Get('topics')
  @ApiOperation({ summary: 'The ready questions this person can ask' })
  topics(@Req() req: Request, @Query() query: AssistantTopicsQueryDto) {
    return this.assistant.topics(req.user!.emp_id, query.lang ?? 'en');
  }

  /** Who is asking comes only from the session. */
  @Post('ask')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000, getTracker: bySession } })
  @ApiOperation({ summary: 'Ask the assistant a question' })
  ask(@Req() req: Request, @Body() dto: AskAssistantDto) {
    return this.assistant.ask(req.user!, dto);
  }
}
