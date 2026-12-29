import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, HttpStatus, Inject, Logger, Optional, Param, ParseIntPipe, Patch, Post, Put, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ACCESS_POLICY_TOKEN, AccessPolicy, JwtAuthGuard } from '../../auth/public-api';
import { CreateNotificationUseCase } from '../../notifications/public-api';
import { inBatches } from '../application/in-batches';
import type { AppSettingsRepository } from '../domain/ports/app-settings.repository.port';
import type { AttendanceAdminRepository, DevicePunchInput } from '../domain/ports/attendance-admin.repository.port';
import { ATTENDANCE_TOKENS } from '../domain/ports/tokens';
import type { WorkRequestRepository } from '../domain/ports/work-request.repository.port';
import { normalizeRules } from '../domain/services/attendance-rules';
import { clockMinutes, eachDate } from '../domain/services/day-plan';
import { parseDeviceTime } from '../domain/services/device-time';
import { istDate } from '../domain/services/regularization-rules';
import { reminderMessages } from '../domain/services/reminder-messages';
import { AttendanceErrorInterceptor } from './attendance-error.interceptor';
import { DeviceCodeDto, DevicePunchesDto, EditDayDto, NewDeviceDto, OfficeDto, RulesDto, SaveRosterDto, UpdateDeviceDto, WaivePenaltyDto } from './dto/work-request.dto';
import { AttendanceAdminGuard } from './guards/attendance-admin.guard';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (s?: string): s is string => !!s && DATE.test(s) && !Number.isNaN(Date.parse(s));
const thisMonth = () => istDate(new Date()).slice(0, 7);
const monthOf = (m?: string) => {
  if (m && !/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) throw new BadRequestException('Give the month as YYYY-MM.');
  return m || thisMonth();
};

/** Punches that cannot be real are counted and left out, so one bad line does not stop a whole file. */
export function readPunches(list: Array<{ code: string; time: string }>): { good: DevicePunchInput[]; invalid: number } {
  const latest = Date.now() + 5 * 60_000;
  const good = list.map((p) => ({ code: p.code.trim(), at: parseDeviceTime(p.time) })).filter((p): p is DevicePunchInput => !!p.code && !!p.at && p.at.getTime() <= latest);
  return { good, invalid: list.length - good.length };
}

@ApiTags('Attendance administration')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@UseInterceptors(AttendanceErrorInterceptor)
@Controller('attendance/admin')
export class AttendanceAdminController {
  private readonly logger = new Logger(AttendanceAdminController.name);

  constructor(
    @Inject(ATTENDANCE_TOKENS.ADMIN) private readonly admin: AttendanceAdminRepository,
    @Inject(ATTENDANCE_TOKENS.WORK_REQUESTS) private readonly requests: WorkRequestRepository,
    @Inject(ATTENDANCE_TOKENS.APP_SETTINGS_REPOSITORY) private readonly settings: AppSettingsRepository,
    @Inject(ACCESS_POLICY_TOKEN) private readonly access: AccessPolicy,
    @Optional() private readonly notifications?: CreateNotificationUseCase,
  ) {}

  // ---- rules

  @Get('rules')
  @UseGuards(AttendanceAdminGuard)
  rules() {
    return this.requests.getRules();
  }

  @Put('rules')
  @UseGuards(AttendanceAdminGuard)
  async saveRules(@Req() req: Request, @Body() dto: RulesDto) {
    const rules = normalizeRules(dto.rules);
    if (rules.geofence === 'block' && !(await this.requests.offices()).length) {
      throw new BadRequestException('Add at least one active office location before blocking clock-ins outside the office.');
    }
    await this.requests.saveRules(rules, req.user!.emp_id);
    return rules;
  }

  // ---- roster: administrators for everybody, a manager for the own team

  @Get('roster')
  @ApiOperation({ summary: 'Who works which shift on which day' })
  async roster(@Req() req: Request, @Query('from') from?: string, @Query('to') to?: string, @Query('departmentId') dep?: string, @Query('search') search?: string) {
    if (!isDate(from) || !isDate(to) || to < from) throw new BadRequestException('Give a from and a to date as YYYY-MM-DD.');
    if (Date.parse(to) - Date.parse(from) > 61 * 86_400_000) throw new BadRequestException('Choose at most two months.');
    const me = req.user!.emp_id;
    const isAdmin = await this.access.canManageOrganization(me);
    const [rows, shifts] = await Promise.all([
      this.admin.roster({ from, to, managerId: isAdmin ? undefined : me, departmentId: Number(dep) || undefined, search }),
      this.settings.getShifts(),
    ]);
    return {
      from, to, rows, dates: eachDate(from, to),
      shifts: shifts.map((s) => ({ shift_id: s.shift_id, shift_name: s.shift_name, start_time: s.start_time, end_time: s.end_time, is_default: s.is_default })),
    };
  }

  @Post('roster')
  @HttpCode(HttpStatus.OK)
  async saveRoster(@Req() req: Request, @Body() dto: SaveRosterDto) {
    const me = req.user!.emp_id;
    if (!(await this.access.canManageOrganization(me)) && !(await this.admin.reportsTo(me, dto.emp_ids))) {
      throw new ForbiddenException('You can plan shifts only for the people who report to you.');
    }
    if (dto.dates.some((d) => !isDate(d))) throw new BadRequestException('One of the dates does not exist.');
    return { saved: await this.admin.saveRoster(dto.emp_ids, [...new Set(dto.dates)], dto.set === 'shift' ? dto.shift_id! : dto.set, me) };
  }

  // ---- one day of one person

  @Get('day/:empId/:date')
  @UseGuards(AttendanceAdminGuard)
  day(@Param('empId', ParseIntPipe) empId: number, @Param('date') date: string) {
    if (!isDate(date)) throw new BadRequestException('Give the date as YYYY-MM-DD.');
    return this.admin.dayForEdit(empId, date);
  }

  @Put('day/:empId/:date')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Correct the punches of a day; the old and the new day are kept in the history' })
  async editDay(@Req() req: Request, @Param('empId', ParseIntPipe) empId: number, @Param('date') date: string, @Body() dto: EditDayDto) {
    if (!isDate(date)) throw new BadRequestException('Give the date as YYYY-MM-DD.');
    if (empId === req.user!.emp_id) throw new ForbiddenException('You cannot change your own attendance. Send a regularization, or ask another administrator.');
    if (!dto.reason.trim()) throw new BadRequestException('Say why the day is changed.');
    await this.admin.editDay({
      empId, date, by: req.user!.emp_id, reason: dto.reason.trim(), mode: dto.mode ?? null,
      checkIn: dto.check_in ? clockMinutes(dto.check_in) : null,
      checkOut: dto.check_out ? clockMinutes(dto.check_out) : null,
      breaks: (dto.breaks ?? []).map((b) => ({ start: clockMinutes(b.start), end: clockMinutes(b.end), type: b.type ?? null })),
    });
    return this.admin.dayForEdit(empId, date);
  }

  // ---- penalties

  @Get('penalties')
  @UseGuards(AttendanceAdminGuard)
  async penalties(@Query('month') month?: string) {
    const m = monthOf(month);
    const [rows, rules] = await Promise.all([this.admin.penalties(m), this.requests.getRules()]);
    return { month: m, rows, rule: rules.penalty };
  }

  @Post('penalties/run')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Work the penalties of a month out again from the punches' })
  async runPenalties(@Req() req: Request, @Query('month') month?: string) {
    const m = monthOf(month);
    const rules = await this.requests.getRules();
    if (!rules.penalty.enabled) throw new BadRequestException('Late penalties are switched off. Switch them on in Attendance Settings first.');
    const r = await this.admin.runPenalties(m, rules);
    // The administrator does not wait for the notifications
    void inBatches(
      r.added,
      (p) => {
        const msg = reminderMessages.penalty(p.work_date, p.days, rules.penalty.affects_pay);
        return this.notifications?.execute({ recipient_id: p.emp_id, kind: 'attendance_penalty', title: msg.title, body: msg.body.slice(0, 300), entity_type: 'ATTENDANCE', created_by: req.user!.emp_id });
      },
      (err, p) => this.logger.warn(`Could not tell #${p.emp_id} about a penalty: ${err?.message}`),
    );
    return { month: m, added: r.added.length, removed: r.removed };
  }

  @Post('penalties/:id/waive')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AttendanceAdminGuard)
  waive(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() dto: WaivePenaltyDto) {
    return this.admin.waivePenalty(id, req.user!.emp_id, dto.reason.trim());
  }

  // ---- offices

  @Get('offices')
  @UseGuards(AttendanceAdminGuard)
  offices() {
    return this.admin.offices();
  }

  @Post('offices')
  @UseGuards(AttendanceAdminGuard)
  addOffice(@Req() req: Request, @Body() dto: OfficeDto) {
    return this.admin.saveOffice(null, this.office(dto), req.user!.emp_id);
  }

  @Put('offices/:id')
  @UseGuards(AttendanceAdminGuard)
  async saveOffice(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() dto: OfficeDto) {
    if (dto.is_active === false) await this.keepOneOffice(id);
    return this.admin.saveOffice(id, this.office(dto), req.user!.emp_id);
  }

  @Delete('offices/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(AttendanceAdminGuard)
  async removeOffice(@Param('id', ParseIntPipe) id: number) {
    await this.keepOneOffice(id);
    await this.admin.removeOffice(id);
  }

  private office(dto: OfficeDto) {
    return { name: dto.name.trim(), address: dto.address?.trim() || null, latitude: dto.latitude, longitude: dto.longitude, radius_m: dto.radius_m, is_active: dto.is_active ?? true };
  }

  /** Without any office the block would quietly stop working. */
  private async keepOneOffice(id: number) {
    const [rules, offices] = await Promise.all([this.requests.getRules(), this.requests.offices()]);
    if (rules.geofence === 'block' && offices.length === 1 && offices[0].locationId === id) {
      throw new BadRequestException('This is the last active office. Switch off "block outside the office" first.');
    }
  }

  // ---- biometric devices

  @Get('devices')
  @UseGuards(AttendanceAdminGuard)
  async devices() {
    const [devices, punches] = await Promise.all([this.admin.devices(), this.admin.recentPunches()]);
    return { devices, punches };
  }

  @Post('devices')
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Add a device; its key is shown only in this answer' })
  addDevice(@Req() req: Request, @Body() dto: NewDeviceDto) {
    return this.admin.addDevice(dto.name.trim(), dto.location_id ?? null, req.user!.emp_id);
  }

  @Patch('devices/:id')
  @UseGuards(AttendanceAdminGuard)
  async updateDevice(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateDeviceDto) {
    await this.admin.updateDevice(id, { ...dto, name: dto.name?.trim() });
    return { success: true };
  }

  @Post('devices/import')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AttendanceAdminGuard)
  @ApiOperation({ summary: 'Import punches exported from a device' })
  async import(@Body() dto: DevicePunchesDto) {
    const { good, invalid } = readPunches(dto.punches);
    return { ...(await this.admin.importPunches(null, good)), received: dto.punches.length, invalid };
  }

  @Post('devices/:id/key')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AttendanceAdminGuard)
  newKey(@Param('id', ParseIntPipe) id: number) {
    return this.admin.newDeviceKey(id);
  }

  @Delete('devices/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(AttendanceAdminGuard)
  async removeDevice(@Param('id', ParseIntPipe) id: number) {
    await this.admin.removeDevice(id);
  }

  @Get('device-codes')
  @UseGuards(AttendanceAdminGuard)
  codes() {
    return this.admin.deviceCodes();
  }

  @Put('device-codes/:empId')
  @UseGuards(AttendanceAdminGuard)
  async setCode(@Param('empId', ParseIntPipe) empId: number, @Body() dto: DeviceCodeDto) {
    return { applied: await this.admin.setDeviceCode(empId, dto.code?.trim() || null) };
  }
}
