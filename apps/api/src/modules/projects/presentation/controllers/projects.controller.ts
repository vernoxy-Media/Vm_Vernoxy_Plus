import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  Req,
  UseGuards,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  ForbiddenException,
  BadRequestException,
  NotFoundException,
  Inject,
  Logger,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { projectTimeReportXlsx } from '../time-report-xlsx';
import type { TimeCategory, TimeReportFilters } from '../../domain/services/time-report';

/** from / to = YYYY-MM-DD (to is inclusive), employee_id, category, sprint_id. */
function parseTimeReportQuery(q: Record<string, string>): TimeReportFilters {
  const day = (v: string | undefined, plusDays = 0): Date | null => {
    if (!v) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new BadRequestException('Dates must be YYYY-MM-DD.');
    const d = new Date(`${v}T00:00:00`);
    if (Number.isNaN(d.getTime())) throw new BadRequestException('Invalid date.');
    d.setDate(d.getDate() + plusDays);
    return d;
  };
  const int = (v: string | undefined): number | null => {
    if (!v) return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n <= 0) throw new BadRequestException('Ids must be positive integers.');
    return n;
  };
  const category = q.category || null;
  if (category && !['development', 'qa', 'bug_fix'].includes(category)) {
    throw new BadRequestException('Category must be development, qa or bug_fix.');
  }
  return {
    from: day(q.from),
    to: day(q.to, 1),
    employeeId: int(q.employee_id),
    category: category as TimeCategory | null,
    sprintId: int(q.sprint_id),
  };
}
import { JwtAuthGuard } from '../../../auth/public-api';
import {
  PROJECT_TOKENS,
  ProjectRepositoryPort,
} from '../../domain/ports/project.repository.port';
import { CreateProjectUseCase } from '../../application/use-cases/create-project.use-case';
import { GetProjectsUseCase } from '../../application/use-cases/get-projects.use-case';
import { GetProjectDetailUseCase } from '../../application/use-cases/get-project-detail.use-case';
import { UpdateProjectStatusUseCase } from '../../application/use-cases/update-project-status.use-case';
import { GetAssignableEmployeesUseCase } from '../../application/use-cases/get-assignable-employees.use-case';
import { CreateSprintUseCase } from '../../application/use-cases/create-sprint.use-case';
import { GetProjectBacklogSummaryUseCase } from '../../application/use-cases/get-project-backlog-summary.use-case';
import { GetProjectSprintsUseCase } from '../../application/use-cases/get-project-sprints.use-case';
import { UpdateSprintUseCase } from '../../application/use-cases/update-sprint.use-case';
import { StartSprintUseCase } from '../../application/use-cases/start-sprint.use-case';
import {
  GetSprintReportUseCase,
  GetVelocityReportUseCase,
} from '../../application/use-cases/get-sprint-reports.use-case';
import { CreateProjectTaskUseCase } from '../../application/use-cases/create-project-task.use-case';
import { GetSprintTasksUseCase } from '../../application/use-cases/get-sprint-tasks.use-case';
import { RankProjectTaskUseCase } from '../../application/use-cases/rank-project-task.use-case';
import { UpdateProjectUseCase } from '../../application/use-cases/update-project.use-case';
import {
  AddBugCommentDto,
  CreateBugDto,
  CreateDiscussionDto,
  CreateProjectDto,
  CreateProjectTaskDto,
  CompleteSprintDto,
  CreateSprintDto,
  MoveTaskSprintDto,
  RankProjectTaskDto,
  ProjectsFilterDto,
  SprintReportQueryDto,
  StartSprintDto,
  UpdateBugDatesDto,
  UpdateBugQaAssigneeDto,
  UpdateBugStatusDto,
  UpdateProjectDto,
  UpdateProjectStatusDto,
  UpdateSprintDto,
} from '../dto/project.dto';

import { EventsService } from '../../../websockets/public-api';
import { CreateNotificationUseCase } from '../../../notifications/public-api';
import {
  AddSubTaskUseCase,
  CreateProjectLabelDto,
  CreateProjectLabelUseCase,
  CreateTaskUseCase,
  TaskTimerUseCase,
  DeleteProjectLabelUseCase,
  ListProjectLabelsUseCase,
  TaskLabelDto,
  UpdateProjectLabelDto,
  UpdateProjectLabelUseCase,
  CreateProjectEpicDto,
  UpdateProjectEpicDto,
  ListProjectEpicsUseCase,
  GetProjectEpicDetailUseCase,
  CreateProjectEpicUseCase,
  UpdateProjectEpicUseCase,
  DeleteProjectEpicUseCase,
  parseDueDate,
  validateDateRange,
} from '../../../tasks/public-api';
import { CreateSubTaskDto } from '../../../tasks/presentation/dto/task.dto';
import { mapTaskErrorToHttp } from '../../../tasks/presentation/tasks-error.mapper';
import { ProjectFinancialsService } from '../../application/services/project-financials.service';
import { ProjectAccessService, type ProjectRole } from '../../application/services/project-access.service';
import { deliveryBlockMessage, evaluateDelivery } from '../../domain/services/delivery';
import { bugReviewerIds, bugTesterId, canMoveBug, canSeeActivity, canSeeBug, canSeeDiscussionMessage, isTesterOf, seesEverything, type Viewer } from '../../domain/services/visibility';
import { sanitizeDiscussionAttachments } from '../../domain/services/discussion-attachments';

/** Project BFD 3.6: allowed bug status moves ("If QA fails, the bug goes back to Ready for Dev"). */
const BUG_FLOW: Record<string, string[]> = {
  new: ['open'],
  open: ['ready_for_dev', 'not_a_bug'],
  ready_for_dev: ['dev_in_progress'],
  dev_in_progress: ['ready_for_qa'],
  ready_for_qa: ['qa_in_progress'],
  qa_in_progress: ['done', 'ready_for_dev'],
  // Reopened, always with a reason: a fixed bug goes back to its developer, a rejected one is triaged again
  done: ['ready_for_dev'],
  not_a_bug: ['open'],
};

/** A notification's text holds 300 characters; the bug's history keeps the whole reason. */
const clip = (text: string): string => (text.length > 300 ? `${text.slice(0, 299)}…` : text);

/** A bug title may take 200 of the 300 characters a notification text holds. */
const shortBugTitle = (title: string): string => (title.length > 120 ? `${title.slice(0, 119)}…` : title);

/** Fields the Project Manager may edit: Additional, Tech-Stack and Deployment Details (BFD 2.8). */
/** What the Project Manager may change. The lead of the project stays with the Admin, and the status has its own endpoint. */
const PM_EDITABLE = [
  'project_name',
  'project_type',
  'category',
  'other_category',
  'start_date',
  'deadline',
  'description',
  'member_ids',
  'client_name',
  'lead_received_date',
  'project_approved_date',
  'tech_frontend',
  'tech_backend',
  'tech_cloud',
  'tech_database',
  'deployment',
  'credentials',
];

@ApiTags('Projects')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('projects')
export class ProjectsController {
  constructor(
    private readonly eventsService: EventsService,
    @Inject(PROJECT_TOKENS.ProjectRepository)
    private readonly projectRepo: ProjectRepositoryPort,
    private readonly createProjectUseCase: CreateProjectUseCase,
    private readonly getProjectsUseCase: GetProjectsUseCase,
    private readonly getProjectDetailUseCase: GetProjectDetailUseCase,
    private readonly updateProjectStatusUseCase: UpdateProjectStatusUseCase,
    private readonly getAssignableEmployeesUseCase: GetAssignableEmployeesUseCase,
    private readonly createSprintUseCase: CreateSprintUseCase,
    private readonly getProjectSprintsUseCase: GetProjectSprintsUseCase,
    private readonly updateSprintUseCase: UpdateSprintUseCase,
    private readonly createProjectTaskUseCase: CreateProjectTaskUseCase,
    private readonly getSprintTasksUseCase: GetSprintTasksUseCase,
    private readonly updateProjectUseCase: UpdateProjectUseCase,
    private readonly createNotificationUseCase: CreateNotificationUseCase,
    private readonly access: ProjectAccessService,
    private readonly financials: ProjectFinancialsService,
    private readonly createTaskUseCase: CreateTaskUseCase,
    private readonly addSubTaskUseCase: AddSubTaskUseCase,
    private readonly listProjectLabelsUseCase: ListProjectLabelsUseCase,
    private readonly createProjectLabelUseCase: CreateProjectLabelUseCase,
    private readonly updateProjectLabelUseCase: UpdateProjectLabelUseCase,
    private readonly deleteProjectLabelUseCase: DeleteProjectLabelUseCase,
    private readonly getProjectBacklogSummaryUseCase?: GetProjectBacklogSummaryUseCase,
    private readonly listProjectEpicsUseCase?: ListProjectEpicsUseCase,
    private readonly getProjectEpicDetailUseCase?: GetProjectEpicDetailUseCase,
    private readonly createProjectEpicUseCase?: CreateProjectEpicUseCase,
    private readonly updateProjectEpicUseCase?: UpdateProjectEpicUseCase,
    private readonly deleteProjectEpicUseCase?: DeleteProjectEpicUseCase,
    private readonly rankProjectTaskUseCase?: RankProjectTaskUseCase,
    private readonly startSprintUseCase?: StartSprintUseCase,
    private readonly getSprintReportUseCase?: GetSprintReportUseCase,
    private readonly getVelocityReportUseCase?: GetVelocityReportUseCase,
    private readonly taskTimers?: TaskTimerUseCase,
  ) {}

  private readonly logger = new Logger(ProjectsController.name);

  /**
   * A bug notification: saved in the bell, sent live to the open app and shown as a browser notification.
   * Nobody is told about their own action. Best effort: a failed message never undoes the bug change.
   */
  private async notifyBug(
    recipientId: number | null | undefined,
    actorId: number,
    n: { kind: 'bug_assigned' | 'bug_ready_for_qa' | 'bug_review_requested' | 'bug_rejected' | 'bug_verified'; title: string; body: string; bugId: number },
  ) {
    if (!recipientId || recipientId === actorId) return;
    await this.createNotificationUseCase
      .execute({ recipient_id: recipientId, kind: n.kind, title: n.title, body: n.body, entity_type: 'bug', entity_id: n.bugId, created_by: actorId })
      .catch((err) => this.logger.warn(`Bug notification failed: ${err instanceof Error ? err.message : String(err)}`));
  }

  /** Development cannot start until a new bug is accepted, so the project manager and the admins are asked to review it. */
  private async askToReviewBug(reviewerIds: number[], reporter: { emp_id: number; name?: string }, bug: any) {
    await Promise.all(
      reviewerIds.map((id) =>
        this.notifyBug(id, reporter.emp_id, {
          kind: 'bug_review_requested',
          title: `Bug waiting for your approval: ${bug.bug_code}`,
          body: `${(reporter.name || 'A team member').slice(0, 60)} reported "${shortBugTitle(bug.title)}". Accept it so development can start.`,
          bugId: bug.bug_id,
        }),
      ),
    );
  }

  /** BFD 2.8: employees receive an in-app notification when they are added to a project. */
  private async notifyAdded(projectId: number, projectName: string, empIds: number[], actorId: number) {
    const ids = Array.from(new Set(empIds)).filter((id) => id && id !== actorId);
    if (!ids.length) return;
    await this.createNotificationUseCase
      .executeMany(
        ids.map((id) => ({
          recipient_id: id,
          kind: 'project_member_added',
          title: 'Added to a project',
          body: `You have been added to the project "${projectName}".`,
          entity_type: 'project',
          entity_id: projectId,
          created_by: actorId,
        })),
      )
      .catch((err: any) => this.logger.warn(`Project member notification failed: ${err?.message}`));
  }

  @Get()
  @ApiOperation({ summary: 'Get projects with filtering and role-based scope' })
  async getProjects(
    @Req() req: Request,
    @Query() query: ProjectsFilterDto,
  ) {
    const user = req.user!;
    const isAdmin = await this.access.isAdmin(user.emp_id);

    return this.getProjectsUseCase.execute({
      status: query.status,
      project_type: query.project_type,
      project_manager_id: query.project_manager_id ? Number(query.project_manager_id) : undefined,
      search: query.search,
      start_date: query.start_date,
      end_date: query.end_date,
      employee_id: user.emp_id,
      is_admin: isAdmin,
    });
  }

  @Get('my-bugs')
  @ApiOperation({ summary: 'Bugs, in every project, assigned to or reported by the signed-in employee' })
  async getMyBugs(@Req() req: Request, @Query('employee_id') employeeId?: string) {
    const empId = req.user!.emp_id;
    // Only an Admin may look at somebody else's bugs, or at everyone's
    if (employeeId && (await this.access.isAdmin(empId))) {
      return this.projectRepo.getBugsForEmployee(employeeId === 'all' ? null : Number(employeeId) || empId);
    }
    return this.projectRepo.getBugsForEmployee(empId);
  }

  @Get('bug-location/:bugId')
  @ApiOperation({ summary: 'The project a bug is in, for a link that knows only the bug (a notification)' })
  async getBugLocation(@Req() req: Request, @Param('bugId', ParseIntPipe) bugId: number) {
    const empId = req.user!.emp_id;
    const projectId = await this.access.projectOfBug(bugId);
    if (!projectId) throw new NotFoundException('Bug not found.');
    const viewer = this.viewerOf(await this.access.assertMember(projectId, empId), empId);
    const bug = await this.access.bugInProject(projectId, bugId);
    if (!bug || !canSeeBug(viewer, bug)) throw new NotFoundException('Bug not found.');
    return { bug_id: bugId, project_id: projectId };
  }

  @Get('financials')
  @ApiOperation({ summary: 'Actual expense, revenue and profit of every project (Admin only)' })
  async getFinancials(@Req() req: Request, @Query('client_id') clientId?: string, @Query('project_id') projectId?: string) {
    await this.assertAdmin(req.user!.emp_id);
    return this.financials.compute({ clientId: Number(clientId) || undefined, projectId: Number(projectId) || undefined });
  }

  @Patch(':id/revenue')
  @ApiOperation({ summary: 'Set or clear the revenue of one project (Admin only)' })
  async setRevenue(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() body: { project_revenue: number | null }) {
    await this.assertAdmin(req.user!.emp_id);
    const v = body?.project_revenue as unknown;
    return this.financials.setProjectRevenue(id, v === null || v === undefined || v === '' ? null : Number(v), req.user!.emp_id);
  }

  private async assertAdmin(empId: number) {
    if (!(await this.access.isAdmin(empId))) throw new ForbiddenException('Only the Admin can see project revenue, expenses and profit.');
  }

  @Get('client-options')
  @ApiOperation({ summary: 'Clients to choose from when creating or editing a project (Admin and Project Managers)' })
  async getClientOptions(@Req() req: Request) {
    const empId = req.user!.emp_id;
    if (!(await this.access.isAdmin(empId)) && !(await this.access.isProjectManagerAnywhere(empId))) {
      throw new ForbiddenException('Only an Admin or a Project Manager can choose a client.');
    }
    return this.projectRepo.getClientOptions();
  }

  @Get('key-check')
  @ApiOperation({ summary: 'Suggest a project key for a name, or check that a typed key is free (Admin only)' })
  async checkProjectKey(@Req() req: Request, @Query('key') key?: string, @Query('name') name?: string) {
    if (!(await this.access.isAdmin(req.user!.emp_id))) {
      throw new ForbiddenException('Only the Admin can create a project.');
    }
    return this.projectRepo.checkProjectKey(key, name);
  }

  @Get('name-check')
  @ApiOperation({ summary: 'Tell whether another project already has this name (Admin only)' })
  async checkProjectName(@Req() req: Request, @Query('name') name?: string, @Query('except') except?: string) {
    if (!(await this.access.isAdmin(req.user!.emp_id))) {
      throw new ForbiddenException('Only the Admin can create a project.');
    }
    const other = name?.trim() ? await this.projectRepo.projectNamed(name, Number(except) || undefined) : null;
    return { used_by: other ? (other.project_key ?? other.project_no) : null };
  }

  @Get('assignable-employees')
  @ApiOperation({ summary: 'Get active employees assignable as PM or team members' })
  async getAssignableEmployees() {
    return this.getAssignableEmployeesUseCase.execute();
  }

  /** The category is a Service Fit from Master Data: the code must be one of the active rows. */
  private async assertValidCategory(code: string): Promise<void> {
    const codes = await this.projectRepo.activeLookupCodes('service_fit');
    if (!codes.includes(code)) throw new BadRequestException('Please select a valid Category.');
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new project (Admin only)' })
  async createProject(
    @Req() req: Request,
    @Body() dto: CreateProjectDto,
  ) {
    const user = req.user!;
    if (!(await this.access.isAdmin(user.emp_id))) {
      throw new ForbiddenException('Only the Admin can create a project.');
    }
    await this.assertValidCategory(dto.category);
    const project = await this.createProjectUseCase.execute({
      ...dto,
      created_by: user.emp_id,
    });
    await this.notifyAdded(project.project_id, project.project_name, [...(dto.member_ids || []), dto.project_manager_id], user.emp_id);
    return project;
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get project details by ID' })
  async getProjectDetail(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const user = req.user!;
    const isAdmin = await this.access.isAdmin(user.emp_id);
    const project = await this.getProjectDetailUseCase.execute(id, user.emp_id, isAdmin);
    if (!project) throw new NotFoundException('Project not found.');
    return project;
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update project details (Admin and Project Manager)' })
  async updateProject(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProjectDto,
  ) {
    const user = req.user!;
    const role = await this.access.assertManager(id, user.emp_id);
    let input: any = dto;
    if (!role.isAdmin) {
      if (dto.project_manager_id !== undefined && dto.project_manager_id !== role.project.project_manager_id) {
        throw new ForbiddenException('Only the Admin can hand the project over to another Project Manager.');
      }
      if (dto.project_status !== undefined && dto.project_status !== role.project.project_status) {
        throw new BadRequestException('Change the status from the status menu of the project.');
      }
      input = Object.fromEntries(Object.entries(dto).filter(([k]) => PM_EDITABLE.includes(k)));
    }
    if (dto.category && dto.category !== role.project.category) {
      await this.assertValidCategory(dto.category);
    }
    const membersChanging = Boolean(dto.member_ids || dto.project_manager_id);
    const before = membersChanging ? await this.access.memberIds(id) : [];
    const updated = await this.updateProjectUseCase.execute(id, input, user.emp_id, role.isAdmin);
    if (membersChanging) {
      const after = await this.access.memberIds(id);
      await this.notifyAdded(id, role.project.project_name, after.filter((x) => !before.includes(x)), user.emp_id);
    }
    return updated;
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Update project status (Admin and Project Manager)' })
  async updateProjectStatus(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProjectStatusDto,
  ) {
    const user = req.user!;
    // Status (and Kanban moves) are changed by the Admin or the Project Manager only.
    const role = await this.access.assertManager(id, user.emp_id);
    if (dto.status === 'delivered') {
      // Delivery closes the project: every sprint finished, every issue Done, no bug open.
      const check = evaluateDelivery(await this.projectRepo.getDeliveryCounts(id));
      if (!check.ready) {
        if (!(dto.force && role.isAdmin)) throw new BadRequestException(deliveryBlockMessage(check.blockers));
        if (!dto.reason?.trim()) throw new BadRequestException('Please give a reason for delivering the project with open work.');
      }
    }
    return this.updateProjectStatusUseCase.execute(
      id,
      dto.status,
      dto.reason,
      user.emp_id,
    );
  }

  @Get(':id/delivery-readiness')
  @ApiOperation({ summary: 'Is the project ready to be delivered? What is still open (Admin and PM)' })
  async getDeliveryReadiness(@Req() req: Request, @Param('id', ParseIntPipe) id: number) {
    await this.access.assertManager(id, req.user!.emp_id);
    return evaluateDelivery(await this.projectRepo.getDeliveryCounts(id));
  }

  @Get(':id/sprints')
  @ApiOperation({ summary: 'Get all sprints for a project' })
  async getProjectSprints(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
  ) {
    await this.access.assertMember(id, req.user!.emp_id);
    return this.getProjectSprintsUseCase.execute(id);
  }

  @Get(':id/backlog/summary')
  @ApiOperation({ summary: 'Get backlog task count and parent story points summary for a project' })
  async getProjectBacklogSummary(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
  ) {
    await this.access.assertMember(id, req.user!.emp_id);
    return this.getProjectBacklogSummaryUseCase!.execute(id);
  }

  @Post(':id/sprints')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new sprint for a project (Admin and PM)' })
  async createSprint(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateSprintDto,
  ) {
    const user = req.user!;
    const role = await this.access.assertManager(id, user.emp_id);
    this.assertSprintDates(role.project, dto.start_date, dto.end_date);
    const sprint = await this.createSprintUseCase.execute({
      project_id: id,
      ...dto,
      created_by: user.emp_id,
    });
    this.eventsService.emitToProject(id, 'sprint:created', sprint);
    return sprint;
  }

  @Patch(':id/sprints/:sprintId')
  @ApiOperation({ summary: 'Update sprint details or status' })
  async updateSprint(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('sprintId', ParseIntPipe) sprintId: number,
    @Body() dto: UpdateSprintDto,
  ) {
    const user = req.user!;
    const role = await this.access.assertManager(id, user.emp_id);
    const current: any = (await this.getProjectSprintsUseCase.execute(id)).find((x: any) => x.sprint_id === sprintId);
    if (!current) throw new NotFoundException('Sprint not found in this project.');
    this.assertSprintDates(
      role.project,
      dto.start_date ?? String(current.start_date).slice(0, 10),
      dto.end_date ?? String(current.end_date).slice(0, 10),
    );
    const sprint = await this.updateSprintUseCase.execute(sprintId, {
      ...dto,
      updated_by: user.emp_id,
    });
    this.eventsService.emitToProject(id, 'sprint:updated', sprint);
    return sprint;
  }

  @Post(':id/sprints/:sprintId/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start a planned sprint (Admin and PM): sets started_at and records baseline scope' })
  async startSprint(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('sprintId', ParseIntPipe) sprintId: number,
    @Body() dto: StartSprintDto,
  ) {
    const user = req.user!;
    const role = await this.access.assertManager(id, user.emp_id);
    const current: any = (await this.getProjectSprintsUseCase.execute(id)).find((x: any) => x.sprint_id === sprintId);
    if (!current) throw new NotFoundException('Sprint not found in this project.');
    this.assertSprintDates(
      role.project,
      dto.start_date ?? String(current.start_date).slice(0, 10),
      dto.end_date ?? String(current.end_date).slice(0, 10),
    );
    const sprint = await (this.startSprintUseCase
      ? this.startSprintUseCase.execute(id, sprintId, { ...dto, actor_emp_id: user.emp_id })
      : this.projectRepo.startSprint(id, sprintId, { ...dto, actor_emp_id: user.emp_id }));
    this.eventsService.emitToProject(id, 'sprint:updated', sprint);
    return sprint;
  }

  @Post(':id/sprints/:sprintId/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete a sprint; unfinished tasks move to another sprint or the backlog' })
  async completeSprint(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('sprintId', ParseIntPipe) sprintId: number,
    @Body() dto: CompleteSprintDto,
  ) {
    await this.access.assertManager(id, req.user!.emp_id);
    const res = await this.projectRepo.completeSprint(id, sprintId, dto.move_to_sprint_id ?? null, req.user!.emp_id);
    this.eventsService.emitToProject(id, 'sprint:updated', res.sprint);
    this.eventsService.emitToProject(id, 'task:updated', { project_id: id });
    return res;
  }

  @Get(':id/reports/sprint/:sprintId')
  @ApiOperation({ summary: 'Get Burndown & Sprint Report for a sprint (read-only for all project members)' })
  async getSprintReport(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('sprintId', ParseIntPipe) sprintId: number,
    @Query() query: SprintReportQueryDto,
  ) {
    await this.access.assertMember(id, req.user!.emp_id);
    const metric = query.metric ?? 'points';
    return this.getSprintReportUseCase
      ? this.getSprintReportUseCase.execute(id, sprintId, metric)
      : this.projectRepo.getSprintReport(id, sprintId, metric);
  }

  @Get(':id/reports/time')
  @ApiOperation({ summary: 'Time tracking report: estimate vs logged per issue, epic, sprint and person (Dev / QA / Bug-fix)' })
  async getTimeReport(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Query() query: Record<string, string>) {
    await this.access.assertMember(id, req.user!.emp_id);
    return this.projectRepo.getTimeReport(id, parseTimeReportQuery(query));
  }

  @Get(':id/reports/time/export')
  @ApiOperation({ summary: 'Time tracking report as an Excel file' })
  async exportTimeReport(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Param('id', ParseIntPipe) id: number,
    @Query() query: Record<string, string>,
  ) {
    const role = await this.access.assertMember(id, req.user!.emp_id);
    const report = await this.projectRepo.getTimeReport(id, parseTimeReportQuery(query));
    const buffer = await projectTimeReportXlsx(report, role.project.project_name);
    const safe = role.project.project_name.replace(/[^\w-]+/g, '-').slice(0, 40) || 'project';
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${safe}-time-report.xlsx"`,
    });
    return new StreamableFile(buffer);
  }

  @Get(':id/reports/velocity')
  @ApiOperation({ summary: 'Get Velocity chart across up to the last 7 completed sprints (read-only for all project members)' })
  async getVelocityReport(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
  ) {
    await this.access.assertMember(id, req.user!.emp_id);
    return this.getVelocityReportUseCase
      ? this.getVelocityReportUseCase.execute(id)
      : this.projectRepo.getVelocityReport(id);
  }

  @Get(':id/reports/cfd')
  @ApiOperation({ summary: 'Get Cumulative Flow Diagram daily counts in Asia/Kolkata (read-only for all project members)' })
  async getCfdReport(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('sprintId') sprintId?: string,
    @Query('epicId') epicId?: string,
  ) {
    await this.access.assertMember(id, req.user!.emp_id);
    return this.projectRepo.getCfdReport(id, {
      from,
      to,
      sprintId: sprintId ? Number(sprintId) : undefined,
      epicId: epicId ? Number(epicId) : undefined,
    });
  }

  @Get(':id/reports/created-vs-resolved')
  @ApiOperation({ summary: 'Get Created vs Resolved chart in Asia/Kolkata (read-only for all project members)' })
  async getCreatedVsResolvedReport(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('sprintId') sprintId?: string,
    @Query('epicId') epicId?: string,
  ) {
    await this.access.assertMember(id, req.user!.emp_id);
    return this.projectRepo.getCreatedVsResolvedReport(id, {
      from,
      to,
      sprintId: sprintId ? Number(sprintId) : undefined,
      epicId: epicId ? Number(epicId) : undefined,
    });
  }

  @Get(':id/reports/control')
  @ApiOperation({ summary: 'Get Control Chart cycle times in Asia/Kolkata (read-only for all project members)' })
  async getControlChartReport(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('sprintId') sprintId?: string,
    @Query('epicId') epicId?: string,
  ) {
    await this.access.assertMember(id, req.user!.emp_id);
    return this.projectRepo.getControlChartReport(id, {
      from,
      to,
      sprintId: sprintId ? Number(sprintId) : undefined,
      epicId: epicId ? Number(epicId) : undefined,
    });
  }

  @Patch(':id/tasks/:taskId/sprint')
  @ApiOperation({ summary: 'Move a task into a sprint, or back to the backlog' })
  async moveTaskToSprint(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('taskId', ParseIntPipe) taskId: number,
    @Body() dto: MoveTaskSprintDto,
  ) {
    await this.access.assertManager(id, req.user!.emp_id);
    await this.projectRepo.moveTaskToSprint(id, taskId, dto.sprint_id ?? null, req.user!.emp_id);
    this.eventsService.emitToProject(id, 'task:updated', { project_id: id, task_id: taskId });
    return { task_id: taskId, sprint_id: dto.sprint_id ?? null };
  }

  @Post(':id/tasks/rank')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reorder a task inside a sprint/backlog or move it to an exact position (Admin or PM)' })
  async rankProjectTask(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RankProjectTaskDto,
  ) {
    await this.access.assertManager(id, req.user!.emp_id);
    const res = await this.rankProjectTaskUseCase!.execute({
      project_id: id,
      task_id: dto.task_id,
      sprint_id: dto.sprint_id,
      before_task_id: dto.before_task_id,
      after_task_id: dto.after_task_id,
      actor_emp_id: req.user!.emp_id,
    });
    this.eventsService.emitToProject(id, 'task:ranked', { project_id: id, ...res });
    this.eventsService.emitToProject(id, 'task:updated', { project_id: id, task_id: res.task_id });
    return res;
  }

  @Post(':id/tasks/:taskId/sub-tasks')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add a sub-task to an existing task of this project' })
  async addSubTask(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('taskId', ParseIntPipe) taskId: number,
    @Body() dto: CreateSubTaskDto,
  ) {
    const user = req.user!;
    await this.access.assertManager(id, user.emp_id);
    const members = await this.access.memberIds(id);
    if ((dto.assignee_ids || []).some((empId) => !members.includes(Number(empId)))) {
      throw new BadRequestException('Tasks can be assigned only to employees of this project.');
    }
    const inProject = await this.getSprintTasksUseCase.execute(id);
    if (!inProject.some((t: any) => t.task_id === taskId)) {
      throw new NotFoundException('Task not found in this project.');
    }
    let result;
    try {
      result = await this.addSubTaskUseCase.execute({
        parentTaskId: taskId,
        title: dto.title,
        description: dto.description,
        priority: dto.priority,
        task_type_id: dto.task_type_id,
        other_task_type: dto.other_task_type,
        allocated_minutes: dto.allocated_minutes,
        story_points: dto.story_points,
        assignee_ids: dto.assignee_ids || [],
        due_date: dto.due_date,
        actor_emp_id: user.emp_id,
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
    this.eventsService.emitToProject(id, 'task:updated', result.parent);
    (result.sub_task.assignees || []).forEach((a: any) => this.eventsService.emitToUser(a.employee_id, 'task:assigned', result.sub_task));
    return { parent: result.parent, sub_task: result.sub_task };
  }

  @Get(':id/tasks')
  @ApiOperation({ summary: 'Get project tasks (optionally filtered by sprint_id)' })
  async getProjectTasks(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Query('sprint_id') sprintId?: string,
  ) {
    const empId = req.user!.emp_id;
    const role = await this.access.assertMember(id, empId);
    const sId = sprintId ? parseInt(sprintId, 10) : undefined;
    const tasks = await this.getSprintTasksUseCase.execute(id, sId);
    if (role.isAdmin || role.isPM) return tasks;
    // BFD 3.3: an employee sees only their own tasks in the project, and the tasks they are the QA tester of.
    const me: Viewer = { empId, isAdmin: false, isPM: false };
    return tasks.filter(
      (t: any) =>
        (t.assignees || []).some((a: any) => (a.emp_id ?? a.employee_id) === empId) ||
        isTesterOf(me, t) ||
        t.created_by === empId,
    );
  }

  @Post(':id/tasks')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a task under this project and optional sprint' })
  async createProjectTask(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateProjectTaskDto,
  ) {
    const user = req.user!;
    await this.access.assertManager(id, user.emp_id);
    // Assigned To lists only the employees of the project (BFD 2.7).
    const members = await this.access.memberIds(id);
    const chosen = [...(dto.assignee_ids || []), ...(dto.sub_tasks || []).flatMap((x) => x.assignee_ids || [])];
    if (chosen.some((empId) => !members.includes(Number(empId)))) {
      throw new BadRequestException('Tasks can be assigned only to employees of this project.');
    }
    if (dto.qa_assignee_id && !members.includes(Number(dto.qa_assignee_id))) {
      throw new BadRequestException('QA can be assigned only to an employee of this project.');
    }
    if (dto.sprint_id) {
      const sprints = await this.getProjectSprintsUseCase.execute(id);
      if (!sprints.some((x: any) => x.sprint_id === dto.sprint_id)) {
        throw new BadRequestException('Please select a Sprint of this project.');
      }
    }
    let task: any;
    try {
      // Same rules as Create Task in the Task Module, as a Project Task.
      task = await this.createTaskUseCase.execute({
        ...dto,
        source: 'project',
        project_id: id,
        sprint_id: dto.sprint_id ?? null,
        creator_emp_id: user.emp_id,
        allow_optional_estimate: Boolean(dto.is_quick_create),
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
    this.eventsService.emitToProject(id, 'task:created', task);
    this.eventsService.emitToBoard('task:created', task);
    const createdAssigneeIds: number[] = Array.isArray(task?.assignees)
      ? task.assignees.map((a: any) => Number(a.employee_id ?? a.emp_id)).filter((n: number) => Number.isInteger(n) && n > 0)
      : (dto.assignee_ids || []);
    if (createdAssigneeIds.length) {
      createdAssigneeIds.forEach((aId) =>
        this.eventsService.emitToUser(aId, 'task:assigned', task),
      );
    }
    return task;
  }

  @Get(':id/mentionable')
  @ApiOperation({ summary: 'People who can be @mentioned in a project (team, PM and admins)' })
  async getMentionable(@Req() req: Request, @Param('id', ParseIntPipe) id: number) {
    await this.access.assertMember(id, req.user!.emp_id);
    return this.access.mentionable(id);
  }

  @Get(':id/labels')
  @ApiOperation({ summary: 'List active labels in a project' })
  @ApiResponse({ status: 200, type: [TaskLabelDto] })
  async getProjectLabels(@Req() req: Request, @Param('id', ParseIntPipe) id: number) {
    await this.access.assertMember(id, req.user!.emp_id);
    try {
      return await this.listProjectLabelsUseCase.execute(id);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post(':id/labels')
  @ApiOperation({ summary: 'Create a project label (Admin or Project Manager)' })
  @ApiResponse({ status: 201, type: TaskLabelDto })
  async createProjectLabel(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateProjectLabelDto,
  ) {
    await this.access.assertManager(id, req.user!.emp_id);
    try {
      const label = await this.createProjectLabelUseCase.execute({
        projectId: id,
        name: dto.name,
        color: dto.color,
        description: dto.description,
        actorEmpId: req.user!.emp_id,
      });
      this.eventsService.emitToProject(id, 'project:labels_updated', { project_id: id });
      return label;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Patch(':id/labels/:labelId')
  @ApiOperation({ summary: 'Update a project label (Admin or Project Manager)' })
  @ApiResponse({ status: 200, type: TaskLabelDto })
  async updateProjectLabel(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('labelId', ParseIntPipe) labelId: number,
    @Body() dto: UpdateProjectLabelDto,
  ) {
    await this.access.assertManager(id, req.user!.emp_id);
    try {
      const label = await this.updateProjectLabelUseCase.execute({
        projectId: id,
        labelId,
        name: dto.name,
        color: dto.color,
        description: dto.description,
        actorEmpId: req.user!.emp_id,
      });
      this.eventsService.emitToProject(id, 'project:labels_updated', { project_id: id });
      return label;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Delete(':id/labels/:labelId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft-delete a project label and remove it from tasks (Admin or Project Manager)' })
  async deleteProjectLabel(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('labelId', ParseIntPipe) labelId: number,
  ) {
    await this.access.assertManager(id, req.user!.emp_id);
    try {
      await this.deleteProjectLabelUseCase.execute({
        projectId: id,
        labelId,
        actorEmpId: req.user!.emp_id,
      });
      this.eventsService.emitToProject(id, 'project:labels_updated', { project_id: id });
      return { deleted: true, label_id: labelId };
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get(':id/epics')
  @ApiOperation({ summary: 'List active epics of a project with rolled-up counts' })
  async getProjectEpics(@Req() req: Request, @Param('id', ParseIntPipe) id: number) {
    await this.access.assertMember(id, req.user!.emp_id);
    try {
      return await this.listProjectEpicsUseCase!.execute(id);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get(':id/epics/:epicId')
  @ApiOperation({ summary: 'Get project epic detail and visible child issues' })
  async getProjectEpicDetail(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('epicId', ParseIntPipe) epicId: number,
  ) {
    const empId = req.user!.emp_id;
    const role = await this.access.assertMember(id, empId);
    try {
      return await this.getProjectEpicDetailUseCase!.execute({
        projectId: id,
        epicId,
        viewerEmpId: empId,
        seesEverything: Boolean(role.isAdmin || role.isPM),
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post(':id/epics')
  @ApiOperation({ summary: 'Create a project epic (Admin or Project Manager)' })
  async createProjectEpic(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateProjectEpicDto,
  ) {
    await this.access.assertManager(id, req.user!.emp_id);
    try {
      const epic = await this.createProjectEpicUseCase!.execute({
        projectId: id,
        name: dto.name,
        summary: dto.summary,
        color: dto.color,
        start_date: dto.start_date,
        due_date: dto.due_date,
        status_category: dto.status_category,
        owner_emp_id: dto.owner_emp_id,
        actorEmpId: req.user!.emp_id,
      });
      this.eventsService.emitToProject(id, 'project:epics_updated', { project_id: id });
      return epic;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Patch(':id/epics/:epicId')
  @ApiOperation({ summary: 'Update a project epic (Admin or Project Manager)' })
  async updateProjectEpic(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('epicId', ParseIntPipe) epicId: number,
    @Body() dto: UpdateProjectEpicDto,
  ) {
    await this.access.assertManager(id, req.user!.emp_id);
    try {
      const epic = await this.updateProjectEpicUseCase!.execute({
        projectId: id,
        epicId,
        name: dto.name,
        summary: dto.summary,
        color: dto.color,
        start_date: dto.start_date,
        due_date: dto.due_date,
        status_category: dto.status_category,
        owner_emp_id: dto.owner_emp_id,
        actorEmpId: req.user!.emp_id,
      });
      this.eventsService.emitToProject(id, 'project:epics_updated', { project_id: id });
      return epic;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Delete(':id/epics/:epicId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft-delete a project epic and unlink its issues (Admin or Project Manager)' })
  async deleteProjectEpic(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('epicId', ParseIntPipe) epicId: number,
  ) {
    await this.access.assertManager(id, req.user!.emp_id);
    try {
      const res = await this.deleteProjectEpicUseCase!.execute({
        projectId: id,
        epicId,
        actorEmpId: req.user!.emp_id,
      });
      this.eventsService.emitToProject(id, 'project:epics_updated', { project_id: id });
      if (res.unlinked_task_ids.length > 0) {
        this.eventsService.emitToProject(id, 'task:updated', {
          project_id: id,
          task_ids: res.unlinked_task_ids,
        });
      }
      return res;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get(':id/discussions')
  @ApiOperation({ summary: 'Get discussion messages for a project' })
  async getProjectDiscussions(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const empId = req.user!.emp_id;
    const viewer = this.viewerOf(await this.access.assertMember(id, empId), empId);
    const messages = await this.projectRepo.getDiscussions(id);
    if (seesEverything(viewer)) return messages;
    const mine = new Set(await this.projectRepo.getTaskCodesFor(id, empId));
    return messages.filter((m: any) => canSeeDiscussionMessage(viewer, m, mine));
  }

  @Post(':id/discussions')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Post a discussion message to a project' })
  async createProjectDiscussion(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateDiscussionDto,
  ) {
    const user = req.user!;
    await this.access.assertMember(id, user.emp_id);
    const msg = await this.projectRepo.createDiscussion(
      id,
      user.emp_id,
      dto.message,
      sanitizeDiscussionAttachments(dto.attachments),
    );
    this.eventsService.emitToProject(id, 'discussion:new_message', msg);

    // If employees are tagged in this discussion message, notify ONLY the tagged employees
    if (dto.tagged_employee_ids && dto.tagged_employee_ids.length > 0) {
      try {
        const project = await this.projectRepo.getProjectById(id, user.emp_id, true);
        const projectName = project?.project_name || `Project #${id}`;
        const senderName = user.name || 'Team member';

        const uniqueTaggedIds = Array.from(
          new Set(dto.tagged_employee_ids.map(Number))
        ).filter((empId) => empId !== user.emp_id);

        for (const taggedEmpId of uniqueTaggedIds) {
          await this.createNotificationUseCase.execute({
            recipient_id: taggedEmpId,
            kind: 'project_discussion_mention',
            title: `Tagged in ${projectName}`,
            body: `${senderName} tagged you in discussion: "${dto.message.slice(0, 100)}"`,
            entity_type: 'project',
            entity_id: id,
            created_by: user.emp_id,
          });
        }
      } catch (err) {
        console.error('Failed to dispatch discussion tag notifications:', err);
      }
    }
    return msg;
  }

  @Get(':id/activity-logs')
  @ApiOperation({ summary: 'Get activity logs for a project' })
  async getProjectActivityLogs(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const empId = req.user!.emp_id;
    const viewer = this.viewerOf(await this.access.assertMember(id, empId), empId);
    const logs = await this.projectRepo.getActivityLogs(id);
    if (seesEverything(viewer)) return logs;
    const taskCodes = await this.projectRepo.getTaskCodesFor(id, empId);
    const bugCodes = (await this.projectRepo.getBugs(id)).filter((b: any) => canSeeBug(viewer, b)).map((b: any) => b.bug_code as string);
    return logs.filter((l: any) => canSeeActivity(viewer, l, [...taskCodes, ...bugCodes]));
  }

  @Get(':id/bugs')
  @ApiOperation({ summary: 'Get bugs for a project' })
  async getProjectBugs(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const empId = req.user!.emp_id;
    const viewer = this.viewerOf(await this.access.assertMember(id, empId), empId);
    const bugs = await this.projectRepo.getBugs(id);
    return bugs.filter((b: any) => canSeeBug(viewer, b));
  }

  @Post(':id/bugs')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Report a bug for a project' })
  async createProjectBug(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateBugDto,
  ) {
    const user = req.user!;
    await this.access.assertMember(id, user.emp_id);
    const memberIds = await this.access.memberIds(id);
    if (!memberIds.includes(Number(dto.assigned_to))) {
      throw new BadRequestException('A bug can be assigned only to an employee of this project.');
    }
    this.assertBugTester(dto.qa_assignee_id, Number(dto.assigned_to), memberIds);
    // Priority and Type are Master Data lists: the code must be one of the active rows
    const [priorityCodes, typeCodes] = await Promise.all([
      this.projectRepo.activeLookupCodes('bug_priority'),
      this.projectRepo.activeLookupCodes('bug_type'),
    ]);
    if (dto.priority && !priorityCodes.includes(dto.priority)) {
      throw new BadRequestException('Please select a valid Priority.');
    }
    if (!typeCodes.includes(dto.bug_type)) {
      throw new BadRequestException('Please select a valid Bug Type.');
    }
    if (dto.bug_type === 'other' && !dto.other_bug_type?.trim()) {
      throw new BadRequestException('Please enter the Other Bug Type.');
    }
    const bugStart = parseDueDate(dto.start_date);
    const bugDue = parseDueDate(dto.due_date);
    if (bugStart === undefined) throw new BadRequestException('Please enter a valid Start Date.');
    if (bugDue === undefined) throw new BadRequestException('Please enter a valid Due Date.');
    const bugRange = validateDateRange(bugStart, bugDue);
    if (bugRange) throw new BadRequestException(bugRange);
    const bug = await this.projectRepo.createBug(
      id,
      user.emp_id,
      {
        start_date: bugStart,
        due_date: bugDue,
        task_id: dto.task_id,
        title: dto.title.trim(),
        description: dto.description.trim(),
        steps_to_reproduce: dto.steps_to_reproduce.trim(),
        expected_result: dto.expected_result.trim(),
        actual_result: dto.actual_result.trim(),
        assigned_to: dto.assigned_to,
        priority: dto.priority || 'low',
        status: 'new',
        bug_type: dto.bug_type,
        other_bug_type: dto.other_bug_type,
        attachment_url: dto.attachment_url,
      },
    );
    this.eventsService.emitToProject(id, 'bug:created', bug);
    // Best effort, like every bug notification: the bug is already saved
    const reviewerIds = await this.access
      .managerIds(id)
      .then((ids) => bugReviewerIds(ids, user.emp_id))
      .catch((err) => {
        this.logger.warn(`Bug reviewers could not be read: ${err instanceof Error ? err.message : String(err)}`);
        return [] as number[];
      });
    await this.askToReviewBug(reviewerIds, user, bug);
    if (dto.assigned_to) {
      this.eventsService.emitToUser(dto.assigned_to, 'bug:assigned', bug);
      // An assignee who is also a reviewer has just been told about this bug
      if (!reviewerIds.includes(Number(dto.assigned_to))) {
        await this.notifyBug(Number(dto.assigned_to), user.emp_id, {
          kind: 'bug_assigned',
          title: `New bug assigned: ${bug.bug_code}`,
          body: `${(user.name || 'A team member').slice(0, 60)} assigned you "${shortBugTitle(bug.title)}", priority ${bug.priority ?? dto.priority ?? 'low'}. You can start once the project manager or an admin accepts it.`,
          bugId: bug.bug_id,
        });
      }
    }
    return bug;
  }

  @Patch(':id/bugs/:bugId/dates')
  @ApiOperation({ summary: 'Change the start and due date of a bug (Admin and PM)' })
  async updateBugDates(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('bugId', ParseIntPipe) bugId: number,
    @Body() dto: UpdateBugDatesDto,
  ) {
    const user = req.user!;
    await this.access.assertManager(id, user.emp_id);
    const start = dto.start_date === undefined ? undefined : parseDueDate(dto.start_date);
    const due = dto.due_date === undefined ? undefined : parseDueDate(dto.due_date);
    if (start === undefined && dto.start_date !== undefined) throw new BadRequestException('Please enter a valid Start Date.');
    if (due === undefined && dto.due_date !== undefined) throw new BadRequestException('Please enter a valid Due Date.');
    const bug = await this.projectRepo.updateBugDates(id, bugId, { start_date: start, due_date: due }, user.emp_id);
    this.eventsService.emitToProject(id, 'bug:updated', bug);
    return bug;
  }

  @Patch(':id/bugs/:bugId/qa-assignee')
  @ApiOperation({ summary: 'Choose who tests a bug (Admin, PM or the person who reported it)' })
  async updateBugQaAssignee(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('bugId', ParseIntPipe) bugId: number,
    @Body() dto: UpdateBugQaAssigneeDto,
  ) {
    const user = req.user!;
    const viewer = this.viewerOf(await this.access.assertMember(id, user.emp_id), user.emp_id);
    const bugRef = await this.access.bugInProject(id, bugId);
    if (!bugRef) throw new NotFoundException('Bug not found in this project.');
    if (!seesEverything(viewer) && bugRef.reported_by !== user.emp_id) {
      throw new ForbiddenException('Only the project manager, an admin or the person who reported this bug can choose who tests it.');
    }
    if (dto.qa_assignee_id) this.assertBugTester(dto.qa_assignee_id, bugRef.assigned_to, await this.access.memberIds(id));
    const bug = await this.projectRepo.setBugQaAssignee(id, bugId, dto.qa_assignee_id, user.emp_id);
    this.eventsService.emitToProject(id, 'bug:updated', bug);
    const tester = bugTesterId(bug);
    if (bug.status === 'ready_for_qa' && tester !== bugTesterId(bugRef)) {
      await this.notifyBug(tester, user.emp_id, {
        kind: 'bug_ready_for_qa',
        title: `Bug ready for QA: ${bug.bug_code}`,
        body: clip(`"${shortBugTitle(bug.title)}" (${bug.bug_code}) is fixed and ready for you to test.`),
        bugId,
      });
    }
    return bug;
  }

  @Get(':id/bugs/:bugId')
  @ApiOperation({ summary: 'Get bug details including time tracking, comments, and history' })
  async getProjectBugDetail(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('bugId', ParseIntPipe) bugId: number,
  ) {
    const empId = req.user!.emp_id;
    const viewer = this.viewerOf(await this.access.assertMember(id, empId), empId);
    await this.assertBugInProject(id, bugId);
    const bug = await this.projectRepo.getBugDetail(bugId);
    if (!canSeeBug(viewer, bug)) throw new ForbiddenException('You can open only the bugs assigned to you, tested by you or reported by you.');
    return bug;
  }


  @Patch(':id/bugs/:bugId/status')
  @ApiOperation({ summary: 'Update bug status, track dev/qa time, and notify stakeholders' })
  async updateProjectBugStatus(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('bugId', ParseIntPipe) bugId: number,
    @Body() dto: UpdateBugStatusDto,
  ) {
    const user = req.user!;
    const viewer = this.viewerOf(await this.access.assertMember(id, user.emp_id), user.emp_id);
    const bugRef = await this.access.bugInProject(id, bugId);
    if (!bugRef) throw new NotFoundException('Bug not found in this project.');
    const current = bugRef.status;
    if (!canMoveBug(viewer, bugRef, current)) {
      throw new ForbiddenException(
        current === 'new' || current === 'open'
          ? 'Only the project manager or an admin can triage a bug.'
          : current === 'ready_for_dev' || current === 'dev_in_progress'
            ? 'Only the person this bug is assigned to can work on its fix.'
            : current === 'done' || current === 'not_a_bug'
              ? 'Only the project manager, an admin, the tester or the person who reported this bug can reopen it.'
              : bugRef.qa_assignee_id
                ? 'Only the QA person of this bug can verify it.'
                : 'Only the person who reported this bug can verify it.',
      );
    }
    const allowed = BUG_FLOW[current] || [];
    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(
        allowed.length
          ? `A bug in "${current.replace(/_/g, ' ')}" can move only to: ${allowed.map((x) => x.replace(/_/g, ' ')).join(', ')}.`
          : 'This bug is closed and its status cannot be changed.',
      );
    }
    const note = dto.note?.trim() || undefined;
    if (dto.status === 'not_a_bug') {
      if (!note) throw new BadRequestException('Please enter the reason why this is not a bug.');
      if (note.length > 200) throw new BadRequestException('The reason can have at most 200 characters.');
    }
    // The developer has to know what failed
    const qaFailed = current === 'qa_in_progress' && dto.status === 'ready_for_dev';
    if (qaFailed) {
      if (!note) throw new BadRequestException('Please enter what failed in QA.');
      if (note.length > 500) throw new BadRequestException('The reason can have at most 500 characters.');
    }
    const reopened = current === 'done' || current === 'not_a_bug';
    if (reopened) {
      if (!note) throw new BadRequestException('Please enter why this bug is opened again.');
      if (note.length > 500) throw new BadRequestException('The reason can have at most 500 characters.');
    }
    const updated = await this.projectRepo.updateBugStatus(bugId, user.emp_id, current, dto.status, note);
    // Starting work on this bug stops whatever else the person was timing (one timer per person)
    const others = updated.is_timer_running ? await this.taskTimers?.pauseOthersForBug(user.emp_id, bugId) : undefined;
    this.eventsService.emitToProject(id, 'bug:status_changed', { bugId, status: dto.status, updated });
    // Section 3.7: the developer hears when a bug is ready to fix, the reporter when it is ready to test
    if (dto.status === 'ready_for_dev') {
      await this.notifyBug(bugRef.assigned_to, user.emp_id, {
        kind: 'bug_assigned',
        title: reopened ? `Bug reopened: ${updated.bug_code}` : qaFailed ? `Bug failed QA: ${updated.bug_code}` : `Bug ready for you to fix: ${updated.bug_code}`,
        body: clip(
          reopened
            ? `"${shortBugTitle(updated.title)}" (${updated.bug_code}) was opened again. Reason: ${note}`
            : qaFailed
            ? `"${shortBugTitle(updated.title)}" (${updated.bug_code}) failed QA. Reason: ${note}`
            : `"${updated.title}" (${updated.bug_code}) is ready for development.`,
        ),
        bugId,
      });
    } else if (dto.status === 'ready_for_qa') {
      await this.notifyBug(bugTesterId(bugRef), user.emp_id, {
        kind: 'bug_ready_for_qa',
        title: `Bug ready for QA: ${updated.bug_code}`,
        body: `"${updated.title}" (${updated.bug_code}) is fixed and ready for you to test.`,
        bugId,
      });
    } else if (dto.status === 'open' && reopened) {
      const reviewers = bugReviewerIds(await this.access.managerIds(id), user.emp_id);
      await Promise.all(
        reviewers.map((reviewer) =>
          this.notifyBug(reviewer, user.emp_id, {
            kind: 'bug_review_requested',
            title: `Bug reopened: ${updated.bug_code}`,
            body: clip(`"${shortBugTitle(updated.title)}" was closed as not a bug and is open again. Reason: ${note}`),
            bugId,
          }),
        ),
      );
    } else if (dto.status === 'done' && bugTesterId(bugRef) !== bugRef.reported_by) {
      // Somebody else tested it, so the person who reported it learns that it is fixed
      await this.notifyBug(bugRef.reported_by, user.emp_id, {
        kind: 'bug_verified',
        title: `Bug fixed: ${updated.bug_code}`,
        body: clip(`"${shortBugTitle(updated.title)}" (${updated.bug_code}) passed QA and is closed.`),
        bugId,
      });
    } else if (dto.status === 'not_a_bug') {
      const text = `${(user.name || 'A reviewer').slice(0, 60)} closed "${shortBugTitle(updated.title)}" as not a bug. Reason: ${note}`;
      await this.notifyBug(bugRef.reported_by, user.emp_id, {
        kind: 'bug_rejected',
        title: `Marked as not a bug: ${updated.bug_code}`,
        body: clip(text),
        bugId,
      });
    }
    return { ...updated, ...others };
  }

  @Post(':id/bugs/:bugId/comments')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add a comment to a project bug' })
  async addProjectBugComment(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Param('bugId', ParseIntPipe) bugId: number,
    @Body() dto: AddBugCommentDto,
  ) {
    const user = req.user!;
    const viewer = this.viewerOf(await this.access.assertMember(id, user.emp_id), user.emp_id);
    const bugRef = await this.access.bugInProject(id, bugId);
    if (!bugRef) throw new NotFoundException('Bug not found in this project.');
    if (!canSeeBug(viewer, bugRef)) throw new ForbiddenException('You can comment only on bugs assigned to you or reported by you.');
    const comment = await this.projectRepo.addBugComment(bugId, user.emp_id, dto.comment);
    this.eventsService.emitToProject(id, 'bug:comment_added', { bugId, comment });
    return comment;
  }

  /** BFD 2.7: sprint dates must be within the project dates. */
  private assertSprintDates(project: { start_date: Date; deadline: Date }, start?: string, end?: string) {
    if (!start || !end) throw new BadRequestException('Please select the Start Date and End Date.');
    const ps = project.start_date.toISOString().slice(0, 10);
    const pe = project.deadline.toISOString().slice(0, 10);
    if (start > end) throw new BadRequestException('End Date cannot be earlier than the Start Date.');
    if (start < ps || end > pe) {
      throw new BadRequestException(`Sprint dates must be within the project dates (${ps} to ${pe}).`);
    }
  }

  /** The viewer of a project: what the access service found out about them, in the shape the visibility rules use. */
  private viewerOf(role: ProjectRole, empId: number): Viewer {
    return { empId, isAdmin: role.isAdmin, isPM: role.isPM, isQA: role.isQA };
  }

  /** The tester is somebody of the project other than the person who fixes the bug, as on a task. */
  private assertBugTester(testerId: number | null | undefined, assigneeId: number, memberIds: number[]): void {
    if (!testerId) return;
    if (!memberIds.includes(Number(testerId))) throw new BadRequestException('The QA person must be an employee of this project.');
    if (Number(testerId) === assigneeId) throw new BadRequestException('The QA person must be different from the person who fixes the bug.');
  }

  private async assertBugInProject(projectId: number, bugId: number): Promise<string> {
    const status = await this.access.bugStatusInProject(projectId, bugId);
    if (!status) throw new NotFoundException('Bug not found in this project.');
    return status;
  }
}
