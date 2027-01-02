import { Body, Controller, Get, HttpCode, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../auth/public-api';
import { AssistantService } from '../application/assistant.service';
import { AskAssistantDto, AssistantTopicsQueryDto } from './assistant.dto';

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
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Ask the assistant a question' })
  ask(@Req() req: Request, @Body() dto: AskAssistantDto) {
    return this.assistant.ask(req.user!, dto);
  }
}
