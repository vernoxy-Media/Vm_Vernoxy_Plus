import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../../auth/public-api';
import { EventsService } from '../../../websockets/public-api';
import { BoardSettingsValidationError } from '../../domain/entities/board-settings.entity';
import {
  GetBoardSettingsUseCase,
  UpdateBoardSettingsUseCase,
} from '../../application/use-cases/board-settings.use-cases';
import { UpdateBoardSettingsDto } from '../dto/board-settings.dto';

type AuthReq = Request & { user?: { emp_id: number } };

@ApiTags('Project Board Settings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('projects/:id/board-settings')
export class BoardSettingsController {
  constructor(
    private readonly getBoardSettings: GetBoardSettingsUseCase,
    private readonly updateBoardSettings: UpdateBoardSettingsUseCase,
    private readonly eventsService: EventsService,
  ) {}

  @Get()
  async get(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.getBoardSettings.execute({
      projectId: id,
      actorEmpId: req.user!.emp_id,
    });
  }

  @Put()
  async update(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateBoardSettingsDto,
  ) {
    let settings;
    try {
      settings = await this.updateBoardSettings.execute({
        projectId: id,
        actorEmpId: req.user!.emp_id,
        swimlane: dto.swimlane,
        wip_limits: dto.wip_limits,
        card_fields: dto.card_fields,
        quick_filters: dto.quick_filters,
      });
    } catch (err) {
      if (err instanceof BoardSettingsValidationError) {
        throw new BadRequestException(err.message);
      }
      throw err;
    }

    this.eventsService.emitToProject(id, 'project:board_settings_updated', {
      project_id: id,
      settings,
    });

    return settings;
  }
}
