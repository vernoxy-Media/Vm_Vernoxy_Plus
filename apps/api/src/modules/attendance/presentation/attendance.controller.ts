import { ReverseGeocoder } from '../infrastructure/geocoding/reverse-geocoder';
import { buildAnalyticsRecords, DEFAULT_SHIFT, empCodeOf, todayInIst } from '../domain/services/attendance-analytics';
import { TASK_TOKENS, TaskTimerUseCase } from '../../tasks/public-api';
import type { TaskRepositoryPort } from '../../tasks/public-api';
import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  ParseIntPipe,
  Header,
  HttpCode,
  HttpStatus,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiQuery,
  ApiParam,
  ApiBody,
} from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { AttachmentsService } from '../../attachments/public-api';
import { GetMyTeamUseCase } from '../application/use-cases/get-my-team.use-case';
import {
  REGULARIZATION_POLICY_KEY,
  checkPolicy,
  earliestAllowedDate,
  normalizePolicy,
  parsePolicy,
  planApprovalLevels,
  type RegularizationPolicy,
} from '../domain/services/regularization-policy';
import { MAX_PROOF_BYTES, detectProofType } from '../domain/services/regularization-proof';
import type { Request, Response } from 'express';
import { AttendanceDomainError } from '../domain/errors/attendance.errors';
import { istDate, parsePunch, validateRegularization } from '../domain/services/regularization-rules';
import { regularizationMessages, type RegularizationFacts } from '../domain/services/regularization-messages';
import { CreateNotificationUseCase } from '../../notifications/public-api';
import { JwtAuthGuard } from '../../auth/public-api';
import { AttendanceAdminGuard } from './guards/attendance-admin.guard';
import { CheckPlaceUseCase, type PlaceDecision, type PunchPlace } from '../application/use-cases/check-place.use-case';
import type { DayPlanRepository } from '../domain/ports/day-plan.repository.port';
import type { WorkRequestRepository } from '../domain/ports/work-request.repository.port';
import { checkFence } from '../domain/services/attendance-rules';
import { PunchInUseCase } from '../application/use-cases/punch-in.use-case';
import { SetWorkModeUseCase } from '../application/use-cases/set-work-mode.use-case';
import { ResumeWorkUseCase } from '../application/use-cases/resume-work.use-case';
import { PunchOutUseCase } from '../application/use-cases/punch-out.use-case';
import { StartBreakUseCase } from '../application/use-cases/start-break.use-case';
import { EndBreakUseCase } from '../application/use-cases/end-break.use-case';
import { GetTodayAttendanceUseCase } from '../application/use-cases/get-today-attendance.use-case';
import { GetDashboardUseCase } from '../application/use-cases/get-dashboard.use-case';
import { GetDayDetailUseCase } from '../application/use-cases/get-day-detail.use-case';
import { CreateCorrectionUseCase } from '../application/use-cases/create-correction.use-case';
import { ApproveCorrectionUseCase } from '../application/use-cases/approve-correction.use-case';
import { RejectCorrectionUseCase } from '../application/use-cases/reject-correction.use-case';
import { AdminUpsertDayUseCase } from '../application/use-cases/admin-upsert-day.use-case';
import { GetTeamAttendanceUseCase } from '../application/use-cases/get-team-attendance.use-case';
import { GetAttendanceReportUseCase } from '../application/use-cases/get-attendance-report.use-case';
import { AppSettingsRepository } from '../domain/ports/app-settings.repository.port';
import { AttendanceRepository } from '../domain/ports/attendance.repository.port';
import type { AttendanceCorrectionEntity } from '../domain/entities/attendance-correction.entity';
import type { PunchLocationRepository } from '../domain/ports/punch-location.repository.port';
import type { BirthdayRepository } from '../domain/ports/birthday.repository.port';
import { AttendanceNotFoundError } from '../domain/errors/attendance.errors';
import { ATTENDANCE_TOKENS } from '../domain/ports/tokens';
import { ACCESS_POLICY_TOKEN, AccessPolicy } from '../../auth/public-api';
import { Inject, Logger, Optional } from '@nestjs/common';
import { mapAttendanceErrorToHttp } from './attendance-error.mapper';
import {
  TodayAttendanceBlockDto,
  DashboardResponseDto,
  MonthBlockDto,
  DayDetailDto,
  CreateCorrectionDto,
  RejectCorrectionDto,
  AdminUpsertDayDto,
  TeamAttendanceQueryDto,
  StartBreakDto,
  CreateRegularizationDto,
  PunchInDto,
  WorkModeDto,
  RegularizationPolicyDto,
  ApproveRegularizationDto,
  RejectRegularizationDto,
  BulkApproveRegularizationDto,
  RegularizationQueryDto,
  PunchLocationDto,
  AttendanceReportsQueryDto,
} from './dto/attendance.dto';

const placeOf = (d?: { latitude?: number; longitude?: number; accuracy?: number }): PunchPlace | null =>
  d?.latitude != null && d.longitude != null ? { latitude: d.latitude, longitude: d.longitude, accuracyM: d.accuracy != null ? Math.round(d.accuracy) : null } : null;

@ApiTags('Attendance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('attendance')
export class AttendanceController {
  constructor(
    private readonly punchInUseCase: PunchInUseCase,
    private readonly setWorkModeUseCase: SetWorkModeUseCase,
    private readonly resumeWorkUseCase: ResumeWorkUseCase,
    private readonly punchOutUseCase: PunchOutUseCase,
    private readonly startBreakUseCase: StartBreakUseCase,
    private readonly endBreakUseCase: EndBreakUseCase,
    private readonly getTodayAttendanceUseCase: GetTodayAttendanceUseCase,
    private readonly getDashboardUseCase: GetDashboardUseCase,
    private readonly getDayDetailUseCase: GetDayDetailUseCase,
    private readonly createCorrectionUseCase: CreateCorrectionUseCase,
    private readonly approveCorrectionUseCase: ApproveCorrectionUseCase,
    private readonly rejectCorrectionUseCase: RejectCorrectionUseCase,
    private readonly adminUpsertDayUseCase: AdminUpsertDayUseCase,
    private readonly getTeamAttendanceUseCase: GetTeamAttendanceUseCase,
    private readonly getAttendanceReportUseCase: GetAttendanceReportUseCase,
    @Inject(ATTENDANCE_TOKENS.ATTENDANCE_REPOSITORY)
    private readonly attendanceRepo: AttendanceRepository,
    @Inject(ATTENDANCE_TOKENS.APP_SETTINGS_REPOSITORY)
    private readonly appSettingsRepo: AppSettingsRepository,
    @Inject(ATTENDANCE_TOKENS.PUNCH_LOCATION_REPOSITORY)
    private readonly punchLocations: PunchLocationRepository,
    @Inject(ACCESS_POLICY_TOKEN)
    private readonly accessPolicy: AccessPolicy,
    @Inject(ATTENDANCE_TOKENS.BIRTHDAY_REPOSITORY)
    private readonly birthdays: BirthdayRepository,
    private readonly geocoder: ReverseGeocoder,
    private readonly getMyTeamUseCase: GetMyTeamUseCase,
    private readonly attachments: AttachmentsService,
    private readonly checkPlace: CheckPlaceUseCase,
    @Inject(ATTENDANCE_TOKENS.WORK_REQUESTS)
    private readonly workRequests: WorkRequestRepository,
    @Inject(ATTENDANCE_TOKENS.DAY_PLANS)
    private readonly dayPlans: DayPlanRepository,
    @Optional() @Inject(TASK_TOKENS.TaskRepository)
    private readonly taskRepo?: TaskRepositoryPort,
    @Optional()
    private readonly notifications?: CreateNotificationUseCase,
    @Optional()
    private readonly taskTimers?: TaskTimerUseCase,
  ) {}

  private readonly logger = new Logger('AttendanceController');

  /** Sends the regularization notifications; they are best effort and never undo the request itself. */
  private async tellAbout(
    kind: 'requested' | 'approved' | 'rejected' | 'moved_to_hr',
    item: AttendanceCorrectionEntity,
    actor: { empId: number; name: string },
    reason?: string,
  ): Promise<void> {
    if (!this.notifications) return;
    try {
      const facts: RegularizationFacts = {
        requestId: item.requestId,
        employeeName: item.employeeName || 'An employee',
        workDate: item.workDate,
        requestType: item.requestType,
      };
      const send = (recipient: number, k: string, m: { title: string; body: string }) =>
        this.notifications!.execute({
          recipient_id: recipient,
          kind: k,
          title: m.title.slice(0, 150),
          body: m.body,
          entity_type: 'REGULARIZATION',
          entity_id: item.correctionId,
          created_by: actor.empId,
        });

      if (kind === 'requested' || kind === 'moved_to_hr') {
        // The manager whose turn it is; HR (the administrators) when no single person is named
        const next = item.approvals?.find((a) => a.action === 'pending')?.approverId;
        const approvers = (next ? [next] : await this.attendanceRepo.listAdminEmpIds()).filter((id) => id !== actor.empId && id !== item.empId);
        await Promise.allSettled(approvers.map((id) => send(id, 'attendance_regularization_requested', regularizationMessages.requested(facts))));
        // An administrator raised it for somebody else: that person is told too
        if (kind === 'moved_to_hr') {
          await send(item.empId, 'attendance_regularization_approved', regularizationMessages.movedToHr(actor.name, facts));
        } else if (item.empId !== actor.empId) {
          await send(item.empId, 'attendance_regularization_raised', regularizationMessages.raisedForYou(actor.name, facts));
        }
      } else if (item.empId !== actor.empId) {
        const m = kind === 'approved' ? regularizationMessages.approved(actor.name, facts) : regularizationMessages.rejected(actor.name, facts, reason || 'No reason given');
        await send(item.empId, `attendance_regularization_${kind}`, m);
      }
    } catch (err: any) {
      this.logger.warn(`Could not send the regularization notification: ${err?.message}`);
    }
  }

  /** Project BFD 3.4: Break and Clock-out pause the running task (it stays In Progress, timer stopped). */
  private async pauseRunningTask(empId: number, reason: string, kind: 'break' | 'punch_out') {
    try {
      // Jira/Tempo style: stop the clock at the break or clock-out and remember why, so the
      // person is offered a one-click resume when they come back.
      await this.taskTimers?.pauseForAttendance(empId, '', new Date(), kind);
      // Older timers that never recorded who started them.
      await this.taskRepo?.pauseRunningTasks(empId, reason);
    } catch (err: any) {
      this.logger.warn(`Could not pause the running task for emp #${empId}: ${err?.message}`);
    }
  }

  /** Whose attendance is being read: always your own, unless an administrator asks for somebody else's. */
  private async resolveTarget(req: Request, empIdParam?: string): Promise<number> {
    const me = req.user!.emp_id;
    if (!empIdParam) return me;
    const target = Number(empIdParam);
    if (!Number.isInteger(target) || target <= 0) throw new BadRequestException('Invalid emp_id');
    if (target === me) return me;
    await this.assertCanView(me, target);
    return target;
  }

  /** Attendance is private: the employee, their reporting manager and administrators. */
  private async assertCanView(me: number, target: number): Promise<void> {
    if (me === target || (await this.isAdmin(me)) || (await this.attendanceRepo.isReportingManager(me, target))) return;
    throw new ForbiddenException('Only the reporting manager or an administrator can view another employee\'s attendance');
  }

  private async getPolicy(): Promise<RegularizationPolicy> {
    return parsePolicy(await this.appSettingsRepo.getSetting(REGULARIZATION_POLICY_KEY));
  }

  /** Marks whether the person asking may decide the request now. */
  private withDecision(item: AttendanceCorrectionEntity, me: number, isAdmin: boolean): AttendanceCorrectionEntity {
    const next = item.approvals?.find((a) => a.action === 'pending');
    return {
      ...item,
      pendingWith: item.status === 'pending' ? next?.approverName ?? next?.levelName ?? 'HR' : null,
      canDecide: item.status === 'pending' && item.empId !== me && (isAdmin || (!!next?.approverId && next.approverId === me)),
    };
  }

  /** Approves and tells whoever has to know. */
  private async approveOne(req: Request, id: number, isAdmin: boolean, comment?: string): Promise<AttendanceCorrectionEntity> {
    const me = req.user!.emp_id;
    const item = await this.attendanceRepo.findCorrectionById(id);
    if (!item) throw new AttendanceNotFoundError(`Regularization #${id} not found`);
    const plan = (await this.dayPlans.load([item.empId], item.workDate, item.workDate)).plan(item.empId, item.workDate);
    const hours = { fullDayMinutes: plan.fullDayMinutes, halfDayMinutes: plan.halfDayMinutes, graceMinutes: plan.graceMinutes };
    const done = await this.attendanceRepo.approveRegularization(id, me, { comment, isAdmin, hours });
    void this.tellAbout(done.status === 'approved' ? 'approved' : 'moved_to_hr', done, this.actor(req));
    return this.withDecision(done, me, isAdmin);
  }

  /** The clock-in itself is already saved: a problem here is only logged. */
  private async rememberPlace(empId: number, kind: 'in' | 'out', d: PlaceDecision, at: PunchPlace | null): Promise<void> {
    try {
      await this.workRequests.saveFence(empId, istDate(new Date()), d.fence?.check ?? null, d.fence?.locationId ?? null);
      if (at) await this.punchLocations.save(empId, kind, at);
    } catch (err) {
      this.logger.warn(`Could not save where #${empId} clocked in: ${(err as Error)?.message}`);
    }
  }

  private actor(req: Request): { empId: number; name: string } {
    return { empId: req.user!.emp_id, name: (req.user as { name?: string }).name || 'Your approver' };
  }

  /** Only organization administrators may see or change other people's attendance. */
  private isAdmin(empId: number): Promise<boolean> {
    return this.accessPolicy.canManageOrganization(empId);
  }

  @Post(['check-in', 'me/punch-in'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Punch in for today' })
  @ApiBody({ type: PunchInDto, required: false })
  @ApiResponse({ status: 200, type: TodayAttendanceBlockDto })
  async punchIn(@Req() req: Request, @Body() dto?: PunchInDto): Promise<TodayAttendanceBlockDto> {
    try {
      const empId = req.user!.emp_id;
      const place = await this.checkPlace.execute(empId, istDate(new Date()), dto?.mode, placeOf(dto));
      const today = await this.punchInUseCase.execute(empId, undefined, place.mode);
      await this.rememberPlace(empId, 'in', place, placeOf(dto));
      return today;
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Put('me/work-mode')
  @ApiOperation({ summary: "Say where today's work is done from: office, home or another place" })
  async setWorkMode(@Req() req: Request, @Body() dto: WorkModeDto) {
    try {
      const empId = req.user!.emp_id;
      const place = await this.checkPlace.execute(empId, istDate(new Date()), dto.mode, placeOf(dto));
      const saved = await this.setWorkModeUseCase.execute(empId, place.mode);
      await this.rememberPlace(empId, 'in', place, null);
      return saved;
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Post('me/resume')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Carry on working after a clock-out today (the time since the clock-out is kept as a break)' })
  @ApiResponse({ status: 200, type: TodayAttendanceBlockDto })
  async resumeWork(@Req() req: Request): Promise<TodayAttendanceBlockDto> {
    try {
      return await this.resumeWorkUseCase.execute(req.user!.emp_id);
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Post(['check-out', 'me/punch-out'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Punch out for today' })
  @ApiResponse({ status: 200, type: TodayAttendanceBlockDto })
  async punchOut(@Req() req: Request): Promise<TodayAttendanceBlockDto> {
    try {
      const empId = req.user!.emp_id;
      const res = await this.punchOutUseCase.execute(empId);
      await this.pauseRunningTask(empId, 'Paused automatically at clock-out', 'punch_out');
      return res;
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  /** Everyone in the company can see whose birthday is today and who is next. Names only, never the birth year. */
  @Get('birthdays')
  @ApiOperation({ summary: 'Birthdays today and in the next days' })
  @ApiQuery({ name: 'days', required: false, example: 30 })
  async getBirthdays(@Query('days') daysParam?: string) {
    const n = Number(daysParam);
    const days = Number.isInteger(n) && n >= 0 ? Math.min(n, 90) : 30;
    return this.birthdays.findUpcoming(days);
  }

  @Get('geocode')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @ApiOperation({ summary: 'A readable address for a coordinate (Google when a key is set, OpenStreetMap otherwise)' })
  @ApiQuery({ name: 'lat', required: true, type: Number })
  @ApiQuery({ name: 'lng', required: true, type: Number })
  async geocode(@Query('lat') lat?: string, @Query('lng') lng?: string) {
    const latitude = Number(lat);
    const longitude = Number(lng);
    if (!lat || !lng || !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      throw new BadRequestException('Give lat and lng as numbers: lat between -90 and 90, lng between -180 and 180.');
    }
    return this.geocoder.lookup(latitude, longitude);
  }

  @Post('me/punch-location')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiOperation({ summary: 'Remember where today\'s clock-in / clock-out happened' })
  async savePunchLocation(@Req() req: Request, @Body() body: PunchLocationDto): Promise<void> {
    const empId = req.user!.emp_id;
    const at = placeOf(body)!;
    await this.punchLocations.save(empId, body.kind, at);
    if (body.kind !== 'in') return;
    // Signing in clocks a person in before the browser knows the place: it is compared to the offices here
    const today = istDate(new Date());
    const [rules, offices, day] = await Promise.all([this.workRequests.getRules(), this.workRequests.offices(), this.attendanceRepo.findDayByEmpAndDate(empId, today)]);
    if (rules.geofence === 'off' || !offices.length || !day || (day.checkInMode ?? 'Web') !== 'Web') return;
    const fence = checkFence(at, offices);
    await this.workRequests.saveFence(empId, today, fence.check, fence.locationId);
  }

  @Post(['break/start', 'me/break'])
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiOperation({ summary: 'Start a break' })
  @ApiResponse({ status: 200, type: TodayAttendanceBlockDto })
  async startBreak(
    @Req() req: Request,
    @Body() dto?: StartBreakDto,
  ): Promise<TodayAttendanceBlockDto> {
    try {
      const empId = req.user!.emp_id;
      const res = await this.startBreakUseCase.execute(empId, dto?.break_type, dto?.reason);
      await this.pauseRunningTask(empId, 'Paused automatically for a break', 'break');
      return res;
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Post(['break/end', 'me/resume'])
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiOperation({ summary: 'End a break (resume working)' })
  @ApiResponse({ status: 200, type: TodayAttendanceBlockDto })
  async endBreak(@Req() req: Request): Promise<TodayAttendanceBlockDto> {
    try {
      const empId = req.user!.emp_id;
      return await this.endBreakUseCase.execute(empId);
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Get('today')
  @ApiOperation({ summary: 'Get current employee attendance status for today' })
  @ApiResponse({ status: 200, type: TodayAttendanceBlockDto })
  async getToday(@Req() req: Request): Promise<TodayAttendanceBlockDto> {
    try {
      const empId = req.user!.emp_id;
      return await this.getTodayAttendanceUseCase.execute(empId);
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Get('me/dashboard')
  @ApiOperation({ summary: 'Get full attendance dashboard for current employee and month' })
  @ApiQuery({ name: 'month', required: false, example: '2026-10' })
  @ApiQuery({ name: 'emp_id', required: false, description: 'Administrators only: view this employee instead of yourself' })
  @ApiResponse({ status: 200, type: DashboardResponseDto })
  async getDashboard(
    @Req() req: Request,
    @Query('month') month?: string,
    @Query('emp_id') empIdParam?: string,
  ): Promise<DashboardResponseDto> {
    try {
      const empId = await this.resolveTarget(req, empIdParam);
      const dashboard = await this.getDashboardUseCase.execute(empId, month);
      const days = dashboard.month.days;
      if (days.length > 0) {
        const places = await this.punchLocations
          .findRange(empId, days[0].date, days[days.length - 1].date)
          .catch(() => null);
        for (const d of days) {
          const p = places?.get(d.date);
          if (p) d.punch_location = { in: p.in ?? null, out: p.out ?? null };
        }
      }
      return dashboard;
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Get('employees/:id/dashboard')
  @ApiOperation({ summary: 'Get full attendance dashboard for a specific employee and month' })
  @ApiParam({ name: 'id', type: Number })
  @ApiQuery({ name: 'month', required: false, example: '2026-10' })
  @ApiResponse({ status: 200, type: DashboardResponseDto })
  async getEmployeeDashboard(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Query('month') month?: string,
  ): Promise<DashboardResponseDto> {
    try {
      await this.assertCanView(req.user!.emp_id, id);
      return await this.getDashboardUseCase.execute(id, month);
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Get('me')
  @ApiOperation({ summary: 'Get month attendance data for current employee' })
  @ApiQuery({ name: 'month', required: false, example: '2026-10' })
  @ApiResponse({ status: 200, type: MonthBlockDto })
  async getMe(
    @Req() req: Request,
    @Query('month') month?: string,
  ): Promise<MonthBlockDto> {
    try {
      const empId = req.user!.emp_id;
      const dashboard = await this.getDashboardUseCase.execute(empId, month);
      return dashboard.month;
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Get('me/days/:date')
  @ApiOperation({ summary: 'Get attendance day details by date' })
  @ApiParam({ name: 'date', type: String, description: 'Date in YYYY-MM-DD format', required: true })
  @ApiResponse({ status: 200, type: DayDetailDto })
  async getDayDetail(
    @Req() req: Request,
    @Param('date') date: string,
    @Query('emp_id') empIdParam?: string,
  ): Promise<DayDetailDto> {
    try {
      const empId = await this.resolveTarget(req, empIdParam);
      return await this.getDayDetailUseCase.execute(empId, date);
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Get('employees/:id/days/:date')
  @ApiOperation({ summary: 'Get attendance day details by date for a specific employee' })
  @ApiParam({ name: 'id', type: Number, description: 'Employee ID' })
  @ApiParam({ name: 'date', type: String, description: 'Date in YYYY-MM-DD format', required: true })
  @ApiResponse({ status: 200, type: DayDetailDto })
  async getEmployeeDayDetail(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('date') date: string,
  ): Promise<DayDetailDto> {
    try {
      await this.assertCanView(req.user!.emp_id, id);
      return await this.getDayDetailUseCase.execute(id, date);
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Post('corrections')
  @ApiOperation({ summary: 'Request attendance correction' })
  @ApiBody({ type: CreateCorrectionDto })
  @ApiResponse({ status: 201 })
  async createCorrection(
    @Req() req: Request,
    @Body() dto: CreateCorrectionDto,
  ) {
    try {
      const empId = req.user!.emp_id;
      return await this.createCorrectionUseCase.execute({
        empId,
        workDate: dto.work_date,
        requestedCheckInAt: new Date(dto.requested_check_in_at),
        requestedCheckOutAt: new Date(dto.requested_check_out_at),
        requestedBreakMinutes: dto.requested_break_minutes ?? 0,
        reason: dto.reason,
      });
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Post('corrections/:id/approve')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Approve attendance correction' })
  @ApiParam({ name: 'id', type: Number, description: 'Correction ID', required: true })
  @ApiResponse({ status: 200 })
  async approveCorrection(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
  ) {
    try {
      const adminId = req.user!.emp_id;
      return await this.approveCorrectionUseCase.execute(id, adminId);
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Post('corrections/:id/reject')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Reject attendance correction' })
  @ApiParam({ name: 'id', type: Number, description: 'Correction ID', required: true })
  @ApiBody({ type: RejectCorrectionDto })
  @ApiResponse({ status: 200 })
  async rejectCorrection(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RejectCorrectionDto,
  ) {
    try {
      const adminId = req.user!.emp_id;
      return await this.rejectCorrectionUseCase.execute(id, adminId, dto.rejection_reason);
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  // --- REGULARIZATION WORKFLOW ENDPOINTS ---

  @Get('regularizations')
  @ApiOperation({ summary: 'List attendance regularization requests' })
  async listRegularizations(@Req() req: Request, @Query() query: RegularizationQueryDto) {
    try {
      const viewerEmpId = req.user!.emp_id;
      const isManagerOrAdmin = await this.isAdmin(viewerEmpId);

      const wanted = Number(query.emp_id);
      const wantsOne = Number.isInteger(wanted) && wanted > 0 && wanted !== viewerEmpId;
      if (wantsOne) await this.assertCanView(viewerEmpId, wanted);
      const others = !wantsOne && query.scope !== 'me';
      // Without being an administrator, "team" means the requests this person approves
      const asApprover = others && !isManagerOrAdmin && query.scope === 'team';

      return await this.attendanceRepo.listRegularizations({
        empId: wantsOne ? wanted : others && (isManagerOrAdmin || asApprover) ? undefined : viewerEmpId,
        approverEmpId: asApprover ? viewerEmpId : undefined,
        status: query.status,
        tab: query.tab,
        departmentId: query.department_id ? Number(query.department_id) : undefined,
        requestType: query.request_type,
        fromDate: query.from_date,
        toDate: query.to_date,
        search: query.search,
        isManagerOrAdmin,
        viewerEmpId,
      });
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Get('my-team')
  @ApiOperation({ summary: "The caller's direct reports today, their 30-day averages and the requests waiting for the caller" })
  async getMyTeam(@Req() req: Request) {
    const me = req.user!.emp_id;
    return this.getMyTeamUseCase.execute(me, await this.isAdmin(me));
  }

  @Get('regularizations/policy')
  @ApiOperation({ summary: 'The regularization policy and what is left of the monthly limit' })
  @ApiQuery({ name: 'date', required: false, example: '2026-11-14', description: 'The month to count; today when left out' })
  async getRegularizationPolicy(@Req() req: Request, @Query('date') date?: string) {
    const policy = await this.getPolicy();
    const now = new Date();
    const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) ? date : istDate(now);
    const used = await this.attendanceRepo.countOwnRegularizations(req.user!.emp_id, day);
    return {
      policy,
      used,
      remaining: policy.monthly_limit ? Math.max(0, policy.monthly_limit - used) : null,
      earliest_date: earliestAllowedDate(policy, now),
    };
  }

  @Put('settings/regularization-policy')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Change the regularization policy' })
  async saveRegularizationPolicy(@Req() req: Request, @Body() dto: RegularizationPolicyDto) {
    const policy = normalizePolicy(dto);
    await this.appSettingsRepo.setSetting(REGULARIZATION_POLICY_KEY, JSON.stringify(policy), req.user!.emp_id);
    return policy;
  }

  @Post('regularizations')
  @ApiOperation({ summary: 'Create attendance regularization request (JSON, or multipart/form-data with a "file" as proof)' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_PROOF_BYTES, files: 1 } }))
  async createRegularization(
    @Req() req: Request,
    @Body() dto: CreateRegularizationDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    try {
      const viewerEmpId = req.user!.emp_id;
      const wanted = Number(dto.emp_id) || viewerEmpId;
      if (wanted !== viewerEmpId && !(await this.isAdmin(viewerEmpId))) {
        throw new ForbiddenException('Only an administrator can raise a regularization for somebody else.');
      }
      const targetEmpId = wanted;
      const forSelf = targetEmpId === viewerEmpId;
      const proof = file ? detectProofType(file.buffer) : null;
      if (file && !proof) throw new AttendanceDomainError('INVALID_FILE', 'The proof must be a JPG, PNG, WebP or PDF file.', 422);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dto.work_date) || Number.isNaN(Date.parse(dto.work_date))) {
        throw new AttendanceDomainError('INVALID_DATE', 'Please choose a valid attendance date.', 400);
      }

      // A bare "09:30" is Indian time; a full date-time is taken as it is (see regularization-rules)
      const requestedCheckInAt = parsePunch(dto.requested_check_in_at, dto.work_date);
      const requestedCheckOutAt = parsePunch(dto.requested_check_out_at, dto.work_date);
      // What is on record comes from the database, never from the browser
      const [day, leave, closed, policy, managerId] = await Promise.all([
        this.attendanceRepo.findDayByEmpAndDate(targetEmpId, dto.work_date),
        this.attendanceRepo.findLeaveForDate?.(targetEmpId, dto.work_date),
        this.attendanceRepo.findClosedPayrollMonth(dto.work_date),
        this.getPolicy(),
        this.attendanceRepo.findActiveManagerId(targetEmpId),
      ]);
      const currentCheckInAt = day?.checkInAt ?? null;
      const currentCheckOutAt = day?.checkOutAt ?? null;
      if (leave?.approved?.day_part === 'FULL_DAY') {
        throw new AttendanceDomainError('ON_LEAVE', `This day is approved leave (${leave.approved.leave_type_name}). Cancel the leave first.`, 409);
      }
      if (closed) {
        throw new AttendanceDomainError('PAYROLL_LOCKED', `Payroll for ${closed} is locked, so this day can no longer be regularized.`, 409);
      }

      const problem = validateRegularization({
        workDate: dto.work_date,
        requestType: dto.request_type,
        currentCheckIn: currentCheckInAt,
        currentCheckOut: currentCheckOutAt,
        requestedCheckIn: requestedCheckInAt,
        requestedCheckOut: requestedCheckOutAt,
      });
      if (problem) throw new AttendanceDomainError(problem.code, problem.message, 400);

      const created = await this.attendanceRepo.createRegularization({
        empId: targetEmpId,
        workDate: dto.work_date,
        requestType: dto.request_type,
        currentCheckInAt,
        currentCheckOutAt,
        requestedCheckInAt,
        requestedCheckOutAt,
        reason: dto.reason,
        remarks: dto.remarks?.trim() || '',
        attachmentName: file ? file.originalname.slice(0, 255) : null,
        createdBy: viewerEmpId,
        levels: planApprovalLevels(policy.approval_flow, managerId),
        // The limits are for employees; HR can always help with an older day
        checkLimits: forSelf
          ? (usedThisMonth) => checkPolicy(policy, { workDate: dto.work_date, usedThisMonth, hasNote: Boolean(dto.remarks?.trim()), hasAttachment: Boolean(file) })
          : undefined,
      });

      let saved = created;
      if (file && proof) {
        try {
          const uploaded = await this.attachments.uploadAttachment('attendance_regularization', created.correctionId, { ...file, mimetype: proof }, viewerEmpId);
          await this.attendanceRepo.setRegularizationAttachment(created.correctionId, `/api/v1/attachments/${uploaded.attachment_id}/download`);
          saved = (await this.attendanceRepo.findCorrectionById(created.correctionId)) ?? created;
        } catch (err: any) {
          // A request without its proof would mislead the approver, so it is taken back and can be sent again
          this.logger.error(`Could not save the proof of ${created.requestId}: ${err?.message}`);
          await this.attendanceRepo.cancelRegularization(created.correctionId, targetEmpId);
          throw new AttendanceDomainError('UPLOAD_FAILED', 'The file could not be saved, so the request was not sent. Please try again.', 502);
        }
      }
      void this.tellAbout('requested', saved, this.actor(req));
      // Filing for somebody else is only open to administrators
      return this.withDecision(saved, viewerEmpId, !forSelf);
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Get('regularizations/:id')
  @ApiOperation({ summary: 'Get regularization request detail' })
  async getRegularizationDetail(@Req() req: Request, @Param('id', ParseIntPipe) id: number) {
    try {
      const me = req.user!.emp_id;
      const [item, isAdmin] = await Promise.all([this.attendanceRepo.findCorrectionById(id), this.isAdmin(me)]);
      // someone else's request is reported as missing rather than forbidden
      const mayRead = item && (item.empId === me || isAdmin || item.approvals?.some((a) => a.approverId === me) || (await this.attendanceRepo.isReportingManager(me, item.empId)));
      if (!item || !mayRead) {
        throw new AttendanceNotFoundError(`Regularization #${id} not found`);
      }
      return this.withDecision(item, me, isAdmin);
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Post('regularizations/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel regularization request' })
  async cancelRegularization(@Req() req: Request, @Param('id', ParseIntPipe) id: number) {
    try {
      const empId = req.user!.emp_id;
      return await this.attendanceRepo.cancelRegularization(id, empId);
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  // Managers decide too, so there is no administrator guard here: the repository checks whose turn it is.
  @Post('regularizations/:id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve a regularization request (the approver whose turn it is, or an administrator)' })
  async approveRegularization(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ApproveRegularizationDto,
  ) {
    try {
      return await this.approveOne(req, id, await this.isAdmin(req.user!.emp_id), dto.comment);
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Post('regularizations/:id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject a regularization request (the approver whose turn it is, or an administrator)' })
  async rejectRegularization(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RejectRegularizationDto,
  ) {
    try {
      const me = req.user!.emp_id;
      const isAdmin = await this.isAdmin(me);
      const done = await this.attendanceRepo.rejectRegularization(id, me, { comment: dto.comment, isAdmin });
      void this.tellAbout('rejected', done, this.actor(req), dto.comment);
      return this.withDecision(done, me, isAdmin);
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Post('regularizations/bulk-approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve several requests; each one that could not be approved comes back with the reason' })
  async bulkApproveRegularizations(@Req() req: Request, @Body() dto: BulkApproveRegularizationDto) {
    const isAdmin = await this.isAdmin(req.user!.emp_id);
    const failed: Array<{ id: number; reason: string }> = [];
    let successCount = 0;
    for (const id of [...new Set(dto.ids)]) {
      try {
        await this.approveOne(req, id, isAdmin);
        successCount++;
      } catch (err) {
        if (!(err instanceof AttendanceDomainError)) this.logger.error(`Bulk approval of #${id} failed: ${(err as Error)?.message}`);
        failed.push({ id, reason: err instanceof AttendanceDomainError ? err.message : 'Something went wrong. Please try this one again.' });
      }
    }
    return { successCount, failedCount: failed.length, failed };
  }

  @Put('employees/:id/:date')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Admin edit attendance day' })
  @ApiParam({ name: 'id', type: Number, description: 'Employee ID', required: true })
  @ApiParam({ name: 'date', type: String, description: 'Date in YYYY-MM-DD format', required: true })
  @ApiBody({ type: AdminUpsertDayDto })
  @ApiResponse({ status: 200 })
  async adminUpsertDay(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('date') date: string,
    @Body() dto: AdminUpsertDayDto,
  ) {
    try {
      const adminId = req.user!.emp_id;
      if (id === adminId) throw new ForbiddenException('You cannot change your own attendance.');
      const [closed, leave] = await Promise.all([this.attendanceRepo.findClosedPayrollMonth(date), this.attendanceRepo.findLeaveForDate?.(id, date)]);
      if (closed) throw new AttendanceDomainError('PAYROLL_LOCKED', `Payroll for ${closed} is locked, so this day can no longer change.`, 409);
      if (leave?.approved?.day_part === 'FULL_DAY') throw new AttendanceDomainError('ON_LEAVE', 'This day is approved leave. Cancel the leave first.', 409);
      return await this.adminUpsertDayUseCase.execute({
        empId: id,
        workDate: date,
        checkInAt: new Date(dto.check_in_at),
        checkOutAt: new Date(dto.check_out_at),
        breakMinutes: dto.break_minutes ?? 0,
        adminId,
        note: dto.note,
      });
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Get('register')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Get daily attendance register for all employees' })
  @ApiResponse({ status: 200 })
  async getRegister(
    @Query('date') date?: string,
    @Query('departmentId') departmentId?: string,
    @Query('shiftId') shiftId?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    try {
      return await this.attendanceRepo.getAttendanceRegister({
        date,
        departmentId: departmentId ? Number(departmentId) : undefined,
        shiftId: shiftId ? Number(shiftId) : undefined,
        status,
        search,
      });
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Get('analytics')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Attendance Analytics dashboard data for a date range (administrators)' })
  @ApiQuery({ name: 'from', required: true, type: String, example: '2026-11-01' })
  @ApiQuery({ name: 'to', required: true, type: String, example: '2026-11-30' })
  @ApiResponse({ status: 200 })
  async getAnalytics(@Query('from') from?: string, @Query('to') to?: string) {
    const iso = /^\d{4}-\d{2}-\d{2}$/;
    if (!from || !to || !iso.test(from) || !iso.test(to) || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) {
      throw new BadRequestException('Give a from and a to date as YYYY-MM-DD.');
    }
    if (from > to) throw new BadRequestException('The from date cannot be after the to date.');
    if ((Date.parse(to) - Date.parse(from)) / 86_400_000 > 366) throw new BadRequestException('Choose a range of at most one year.');
    try {
      const [source, settings] = await Promise.all([
        this.attendanceRepo.getAnalyticsSource(from, to),
        this.appSettingsRepo.getAttendanceSettings(),
      ]);
      const look = await this.dayPlans.load(source.employees.map((e) => e.emp_id), from, to);
      const fullHours = new Map(settings.shifts.map((s) => [s.shift_id, Number(s.full_day_hours)]));
      const records = buildAnalyticsRecords({
        planOf: (empId, date) => {
          const p = look.plan(empId, date);
          return {
            isOff: p.isOff,
            excusedLate: p.excusedLate,
            excusedEarly: p.excusedEarly,
            shift: {
              start_min: p.shift.start,
              end_min: p.shift.end,
              late_grace: p.shift.lateGrace,
              early_grace: p.shift.earlyGrace,
              full_day_hours: fullHours.get(p.shift.shiftId ?? -1) ?? p.shiftFullMinutes / 60,
              break_minutes: p.shift.breakMinutes,
            },
          };
        },
        employees: source.employees,
        days: source.days,
        leaves: source.leaves,
        workingDays: settings.working_days,
        holidays: settings.holidays.map((h) => h.date),
        from,
        to,
        today: todayInIst(),
        defaultShift: source.defaultShift ?? DEFAULT_SHIFT,
      });
      const byId = new Map(source.employees.map((e) => [e.emp_id, e]));
      return {
        from,
        to,
        records,
        employees: source.employees.map((e) => ({ id: e.emp_id, name: e.name, empCode: empCodeOf(e.emp_id), department: e.department, designation: e.designation })),
        regularizations: source.regularizations.map((r) => ({
          ...r,
          employeeName: byId.get(r.empId)?.name ?? `Employee ${r.empId}`,
          department: byId.get(r.empId)?.department ?? 'Unassigned',
          designation: byId.get(r.empId)?.designation ?? 'Staff',
        })),
      };
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Get('team')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Get team attendance records' })
  @ApiResponse({ status: 200 })
  async getTeam(@Query() query: TeamAttendanceQueryDto) {
    try {
      return await this.getTeamAttendanceUseCase.execute(query);
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  @Get('report/csv')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Export monthly attendance report as CSV' })
  @Header('Content-Type', 'text/csv')
  @Header('Content-Disposition', 'attachment; filename="attendance-report.csv"')
  async getReport(
    @Query('month') month: string,
    @Res() res: Response,
  ) {
    try {
      const csv = await this.getAttendanceReportUseCase.execute(month);
      res.send(csv);
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  // ----------------------------------------------------
  // ATTENDANCE REPORTS ENDPOINT
  // ----------------------------------------------------

  @Get('reports')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Get attendance reports (Daily, Monthly Summary, Employee-wise, Department-wise, Late & Early Exit, Regularization)' })
  @ApiQuery({ name: 'reportType', required: false, enum: ['daily', 'monthly_summary', 'employee', 'department', 'late_early', 'regularization'] })
  @ApiQuery({ name: 'fromDate', required: false, type: String })
  @ApiQuery({ name: 'toDate', required: false, type: String })
  @ApiQuery({ name: 'departmentId', required: false, type: String })
  @ApiQuery({ name: 'employeeId', required: false, type: Number })
  @ApiQuery({ name: 'shiftId', required: false, type: Number })
  @ApiQuery({ name: 'status', required: false, type: String })
  async getAttendanceReports(@Query() query: AttendanceReportsQueryDto) {
    try {
      return await this.attendanceRepo.getAttendanceReports({
        reportType: query.reportType || 'daily',
        fromDate: query.fromDate || todayInIst(),
        toDate: query.toDate || query.fromDate || todayInIst(),
        departmentId: query.departmentId,
        employeeId: query.employeeId ? Number(query.employeeId) : undefined,
        shiftId: query.shiftId ? Number(query.shiftId) : undefined,
        status: query.status,
      });
    } catch (err) {
      throw mapAttendanceErrorToHttp(err);
    }
  }

  // ----------------------------------------------------
  // ATTENDANCE SETTINGS ENDPOINTS
  // ----------------------------------------------------

  @Get('settings')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Get organizational attendance settings' })
  async getSettings() {
    return await this.appSettingsRepo.getAttendanceSettings();
  }

  @Put('settings/working-days')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Update working and work off days' })
  async updateWorkingDays(@Req() req: Request, @Body() body: { working_days: number[] }) {
    const days = body?.working_days;
    // 0 = Sunday ... 6 = Saturday. At least one working day, no repeats, nothing outside the week.
    if (!Array.isArray(days) || days.length === 0 || days.length > 7 || days.some((d) => !Number.isInteger(d) || d < 0 || d > 6) || new Set(days).size !== days.length) {
      throw new BadRequestException('Select at least one working day. Days must be numbers from 0 (Sunday) to 6 (Saturday), each only once.');
    }
    await this.appSettingsRepo.saveWorkingDays([...days].sort((a, b) => a - b), req.user!.emp_id);
    return await this.appSettingsRepo.getAttendanceSettings();
  }

  @Post('settings/holidays')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Add a new company holiday' })
  async addHoliday(@Req() req: Request, @Body() body: { date: string; name: string; type?: string }) {
    const holiday = await this.appSettingsRepo.addHoliday(body, req.user!.emp_id);
    return holiday;
  }

  @Delete('settings/holidays/:id')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Delete a company holiday' })
  async deleteHoliday(@Req() req: Request, @Param('id') id: string) {
    await this.appSettingsRepo.deleteHoliday(id, req.user!.emp_id);
    return { success: true };
  }

  @Put('settings/working-hours/default')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Update default full day and half day working hours' })
  async updateDefaultHours(
    @Req() req: Request,
    @Body() body: { full_day_hours: number; half_day_hours: number; grace_minutes?: number },
  ) {
    await this.appSettingsRepo.saveDefaultWorkingHours(body, req.user!.emp_id);
    return await this.appSettingsRepo.getAttendanceSettings();
  }

  @Put('settings/working-hours/employee/:id')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Update or reset employee-specific working hours' })
  async updateEmployeeHours(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: {
      full_day_hours?: number;
      half_day_hours?: number;
      start_time?: string;
      end_time?: string;
      reset_to_default?: boolean;
    },
  ) {
    if (body.reset_to_default) {
      await this.appSettingsRepo.saveEmployeeWorkingHours(id, null, req.user!.emp_id);
    } else {
      await this.appSettingsRepo.saveEmployeeWorkingHours(
        id,
        {
          full_day_hours: body.full_day_hours ?? 8,
          half_day_hours: body.half_day_hours ?? (body.full_day_hours ? body.full_day_hours / 2 : 4),
          start_time: body.start_time,
          end_time: body.end_time,
        },
        req.user!.emp_id,
      );
    }
    return await this.appSettingsRepo.getAttendanceSettings();
  }

  // ----------------------------------------------------
  // SHIFT MANAGEMENT ENDPOINTS
  // ----------------------------------------------------

  @Get('settings/shifts')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Get all attendance shifts' })
  async getShifts() {
    return await this.appSettingsRepo.getShifts();
  }

  @Post('settings/shifts')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Create a new attendance shift' })
  async createShift(@Req() req: Request, @Body() body: any) {
    const shift = await this.appSettingsRepo.createShift(body, req.user!.emp_id);
    return shift;
  }

  @Patch('settings/shifts/:id')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Update an attendance shift' })
  async updateShift(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
  ) {
    const shift = await this.appSettingsRepo.updateShift(id, body, req.user!.emp_id);
    return shift;
  }

  @Post('settings/shifts/:id/set-default')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Set a shift as the company default shift' })
  async setDefaultShift(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const shift = await this.appSettingsRepo.setDefaultShift(id, req.user!.emp_id);
    return shift;
  }

  @Delete('settings/shifts/:id')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Delete an attendance shift' })
  async deleteShift(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
  ) {
    await this.appSettingsRepo.deleteShift(id, req.user!.emp_id);
    return { success: true };
  }

  // ----------------------------------------------------
  // ATTENDANCE STATUS ENDPOINTS
  // ----------------------------------------------------

  @Get('settings/statuses')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Get all attendance statuses' })
  async getStatuses() {
    return await this.appSettingsRepo.getStatuses();
  }

  @Post('settings/statuses')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Create a custom attendance status' })
  async createStatus(@Req() req: Request, @Body() body: any) {
    const status = await this.appSettingsRepo.createStatus(body, req.user!.emp_id);
    return status;
  }

  @Patch('settings/statuses/:id')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Update an attendance status' })
  async updateStatus(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
  ) {
    const status = await this.appSettingsRepo.updateStatus(id, body, req.user!.emp_id);
    return status;
  }

  @Delete('settings/statuses/:id')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Delete a custom attendance status' })
  async deleteStatus(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
  ) {
    await this.appSettingsRepo.deleteStatus(id, req.user!.emp_id);
    return { success: true };
  }

  // ----------------------------------------------------
  // EMPLOYEE SHIFT ASSIGNMENT ENDPOINTS
  // ----------------------------------------------------

  @Get('settings/shifts/assignments')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Get employee shift assignments' })
  async getShiftAssignments() {
    return await this.appSettingsRepo.getEmployeeShiftAssignments();
  }

  @Put('settings/shifts/assignments/:empId')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Assign a shift to an employee' })
  async assignShift(
    @Req() req: Request,
    @Param('empId', ParseIntPipe) empId: number,
    @Body() body: { shift_id: number | null },
  ) {
    await this.appSettingsRepo.assignEmployeeShift(empId, body.shift_id ?? null, req.user!.emp_id);
    return await this.appSettingsRepo.getAttendanceSettings();
  }
}

