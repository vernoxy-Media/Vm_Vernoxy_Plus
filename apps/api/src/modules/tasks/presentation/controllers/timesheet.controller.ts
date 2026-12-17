import { Controller, Get, Inject, ParseIntPipe, Query, Req, Res, StreamableFile, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ACCESS_POLICY_TOKEN, AccessPolicy, JwtAuthGuard } from '../../../auth/public-api';
import { GetTimesheetUseCase } from '../../application/use-cases/get-timesheet.use-case';
import { timesheetXlsx } from '../timesheet-xlsx';
import { mapTaskErrorToHttp } from '../tasks-error.mapper';

@ApiTags('Time Tracking')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('time-tracking/timesheet')
export class TimesheetController {
  constructor(
    @Inject(ACCESS_POLICY_TOKEN) private readonly accessPolicy: AccessPolicy,
    private readonly getTimesheet: GetTimesheetUseCase,
  ) {}

  private async load(req: Request, weekStart?: string, employeeId?: number) {
    const empId = req.user!.emp_id;
    return this.getTimesheet.execute({
      viewerEmpId: empId,
      isAdmin: await this.accessPolicy.canManageTasks(empId),
      employeeId: employeeId ?? null,
      weekStart: weekStart ?? null,
    });
  }

  @Get()
  @ApiOperation({ summary: 'Weekly timesheet (own; PM: their project members on their projects; Admin: anyone)' })
  async get(
    @Req() req: Request,
    @Query('week_start') weekStart?: string,
    @Query('employee_id', new ParseIntPipe({ optional: true })) employeeId?: number,
  ) {
    try {
      return await this.load(req, weekStart, employeeId);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get('export')
  @ApiOperation({ summary: 'Weekly timesheet as an Excel file' })
  async export(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query('week_start') weekStart?: string,
    @Query('employee_id', new ParseIntPipe({ optional: true })) employeeId?: number,
  ) {
    try {
      const sheet = await this.load(req, weekStart, employeeId);
      const buffer = await timesheetXlsx(sheet);
      const who = sheet.employee_name.replace(/[^\w-]+/g, '-').slice(0, 30) || 'timesheet';
      res.set({
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="timesheet-${who}-${sheet.week_start}.xlsx"`,
      });
      return new StreamableFile(buffer);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }
}
