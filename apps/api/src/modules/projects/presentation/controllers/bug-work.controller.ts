import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Inject,
  Logger,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../../auth/public-api';
import { CreateNotificationUseCase } from '../../../notifications/public-api';
import { parseJiraDuration, TASK_TOKENS, TaskTimerUseCase } from '../../../tasks/public-api';
import type { BugWorkRefusal, BugWorkRepositoryPort, TimeTrackingSettingsPort } from '../../../tasks/public-api';
import { EventsService } from '../../../websockets/events.service';
import { ProjectAccessService } from '../../application/services/project-access.service';
import { PROJECT_TOKENS, type ProjectRepositoryPort } from '../../domain/ports/project.repository.port';
import { bugTesterId, canMoveBug, canSeeBug, seesEverything, type Viewer } from '../../domain/services/visibility';
import { BugHoldDto, BugTimerDto, BugWorkLogDto } from '../dto/bug-work.dto';

const REFUSED: Record<BugWorkRefusal, string> = {
  not_found: 'Bug not found in this project.',
  not_in_progress: 'Only a bug in development or in QA has a timer.',
  on_hold: 'This bug is on hold.',
  already_running: 'The timer of this bug is already running.',
  not_running: 'The timer of this bug is already paused.',
  closed: 'This bug is closed.',
  not_on_hold: 'This bug is not on hold.',
};

/** Longest single entry of work logged by hand. */
const MAX_LOG_MINUTES = 7 * 24 * 60;
const CLOCK_TOLERANCE_MS = 5 * 60_000;

/** Pause / resume, on hold and "Log work" on a bug, as on a task. */
@ApiTags('Projects')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('projects/:id/bugs/:bugId')
export class BugWorkController {
  private readonly logger = new Logger(BugWorkController.name);

  constructor(
    private readonly access: ProjectAccessService,
    private readonly timers: TaskTimerUseCase,
    private readonly events: EventsService,
    private readonly notifications: CreateNotificationUseCase,
    @Inject(TASK_TOKENS.BugWorkRepository) private readonly bugWork: BugWorkRepositoryPort,
    @Inject(TASK_TOKENS.TimeTrackingSettings) private readonly settings: TimeTrackingSettingsPort,
    @Inject(PROJECT_TOKENS.ProjectRepository) private readonly projectRepo: ProjectRepositoryPort,
  ) {}

  @Patch('timer')
  @ApiOperation({ summary: 'Pause or resume the timer of a bug that is in development or in QA' })
  async timer(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Param('bugId', ParseIntPipe) bugId: number, @Body() dto: BugTimerDto) {
    const { empId } = await this.mover(req, id, bugId);
    this.refuse(await (dto.action === 'pause' ? this.bugWork.pause(bugId, empId) : this.bugWork.resume(bugId, empId)));
    const others = dto.action === 'resume' ? await this.timers.pauseOthersForBug(empId, bugId) : {};
    return { ...(await this.changed(id, bugId)), ...others };
  }

  @Post('hold')
  @ApiOperation({ summary: 'Put a bug on hold with a reason; it keeps its status and its timer stops' })
  async hold(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Param('bugId', ParseIntPipe) bugId: number, @Body() dto: BugHoldDto) {
    const m = await this.mover(req, id, bugId);
    this.refuse(await this.bugWork.putOnHold(bugId, m.empId, dto.reason));
    const bug = await this.changed(id, bugId);
    await this.tell(m, bug, 'bug_on_hold', `Bug on hold: ${bug.bug_code}`, `${m.name} put "${bug.title}" (${bug.bug_code}) on hold: ${dto.reason}`);
    return bug;
  }

  @Delete('hold')
  @ApiOperation({ summary: 'Take a bug off hold' })
  async unhold(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Param('bugId', ParseIntPipe) bugId: number) {
    const m = await this.mover(req, id, bugId);
    this.refuse(await this.bugWork.takeOffHold(bugId, m.empId));
    const bug = await this.changed(id, bugId);
    await this.tell(m, bug, 'bug_hold_removed', `Bug off hold: ${bug.bug_code}`, `${m.name} took "${bug.title}" (${bug.bug_code}) off hold. Work can go on.`);
    return bug;
  }

  @Post('work-logs')
  @ApiOperation({ summary: 'Log work done on a bug, by hand' })
  async logWork(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Param('bugId', ParseIntPipe) bugId: number, @Body() dto: BugWorkLogDto) {
    const { viewer, bug } = await this.member(req, id, bugId);
    await this.bugWork.addWorkLog(bugId, viewer.empId, await this.entry(dto, bug, viewer));
    return this.changed(id, bugId);
  }

  @Patch('work-logs/:workLogId')
  @ApiOperation({ summary: 'Change work you logged by hand' })
  async editWork(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('bugId', ParseIntPipe) bugId: number,
    @Param('workLogId', ParseIntPipe) workLogId: number,
    @Body() dto: BugWorkLogDto,
  ) {
    const { viewer, bug } = await this.member(req, id, bugId);
    await this.assertOwnLog(viewer, bugId, workLogId);
    await this.bugWork.updateWorkLog(bugId, workLogId, viewer.empId, await this.entry(dto, bug, viewer));
    return this.changed(id, bugId);
  }

  @Delete('work-logs/:workLogId')
  @ApiOperation({ summary: 'Delete work you logged by hand' })
  async deleteWork(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('bugId', ParseIntPipe) bugId: number,
    @Param('workLogId', ParseIntPipe) workLogId: number,
  ) {
    const { viewer } = await this.member(req, id, bugId);
    await this.assertOwnLog(viewer, bugId, workLogId);
    await this.bugWork.deleteWorkLog(bugId, workLogId, viewer.empId);
    return this.changed(id, bugId);
  }

  // ---- helpers

  private async member(req: Request, projectId: number, bugId: number) {
    const role = await this.access.assertMember(projectId, req.user!.emp_id);
    const viewer: Viewer = { empId: req.user!.emp_id, isAdmin: role.isAdmin, isPM: role.isPM, isQA: role.isQA };
    const bug = await this.access.bugInProject(projectId, bugId);
    if (!bug) throw new NotFoundException(REFUSED.not_found);
    if (!canSeeBug(viewer, bug)) throw new ForbiddenException('You can work only on bugs assigned to you or reported by you.');
    return { viewer, bug, managerId: role.project.project_manager_id };
  }

  /** Whoever has the bug's current stage: the same people who may move it on. */
  private async mover(req: Request, projectId: number, bugId: number) {
    const { viewer, bug, managerId } = await this.member(req, projectId, bugId);
    if (!canMoveBug(viewer, bug, bug.status)) {
      throw new ForbiddenException('Only the person working on this bug now, the project manager or an admin can do this.');
    }
    return { empId: viewer.empId, name: req.user!.name || 'A team member', managerId };
  }

  private refuse(why: BugWorkRefusal | null): void {
    if (!why) return;
    if (why === 'not_found') throw new NotFoundException(REFUSED.not_found);
    throw new ConflictException(REFUSED[why]);
  }

  private async entry(dto: BugWorkLogDto, bug: { assigned_to: number; reported_by: number; qa_assignee_id: number | null }, viewer: Viewer) {
    const cfg = await this.settings.getSettings().catch(() => null);
    const spent = parseJiraDuration(dto.time_spent, { maxMinutes: MAX_LOG_MINUTES, config: cfg });
    if (!spent.valid || !spent.minutes) throw new BadRequestException(spent.error ?? 'Enter the time spent, e.g. 1h 30m.');
    const started = dto.started_at ? new Date(dto.started_at) : new Date(Date.now() - spent.minutes * 60_000);
    if (started.getTime() > Date.now() + CLOCK_TOLERANCE_MS) throw new BadRequestException('Date started cannot be in the future.');
    const isTester = bug.assigned_to !== viewer.empId && (bugTesterId(bug) === viewer.empId || Boolean(viewer.isQA));
    return { category: dto.category ?? (isTester ? ('qa' as const) : ('development' as const)), started_at: started, duration_minutes: spent.minutes, description: dto.description || null };
  }

  /** As in Jira: you change your own work; the project manager and admins may correct anybody's. */
  private async assertOwnLog(viewer: Viewer, bugId: number, workLogId: number): Promise<void> {
    const log = await this.bugWork.findWorkLog(bugId, workLogId);
    if (!log) throw new NotFoundException('This work log was not found.');
    if (log.employee_id !== viewer.empId && !seesEverything(viewer)) throw new ForbiddenException('You can change only the work you logged yourself.');
  }

  private async changed(projectId: number, bugId: number) {
    const bug = await this.projectRepo.getBugDetail(bugId);
    this.events.emitToProject(projectId, 'bug:updated', { bugId });
    return bug;
  }

  /** The project manager, the assignee, the tester and the reporter hear about a hold, except whoever did it. */
  private async tell(actor: { empId: number; managerId: number }, bug: { bug_id: number; assigned_to: number; reported_by: number; qa_assignee_id: number | null }, kind: string, title: string, body: string) {
    const people = [...new Set([actor.managerId, bug.assigned_to, bug.reported_by, bugTesterId(bug)])].filter((p) => p && p !== actor.empId);
    if (!people.length) return;
    await this.notifications
      .executeMany(people.map((recipient_id) => ({ recipient_id, kind, title, body, entity_type: 'bug', entity_id: bug.bug_id, created_by: actor.empId })))
      .catch((err: unknown) => this.logger.warn(`Bug notification failed: ${err instanceof Error ? err.message : String(err)}`));
  }
}
