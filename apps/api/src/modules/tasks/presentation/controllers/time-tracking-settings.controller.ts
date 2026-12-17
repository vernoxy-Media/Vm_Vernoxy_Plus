import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsNumber, Max, Min } from 'class-validator';
import { Request } from 'express';
import { ACCESS_POLICY_TOKEN, AccessPolicy, JwtAuthGuard } from '../../../auth/public-api';
import { EventsService } from '../../../websockets/public-api';
import {
  GetTimeTrackingSettingsHistoryUseCase,
  GetTimeTrackingSettingsUseCase,
  UpdateTimeTrackingSettingsUseCase,
} from '../../application/use-cases/manage-time-tracking-settings.use-case';
import { mapTaskErrorToHttp } from '../tasks-error.mapper';

export class UpdateTimeTrackingSettingsDto {
  @ApiProperty({ example: 8, description: 'Working hours per day (1..24 in 0.5h increments)' })
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(1)
  @Max(24)
  working_hours_per_day!: number;

  @ApiProperty({ example: 5, description: 'Working days per week (1..7)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(7)
  working_days_per_week!: number;
}

@ApiTags('Time Tracking Settings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('settings/time-tracking')
export class TimeTrackingSettingsController {
  constructor(
    @Inject(ACCESS_POLICY_TOKEN)
    private readonly accessPolicy: AccessPolicy,
    private readonly getSettingsUseCase: GetTimeTrackingSettingsUseCase,
    private readonly updateSettingsUseCase: UpdateTimeTrackingSettingsUseCase,
    private readonly getHistoryUseCase: GetTimeTrackingSettingsHistoryUseCase,
    private readonly eventsService: EventsService,
  ) {}

  private async assertAdmin(empId: number): Promise<void> {
    const ok = await this.accessPolicy.canManageOrganization(empId);
    if (!ok) {
      throw new ForbiddenException({
        type: 'about:blank',
        title: 'Forbidden',
        status: 403,
        code: 'FORBIDDEN',
        detail: 'Only Administrators can modify time tracking settings.',
      });
    }
  }

  @Get()
  @ApiOperation({ summary: 'Get workspace time tracking working-hours configuration' })
  @ApiResponse({ status: 200 })
  async getSettings() {
    try {
      return await this.getSettingsUseCase.execute();
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Patch()
  @ApiOperation({ summary: 'Update workspace time tracking working-hours configuration (Admin only)' })
  @ApiResponse({ status: 200 })
  async updateSettings(@Body() dto: UpdateTimeTrackingSettingsDto, @Req() req: Request) {
    try {
      const empId = req.user!.emp_id;
      await this.assertAdmin(empId);
      const updated = await this.updateSettingsUseCase.execute({
        working_hours_per_day: dto.working_hours_per_day,
        working_days_per_week: dto.working_days_per_week,
        actor_emp_id: empId,
      });
      this.eventsService.emitToBoard('settings:time_tracking_updated', updated);
      return updated;
    } catch (err) {
      if (err instanceof ForbiddenException) throw err;
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get('history')
  @ApiOperation({ summary: 'Get time tracking settings change log (Admin only)' })
  @ApiResponse({ status: 200 })
  async getHistory(@Req() req: Request) {
    try {
      await this.assertAdmin(req.user!.emp_id);
      return await this.getHistoryUseCase.execute();
    } catch (err) {
      if (err instanceof ForbiddenException) throw err;
      throw mapTaskErrorToHttp(err);
    }
  }
}
