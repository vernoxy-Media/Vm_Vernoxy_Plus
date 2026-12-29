import { Body, Controller, ForbiddenException, Get, HttpCode, HttpStatus, Inject, Logger, Optional, Param, ParseIntPipe, Post, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ACCESS_POLICY_TOKEN, AccessPolicy, JwtAuthGuard } from '../../auth/public-api';
import { CreateNotificationUseCase } from '../../notifications/public-api';
import { AttendanceDomainError, AttendanceNotFoundError } from '../domain/errors/attendance.errors';
import type { AttendanceRepository } from '../domain/ports/attendance.repository.port';
import { ATTENDANCE_TOKENS } from '../domain/ports/tokens';
import type { WorkRequest, WorkRequestRepository } from '../domain/ports/work-request.repository.port';
import { addDays } from '../domain/services/day-plan';
import { istDate } from '../domain/services/regularization-rules';
import { requestMessages } from '../domain/services/reminder-messages';
import { AttendanceErrorInterceptor } from './attendance-error.interceptor';
import { BulkWorkRequestDto, CreateWorkRequestDto, DecideWorkRequestDto, WorkRequestQueryDto } from './dto/work-request.dto';

/** Work from home, remote work, on duty, partial day and overtime: asked by an employee, decided by the manager and HR. */
@ApiTags('Attendance requests')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@UseInterceptors(AttendanceErrorInterceptor)
@Controller('attendance/requests')
export class AttendanceRequestsController {
  private readonly logger = new Logger(AttendanceRequestsController.name);

  constructor(
    @Inject(ATTENDANCE_TOKENS.WORK_REQUESTS) private readonly requests: WorkRequestRepository,
    @Inject(ATTENDANCE_TOKENS.ATTENDANCE_REPOSITORY) private readonly attendance: AttendanceRepository,
    @Inject(ACCESS_POLICY_TOKEN) private readonly access: AccessPolicy,
    @Optional() private readonly notifications?: CreateNotificationUseCase,
  ) {}

  private view(r: WorkRequest, me: number, isAdmin: boolean) {
    const next = r.status === 'pending' ? r.steps.find((s) => s.action === 'pending') : undefined;
    const today = istDate(new Date());
    return {
      ...r,
      can_decide: r.status === 'pending' && r.emp_id !== me && (isAdmin || (!!next?.approver_id && next.approver_id === me)),
      can_cancel: r.emp_id === me && (r.status === 'pending' || (r.status === 'approved' && r.from_date > today)),
    };
  }

  /** Best effort: a notification that fails never undoes the request. */
  private async tell(r: WorkRequest, what: 'submitted' | 'moved' | 'approved' | 'rejected', req: Request): Promise<void> {
    if (!this.notifications) return;
    const actor = req.user!.emp_id;
    const by = (req.user as { name?: string }).name || 'Your approver';
    const send = (to: number, kind: string, m: { title: string; body: string }) =>
      this.notifications!.execute({
        recipient_id: to, kind, title: m.title.slice(0, 150), body: m.body.slice(0, 300), entity_type: 'ATTENDANCE_REQUEST', entity_id: r.request_id, created_by: actor,
      });
    try {
      if (what === 'submitted' || what === 'moved') {
        const next = r.steps.find((s) => s.action === 'pending')?.approver_id;
        const approvers = (next ? [next] : await this.attendance.listAdminEmpIds()).filter((id) => id !== actor && id !== r.emp_id);
        await Promise.allSettled(approvers.map((id) => send(id, 'attendance_request_submitted', requestMessages.submitted(r))));
      }
      if (r.emp_id === actor) return;
      if (what === 'submitted') await send(r.emp_id, 'attendance_request_raised', requestMessages.raisedForYou(by, r));
      if (what === 'moved') await send(r.emp_id, 'attendance_request_moved', requestMessages.movedOn(by, r));
      if (what === 'approved') await send(r.emp_id, 'attendance_request_approved', requestMessages.approved(by, r));
      if (what === 'rejected') await send(r.emp_id, 'attendance_request_rejected', requestMessages.rejected(by, r));
    } catch (err) {
      this.logger.warn(`Could not send the notification for ${r.request_no}: ${(err as Error)?.message}`);
    }
  }

  @Get('policy')
  @ApiOperation({ summary: 'The rules for requests, what I used this month and where I am approved to work today' })
  async policy(@Req() req: Request, @Query('date') date?: string) {
    const me = req.user!.emp_id;
    const today = istDate(new Date());
    const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) ? date : today;
    const [rules, used, place, offices] = await Promise.all([
      this.requests.getRules(), this.requests.usage(me, day), this.requests.approvedPlace(me, today), this.requests.offices(),
    ]);
    return {
      rules,
      used,
      today_place: place,
      earliest_date: rules.past_days_limit ? addDays(today, -rules.past_days_limit) : null,
      /** The clock-in should send the location */
      needs_location: rules.geofence !== 'off' && offices.length > 0,
    };
  }

  @Get()
  @ApiOperation({ summary: 'My requests, or with scope=team the ones I approve (an administrator: everybody)' })
  async list(@Req() req: Request, @Query() q: WorkRequestQueryDto) {
    const me = req.user!.emp_id;
    const isAdmin = await this.access.canManageOrganization(me);
    const team = q.scope === 'team';
    const rows = await this.requests.list({ empId: team ? undefined : me, approverId: team ? me : undefined, isAdmin, status: q.status, kind: q.kind, from: q.from, to: q.to, search: q.search });
    return rows.map((r) => this.view(r, me, isAdmin));
  }

  @Get('overtime/days')
  @ApiOperation({ summary: 'My days with overtime in the last 45 days, and whether it was requested' })
  async overtimeDays(@Req() req: Request) {
    const today = istDate(new Date());
    return this.requests.overtimeDays(req.user!.emp_id, addDays(today, -45), addDays(today, -1));
  }

  @Get(':id')
  async one(@Req() req: Request, @Param('id', ParseIntPipe) id: number) {
    const me = req.user!.emp_id;
    const [r, isAdmin] = await Promise.all([this.requests.find(id), this.access.canManageOrganization(me)]);
    const may = r && (r.emp_id === me || isAdmin || r.steps.some((s) => s.approver_id === me) || (await this.attendance.isReportingManager(me, r.emp_id)));
    // Somebody else's request is reported as missing rather than forbidden
    if (!r || !may) throw new AttendanceNotFoundError('This request was not found.');
    return this.view(r, me, isAdmin);
  }

  @Post()
  async create(@Req() req: Request, @Body() dto: CreateWorkRequestDto) {
    const me = req.user!.emp_id;
    const target = dto.emp_id ?? me;
    const isAdmin = await this.access.canManageOrganization(me);
    if (target !== me && !isAdmin) throw new ForbiddenException('Only an administrator can raise a request for somebody else.');
    const partial = dto.kind === 'partial_day';
    const made = await this.requests.create(target, me, {
      kind: dto.kind,
      from: dto.from_date,
      to: dto.to_date ?? dto.from_date,
      dayPart: partial || dto.kind === 'overtime' ? 'FULL_DAY' : dto.day_part ?? 'FULL_DAY',
      partialKind: partial ? dto.partial_kind ?? null : null,
      startTime: partial && dto.partial_kind === 'time_off' ? dto.start_time ?? null : null,
      minutes: partial || dto.kind === 'overtime' ? dto.minutes ?? null : null,
      place: dto.place?.trim() || null,
      reason: dto.reason,
    });
    void this.tell(made, 'submitted', req);
    return this.view(made, me, isAdmin);
  }

  private async approveOne(req: Request, id: number, isAdmin: boolean, comment?: string) {
    const done = await this.requests.approve(id, req.user!.emp_id, isAdmin, comment?.trim() || null);
    void this.tell(done, done.status === 'approved' ? 'approved' : 'moved', req);
    return done;
  }

  @Post('bulk-approve')
  @HttpCode(HttpStatus.OK)
  async bulk(@Req() req: Request, @Body() dto: BulkWorkRequestDto) {
    const isAdmin = await this.access.canManageOrganization(req.user!.emp_id);
    const failed: Array<{ id: number; reason: string }> = [];
    let ok = 0;
    for (const id of [...new Set(dto.ids)]) {
      try {
        await this.approveOne(req, id, isAdmin);
        ok++;
      } catch (err) {
        const known = err instanceof AttendanceDomainError;
        if (!known) this.logger.error(`Bulk approval of #${id} failed: ${(err as Error)?.message}`);
        failed.push({ id, reason: known ? (err as Error).message : 'Something went wrong. Please try this one again.' });
      }
    }
    return { successCount: ok, failedCount: failed.length, failed };
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  async approve(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() dto: DecideWorkRequestDto) {
    const isAdmin = await this.access.canManageOrganization(req.user!.emp_id);
    return this.view(await this.approveOne(req, id, isAdmin, dto.comment), req.user!.emp_id, isAdmin);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  async reject(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() dto: DecideWorkRequestDto) {
    const me = req.user!.emp_id;
    if (!dto.comment?.trim()) throw new AttendanceDomainError('REASON_REQUIRED', 'Please tell the employee why the request is rejected.', 400);
    const isAdmin = await this.access.canManageOrganization(me);
    const done = await this.requests.reject(id, me, isAdmin, dto.comment.trim());
    void this.tell(done, 'rejected', req);
    return this.view(done, me, isAdmin);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  async cancel(@Req() req: Request, @Param('id', ParseIntPipe) id: number) {
    return this.view(await this.requests.cancel(id, req.user!.emp_id), req.user!.emp_id, false);
  }
}
