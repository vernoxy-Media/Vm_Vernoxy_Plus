import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import {
  computeStoryPointsSummary,
  generateBalancedRanks,
  isBugWorkStatus,
  ISSUE_CREATE_TX,
  loadBugTimeEntries,
  loadBugTimes,
  nextProjectIssueKeyTx,
  rankBetween,
  recordActiveSprintScopeEventTx,
  refreshBugTotal,
  resolveDerivedIssueType,
  TASK_TOKENS,
  totalBugSeconds,
} from '../../../tasks/public-api';
import type { AutomationDispatchPort, AutomationEventQueuePort } from '../../../tasks/public-api';
import { firstFreeProjectKey, normalizeProjectKey, projectKeyError, suggestProjectKey } from '../../domain/services/project-key';
import {
  buildSprintReport,
  buildVelocityReport,
  type SprintReportMetric,
  type SprintReportResult,
  type SprintReportSprintInput,
  type SprintReportTaskInput,
  type VelocityReportResult,
} from '../../domain/services/sprint-reports';
import {
  buildControlChartResult,
  buildCreatedVsResolvedResult,
  resolveReportDateRange,
  type CfdReportResult,
  type ControlChartReportResult,
  type CreatedVsResolvedReportResult,
  type ExtraReportFilters,
} from '../../domain/services/extra-reports';
import { buildReturnsReport, type ReturnEvent } from '../../domain/services/returns-report';
import {
  buildProjectTimeReport,
  type ProjectTimeReport,
  type TimeReportFilters,
  type TimeReportBugEntry,
  type TimeReportIssueRow,
} from '../../domain/services/time-report';
import { describeTaskEvent } from '../../domain/services/task-activity';
import {
  AssignableEmployee,
  CreateProjectInput,
  CreateProjectTaskInput,
  CreateSprintInput,
  ProjectRepositoryPort,
  ProjectsFilter,
  RankProjectTaskInput,
  RankProjectTaskResult,
  StartSprintInput,
  UpdateProjectInput,
  UpdateSprintInput,
} from '../../domain/ports/project.repository.port';
import {
  BacklogSummaryEntity,
  ProjectCategory,
  ProjectEntity,
  ProjectMemberEntity,
  ProjectStatus,
  ProjectType,
  ProjectTaskEntity,
  SprintEntity,
  SprintStatus,
} from '../../domain/entities/project.entity';

@Injectable()
export class PrismaProjectRepository implements ProjectRepositoryPort {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(TASK_TOKENS.AutomationEventQueuePort)
    private readonly automationQueue?: AutomationEventQueuePort,
    @Optional()
    @Inject(TASK_TOKENS.AutomationDispatchPort)
    private readonly automationDispatch?: AutomationDispatchPort,
  ) {}

  /** Board/backlog sprint moves fire the "Field value changed: Sprint" automation trigger. */
  private async enqueueSprintChangedTx(
    tx: any,
    eventIds: number[],
    projectId: number,
    taskId: number,
    actorId: number,
    fromSprintId: number | null,
    toSprintId: number | null,
  ): Promise<void> {
    if (!this.automationQueue) return;
    eventIds.push(
      await this.automationQueue.enqueueTx(tx, {
        projectId,
        taskId,
        triggerType: 'field_changed',
        initiatorEmpId: actorId,
        payload: { fieldKey: 'sprint', fromSprintId, toSprintId },
      }),
    );
  }

  private getProjectPrefix(type: string): string {
    switch (type) {
      case 'client':
        return 'VM-CL';
      case 'internal':
        return 'VM-IN';
      case 'product':
        return 'VM-PR';
      case 'maintenance':
        return 'VM-MN';
      default: {
        const clean = type.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 3) || 'PR';
        return `VM-${clean}`;
      }
    }
  }

  /**
   * Time and overdue figures for whole projects, sub-tasks included. The estimate is the sum of the top-level
   * tasks (a parent's estimate is already the total of its sub-tasks); the time worked is every logged session
   * on every task and sub-task, so it matches what the issue view and the deliver dialog show.
   */
  private async timeRollup(projectIds: number[]): Promise<Map<number, { estimated: number; actual: number; overdue: number }>> {
    const out = new Map<number, { estimated: number; actual: number; overdue: number }>();
    if (projectIds.length === 0) return out;
    const today = new Date().toISOString().slice(0, 10);
    const [rows, loggedRows] = await Promise.all([
      this.prisma.tasks.findMany({
        where: { project_id: { in: projectIds }, deleted_at: null, parent_task_id: null },
        select: { project_id: true, stage: true, due_date: true, allocated_minutes: true },
      }),
      this.prisma.$queryRaw<Array<{ project_id: number; minutes: number }>>`
        SELECT t.project_id::int AS project_id, COALESCE(SUM(w.duration_minutes), 0)::int AS minutes
        FROM task_work_logs w
        JOIN tasks t ON t.task_id = w.task_id AND t.deleted_at IS NULL
        WHERE w.deleted_at IS NULL AND t.project_id = ANY(${projectIds}::int[])
        GROUP BY t.project_id
      `,
    ]);
    for (const r of rows) {
      if (r.project_id == null) continue;
      const acc = out.get(r.project_id) ?? { estimated: 0, actual: 0, overdue: 0 };
      acc.estimated += r.allocated_minutes || 0;
      if (r.stage !== 'completed' && r.due_date && r.due_date.toISOString().slice(0, 10) < today) acc.overdue += 1;
      out.set(r.project_id, acc);
    }
    for (const lr of loggedRows) {
      const acc = out.get(lr.project_id) ?? { estimated: 0, actual: 0, overdue: 0 };
      acc.actual = lr.minutes;
      out.set(lr.project_id, acc);
    }
    return out;
  }

  private mapProject(
    p: any,
    requestingEmpId?: number,
    isAdmin?: boolean,
    rollup?: { estimated: number; actual: number; overdue: number },
  ): ProjectEntity {
    const pm = p.employees_projects_project_manager_idToemployees;
    const members: ProjectMemberEntity[] = (p.project_members || []).map((m: any) => {
      const emp = m.employees_project_members_employee_idToemployees;
      return {
        member_id: m.member_id,
        project_id: m.project_id,
        employee_id: m.employee_id,
        name: emp?.name ?? 'Unknown',
        email: emp?.email ?? '',
        profile_picture: emp?.profile_picture ?? null,
        role_in_project: m.role_in_project,
      };
    });

    const isManagerOrAdmin = isAdmin || (requestingEmpId !== undefined && p.project_manager_id === requestingEmpId);

    // Filter tasks if included or count
    const totalTasks = p._count?.tasks ?? (p.tasks ? p.tasks.length : 0);
    const completedTasks = p.tasks
      ? p.tasks.filter((t: any) => t.stage === 'completed').length
      : 0;
    const progress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
    const totalEstimatedMinutes = p.tasks
      ? p.tasks.reduce((acc: number, t: any) => acc + (t.allocated_minutes || 0), 0)
      : 0;
    const actualWorkMinutes = p.tasks
      ? p.tasks.reduce((acc: number, t: any) => acc + (t.actual_minutes || 0), 0)
      : 0;

    const dep = p.project_deployments;
    const deployment = dep
      ? {
          deployment_id: dep.deployment_id,
          project_id: dep.project_id,
          vercel_account: dep.vercel_account,
          vercel_link: dep.vercel_link,
          domain_link: dep.domain_link,
          storage_account: dep.storage_account,
          deployment_date: dep.deployment_date ? dep.deployment_date.toISOString().slice(0, 10) : null,
          go_live_date: dep.go_live_date ? dep.go_live_date.toISOString().slice(0, 10) : null,
          deployment_done_by: dep.deployment_done_by,
          deployment_done_by_name: dep.employees_project_deployments_deployment_done_byToemployees?.name ?? null,
          admin_login_link: dep.admin_login_link,
        }
      : null;

    const credentials = p.project_credentials
      ? p.project_credentials.map((c: any) => ({
          credential_id: c.credential_id,
          project_id: c.project_id,
          admin_label: c.admin_label,
          admin_id: c.admin_id,
          admin_password_encrypted: c.admin_password_encrypted,
        }))
      : [];

    return {
      project_id: p.project_id,
      project_no: p.project_no,
      project_key: p.project_key,
      project_name: p.project_name,
      project_type: p.project_type as ProjectType,
      category: p.category as ProjectCategory,
      other_category: p.other_category,
      project_status: p.project_status as ProjectStatus,
      start_date: p.start_date.toISOString().slice(0, 10),
      deadline: p.deadline.toISOString().slice(0, 10),
      actual_end_date: p.actual_end_date ? p.actual_end_date.toISOString().slice(0, 10) : null,
      project_manager_id: p.project_manager_id,
      project_manager_name: pm?.name ?? 'Unknown',
      project_manager_email: pm?.email ?? '',
      project_manager_avatar: pm?.profile_picture ?? null,
      status_change_reason: p.status_change_reason,
      client_id: isManagerOrAdmin ? p.client_id : null,
      client_name: isManagerOrAdmin ? p.client_name : null,
      lead_received_date: isManagerOrAdmin && p.lead_received_date ? p.lead_received_date.toISOString().slice(0, 10) : null,
      project_approved_date: isManagerOrAdmin && p.project_approved_date ? p.project_approved_date.toISOString().slice(0, 10) : null,
      tech_frontend: p.tech_frontend,
      tech_backend: p.tech_backend,
      tech_cloud: p.tech_cloud,
      tech_database: p.tech_database,
      description: p.description,
      members,
      deployment,
      credentials,
      total_tasks_count: totalTasks,
      completed_tasks_count: completedTasks,
      progress_percentage: progress,
      total_estimated_minutes: rollup ? rollup.estimated : totalEstimatedMinutes,
      actual_work_minutes: rollup ? rollup.actual : actualWorkMinutes,
      overdue_tasks_count: rollup?.overdue ?? 0,
      created_at: p.created_at.toISOString(),
      created_by: p.created_by,
    };
  }

  /**
   * The key the new project gets: the one typed on the form (it must be free), or the suggestion from the
   * name with a number added when taken (PWA, PWA2). A key is never reused, not even from a deleted project.
   */
  private async resolveNewProjectKey(tx: any, requested: string | null | undefined, name: string): Promise<string> {
    const typed = normalizeProjectKey(requested);
    if (typed) {
      const err = projectKeyError(typed);
      if (err) throw new BadRequestException(err);
      const used = await tx.projects.findFirst({ where: { project_key: typed }, select: { project_name: true } });
      if (used) throw new BadRequestException(`Project key ${typed} is already used by "${used.project_name}".`);
      return typed;
    }
    const base = suggestProjectKey(name);
    const rows: Array<{ project_key: string }> = await tx.projects.findMany({
      where: { project_key: { startsWith: base.slice(0, 8) } },
      select: { project_key: true },
    });
    return firstFreeProjectKey(base, new Set(rows.map((r) => r.project_key)));
  }

  /** Whether a key is free for a new project, and the key suggested for a name. */
  /** Another project with the same name: allowed, but the person creating it is told. */
  async projectNamed(name: string, exceptId?: number): Promise<{ project_key: string | null; project_no: string } | null> {
    return this.prisma.projects.findFirst({
      where: {
        project_name: { equals: name.trim(), mode: 'insensitive' },
        deleted_at: null,
        ...(exceptId ? { project_id: { not: exceptId } } : {}),
      },
      select: { project_key: true, project_no: true },
      orderBy: { project_id: 'asc' },
    });
  }

  async checkProjectKey(key: string | null | undefined, name: string | null | undefined): Promise<{ key: string; available: boolean; error: string | null }> {
    const typed = normalizeProjectKey(key);
    if (!typed) {
      const suggested = await this.resolveNewProjectKey(this.prisma, null, name ?? '');
      return { key: suggested, available: true, error: null };
    }
    const err = projectKeyError(typed);
    if (err) return { key: typed, available: false, error: err };
    const used = await this.prisma.projects.findFirst({ where: { project_key: typed }, select: { project_name: true } });
    return used
      ? { key: typed, available: false, error: `Project key ${typed} is already used by "${used.project_name}".` }
      : { key: typed, available: true, error: null };
  }

  async createProject(input: CreateProjectInput): Promise<ProjectEntity> {
    const prefix = this.getProjectPrefix(input.project_type);

    return this.prisma.$transaction(async (tx) => {
      // 1. Increment project counter
      const counterRows: any[] = await tx.$queryRawUnsafe(
        `INSERT INTO entity_counters (entity_type, counter_key, last_number)
         VALUES ('PROJECT', $1, 1)
         ON CONFLICT (entity_type, counter_key)
         DO UPDATE SET last_number = entity_counters.last_number + 1
         RETURNING last_number;`,
        input.project_type,
      );
      const counter = { last_number: counterRows[0]?.last_number ?? 1 };

      const projectNo = `${prefix}${String(counter.last_number).padStart(3, '0')}`;
      const projectKey = await this.resolveNewProjectKey(tx, input.project_key, input.project_name);

      // 2. Create project record
      const project = await tx.projects.create({
        data: {
          project_no: projectNo,
          project_key: projectKey,
          project_name: input.project_name.trim(),
          project_type: input.project_type as any,
          category: input.category as any,
          other_category: input.other_category?.trim() || null,
          project_status: (input.project_status || 'new') as any,
          start_date: new Date(input.start_date),
          deadline: new Date(input.deadline),
          project_manager_id: input.project_manager_id,
          client_name: input.client_name?.trim() || null,
          client_id: await this.clientIdByName(tx, input.client_name),
          lead_received_date: input.lead_received_date ? new Date(input.lead_received_date) : null,
          project_approved_date: input.project_approved_date ? new Date(input.project_approved_date) : null,
          tech_frontend: input.tech_frontend?.trim() || null,
          tech_backend: input.tech_backend?.trim() || null,
          tech_cloud: input.tech_cloud?.trim() || null,
          tech_database: input.tech_database?.trim() || null,
          description: input.description?.trim() || null,
          created_by: input.created_by,
        },
      });

      // 3. Add members (ensure project manager is also included in members if not already)
      const allMemberIds = Array.from(new Set([...input.member_ids, input.project_manager_id]));
      await tx.project_members.createMany({
        data: allMemberIds.map((empId) => ({
          project_id: project.project_id,
          employee_id: empId,
          role_in_project: empId === input.project_manager_id ? 'manager' : 'member',
          created_by: input.created_by,
        })),
      });

      // 4. Create deployment details if provided
      if (input.deployment) {
        await tx.project_deployments.create({
          data: {
            project_id: project.project_id,
            vercel_account: input.deployment.vercel_account?.trim() || null,
            vercel_link: input.deployment.vercel_link?.trim() || null,
            domain_link: input.deployment.domain_link?.trim() || null,
            storage_account: input.deployment.storage_account?.trim() || null,
            deployment_date: input.deployment.deployment_date ? new Date(input.deployment.deployment_date) : null,
            go_live_date: input.deployment.go_live_date ? new Date(input.deployment.go_live_date) : null,
            deployment_done_by: input.deployment.deployment_done_by || null,
            admin_login_link: input.deployment.admin_login_link?.trim() || null,
            created_by: input.created_by,
          },
        });
      }

      // 5. Create admin credentials if provided
      if (input.credentials && input.credentials.length > 0) {
        await tx.project_credentials.createMany({
          data: input.credentials.map((c) => ({
            project_id: project.project_id,
            admin_label: c.admin_label?.trim() || 'Admin',
            admin_id: c.admin_id.trim(),
            admin_password_encrypted: c.admin_password, // in real app encrypt, here plain/masked
            created_by: input.created_by,
          })),
        });
      }

      // 6. Log activity
      await tx.activity_logs.create({
        data: {
          entity_type: 'PROJECT',
          entity_id: project.project_id,
          event: 'project_created',
          summary: `Project "${project.project_name}" (${projectNo}) was created.`,
          performed_by: input.created_by,
        },
      });

      // Fetch complete record
      const full = await tx.projects.findUnique({
        where: { project_id: project.project_id },
        include: {
          employees_projects_project_manager_idToemployees: {
            select: { emp_id: true, name: true, email: true, profile_picture: true },
          },
          project_members: {
            where: { deleted_at: null },
            include: {
              employees_project_members_employee_idToemployees: {
                select: { emp_id: true, name: true, email: true, profile_picture: true },
              },
            },
          },
          project_deployments: true,
          project_credentials: { where: { deleted_at: null } },
          tasks: { where: { deleted_at: null, parent_task_id: null }, select: { task_id: true, stage: true } },
        },
      });

      return this.mapProject(full, input.created_by, true);
    });
  }

  async getProjects(filter: ProjectsFilter): Promise<ProjectEntity[]> {
    const where: any = {
      deleted_at: null,
    };

    const andConditions: any[] = [];

    if (filter.status && filter.status !== 'all') {
      where.project_status = filter.status;
    }

    if (filter.project_type && filter.project_type !== 'all') {
      where.project_type = filter.project_type;
    }

    if (filter.project_manager_id) {
      where.project_manager_id = filter.project_manager_id;
    }

    if (filter.client_id) {
      where.client_id = filter.client_id;
    }

    if (filter.search && filter.search.trim().length > 0) {
      const q = filter.search.trim();
      andConditions.push({
        OR: [
          { project_name: { contains: q, mode: 'insensitive' } },
          { project_no: { contains: q, mode: 'insensitive' } },
          { project_key: { contains: q, mode: 'insensitive' } },
          { client_name: { contains: q, mode: 'insensitive' } },
        ],
      });
    }

    if (filter.start_date && filter.end_date) {
      where.start_date = { gte: new Date(filter.start_date) };
      where.deadline = { lte: new Date(filter.end_date) };
    }

    // Role-based visibility
    if (!filter.is_admin && filter.employee_id) {
      andConditions.push({
        OR: [
          { project_manager_id: filter.employee_id },
          {
            project_members: {
              some: {
                employee_id: filter.employee_id,
                deleted_at: null,
              },
            },
          },
        ],
      });
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    const rows = await this.prisma.projects.findMany({
      where,
      include: {
        employees_projects_project_manager_idToemployees: {
          select: { emp_id: true, name: true, email: true, profile_picture: true },
        },
        project_members: {
          where: { deleted_at: null },
          include: {
            employees_project_members_employee_idToemployees: {
              select: { emp_id: true, name: true, email: true, profile_picture: true },
            },
          },
        },
        project_deployments: {
          include: {
            employees_project_deployments_deployment_done_byToemployees: {
              select: { emp_id: true, name: true },
            },
          },
        },
        project_credentials: { where: { deleted_at: null } },
        tasks: { where: { deleted_at: null, parent_task_id: null }, select: { task_id: true, stage: true } },
      },
      orderBy: { created_at: 'desc' },
    });

    const rollups = await this.timeRollup(rows.map((r) => r.project_id));
    return rows.map((r) => this.mapProject(r, filter.employee_id, filter.is_admin, rollups.get(r.project_id)));
  }

  async getProjectById(
    projectId: number,
    requestingEmpId: number,
    isAdmin: boolean,
  ): Promise<ProjectEntity | null> {
    const project = await this.prisma.projects.findFirst({
      where: { project_id: projectId, deleted_at: null },
      include: {
        employees_projects_project_manager_idToemployees: {
          select: { emp_id: true, name: true, email: true, profile_picture: true },
        },
        project_members: {
          where: { deleted_at: null },
          include: {
            employees_project_members_employee_idToemployees: {
              select: { emp_id: true, name: true, email: true, profile_picture: true },
            },
          },
        },
        project_deployments: {
          include: {
            employees_project_deployments_deployment_done_byToemployees: {
              select: { emp_id: true, name: true },
            },
          },
        },
        project_credentials: { where: { deleted_at: null } },
        tasks: {
          where: { deleted_at: null, parent_task_id: null },
          select: { task_id: true, stage: true, allocated_minutes: true, actual_minutes: true },
        },
      },
    });

    if (!project) return null;

    // Check permission
    const isMember = project.project_members.some((m) => m.employee_id === requestingEmpId);
    const isPM = project.project_manager_id === requestingEmpId;
    if (!isAdmin && !isPM && !isMember) {
      throw new ForbiddenException('You are not a member of this project.');
    }

    const rollup = (await this.timeRollup([project.project_id])).get(project.project_id);
    return this.mapProject(project, requestingEmpId, isAdmin, rollup);
  }

  async updateProjectStatus(
    projectId: number,
    status: ProjectStatus,
    reason: string | undefined,
    actorId: number,
  ): Promise<ProjectEntity> {
    const existing = await this.prisma.projects.findUnique({
      where: { project_id: projectId },
    });
    if (!existing || existing.deleted_at) {
      throw new NotFoundException('Project not found.');
    }

    const data: any = {
      project_status: status as any,
      status_change_reason: reason?.trim() || null,
      updated_by: actorId,
      updated_at: new Date(),
    };

    if (status === 'delivered') {
      data.actual_end_date = new Date();
    }

    const updated = await this.prisma.projects.update({
      where: { project_id: projectId },
      data,
      include: {
        employees_projects_project_manager_idToemployees: {
          select: { emp_id: true, name: true, email: true, profile_picture: true },
        },
        project_members: {
          where: { deleted_at: null },
          include: {
            employees_project_members_employee_idToemployees: {
              select: { emp_id: true, name: true, email: true, profile_picture: true },
            },
          },
        },
        project_deployments: true,
        project_credentials: { where: { deleted_at: null } },
        tasks: { where: { deleted_at: null, parent_task_id: null }, select: { task_id: true, stage: true } },
      },
    });

    await this.prisma.activity_logs.create({
      data: {
        entity_type: 'PROJECT',
        entity_id: projectId,
        event: 'status_changed',
        summary: `Status changed from ${existing.project_status} to ${status}${reason ? `. Reason: ${reason}` : ''}`,
        performed_by: actorId,
      },
    });

    return this.mapProject(updated, actorId, true);
  }

  async getAssignableEmployees(): Promise<AssignableEmployee[]> {
    const rows = await this.prisma.employees.findMany({
      where: {
        status: 'Active',
        deleted_at: null,
      },
      select: {
        emp_id: true,
        name: true,
        email: true,
        profile_picture: true,
        roles_employees_role_idToroles: {
          select: { role_name: true },
        },
        departments_employees_dep_idTodepartments: {
          select: { name: true },
        },
      },
      orderBy: { name: 'asc' },
    });

    return rows.map((r) => ({
      emp_id: r.emp_id,
      name: r.name,
      email: r.email,
      profile_picture: r.profile_picture,
      role_name: r.roles_employees_role_idToroles?.role_name ?? null,
      department_name: r.departments_employees_dep_idTodepartments?.name ?? null,
    }));
  }

  async createSprint(input: CreateSprintInput): Promise<SprintEntity> {
    const project = await this.prisma.projects.findUnique({
      where: { project_id: input.project_id },
    });
    if (!project || project.deleted_at) {
      throw new NotFoundException('Project not found.');
    }

    const sprint = await this.prisma.project_sprints.create({
      data: {
        project_id: input.project_id,
        sprint_name: input.sprint_name.trim(),
        start_date: new Date(input.start_date),
        end_date: new Date(input.end_date),
        sprint_goal: input.sprint_goal?.trim() || null,
        status: (input.status || 'planned') as any,
        started_at: input.status === 'active' ? new Date() : null,
        created_by: input.created_by,
      },
    });

    await this.prisma.activity_logs.create({
      data: {
        entity_type: 'PROJECT',
        entity_id: input.project_id,
        event: 'sprint_created',
        summary: `Sprint "${sprint.sprint_name}" was created.`,
        performed_by: input.created_by,
      },
    });

    return {
      sprint_id: sprint.sprint_id,
      project_id: sprint.project_id,
      sprint_name: sprint.sprint_name,
      start_date: sprint.start_date.toISOString().slice(0, 10),
      end_date: sprint.end_date.toISOString().slice(0, 10),
      sprint_goal: sprint.sprint_goal,
      status: sprint.status as SprintStatus,
      started_at: sprint.started_at ? sprint.started_at.toISOString() : null,
      completed_at: sprint.completed_at ? sprint.completed_at.toISOString() : null,
      total_tasks_count: 0,
      completed_tasks_count: 0,
      points_total: 0,
      points_todo: 0,
      points_in_progress: 0,
      points_done: 0,
      created_at: sprint.created_at.toISOString(),
      created_by: sprint.created_by,
    };
  }

  async getSprints(projectId: number): Promise<SprintEntity[]> {
    const rows = await this.prisma.project_sprints.findMany({
      where: { project_id: projectId, deleted_at: null },
      include: {
        tasks: {
          where: { deleted_at: null },
          select: { task_id: true, parent_task_id: true, stage: true, story_points: true },
        },
      },
      orderBy: { start_date: 'asc' },
    });

    return rows.map((s) => {
      const pts = computeStoryPointsSummary(
        s.tasks.map((t) => ({
          parent_task_id: t.parent_task_id,
          stage: t.stage,
          story_points: t.story_points != null ? Number(t.story_points) : null,
        })),
      );
      return {
        sprint_id: s.sprint_id,
        project_id: s.project_id,
        sprint_name: s.sprint_name,
        start_date: s.start_date.toISOString().slice(0, 10),
        end_date: s.end_date.toISOString().slice(0, 10),
        sprint_goal: s.sprint_goal,
        status: s.status as SprintStatus,
        started_at: (s as any).started_at ? (s as any).started_at.toISOString() : null,
        completed_at: (s as any).completed_at ? (s as any).completed_at.toISOString() : null,
        total_tasks_count: s.tasks.length,
        completed_tasks_count: s.tasks.filter((t) => t.stage === 'completed').length,
        ...pts,
        created_at: s.created_at.toISOString(),
        created_by: s.created_by,
      };
    });
  }

  async getBacklogSummary(projectId: number): Promise<BacklogSummaryEntity> {
    const rows = await this.prisma.tasks.findMany({
      where: {
        project_id: projectId,
        deleted_at: null,
        sprint_id: null,
        parent_task_id: null,
      },
      select: {
        parent_task_id: true,
        stage: true,
        story_points: true,
      },
    });
    const pts = computeStoryPointsSummary(
      rows.map((t) => ({
        parent_task_id: t.parent_task_id,
        stage: t.stage,
        story_points: t.story_points != null ? Number(t.story_points) : null,
      })),
    );
    return {
      project_id: projectId,
      total_tasks_count: rows.length,
      ...pts,
    };
  }

  async updateSprint(sprintId: number, input: UpdateSprintInput): Promise<SprintEntity> {
    const current = await this.prisma.project_sprints.findUnique({ where: { sprint_id: sprintId } });
    if (!current || current.deleted_at) {
      throw new NotFoundException('Sprint not found.');
    }
    if (input.status === 'active' && current.status === 'planned') {
      return this.startSprint(current.project_id, sprintId, {
        sprint_name: input.sprint_name,
        start_date: input.start_date,
        end_date: input.end_date,
        sprint_goal: input.sprint_goal,
        actor_emp_id: input.updated_by,
      });
    }

    const data: any = {
      updated_by: input.updated_by,
      updated_at: new Date(),
    };
    if (input.sprint_name) data.sprint_name = input.sprint_name.trim();
    if (input.start_date) data.start_date = new Date(input.start_date);
    if (input.end_date) data.end_date = new Date(input.end_date);
    if (input.sprint_goal !== undefined) data.sprint_goal = input.sprint_goal?.trim() || null;
    if (input.status) {
      data.status = input.status as any;
      if (input.status === 'completed' && !current.completed_at) {
        data.completed_at = new Date();
      }
    }

    const updated = await this.prisma.project_sprints.update({
      where: { sprint_id: sprintId },
      data,
      include: {
        tasks: {
          where: { deleted_at: null },
          select: { task_id: true, parent_task_id: true, stage: true, story_points: true },
        },
      },
    });

    const pts = computeStoryPointsSummary(
      updated.tasks.map((t) => ({
        parent_task_id: t.parent_task_id,
        stage: t.stage,
        story_points: t.story_points != null ? Number(t.story_points) : null,
      })),
    );

    return {
      sprint_id: updated.sprint_id,
      project_id: updated.project_id,
      sprint_name: updated.sprint_name,
      start_date: updated.start_date.toISOString().slice(0, 10),
      end_date: updated.end_date.toISOString().slice(0, 10),
      sprint_goal: updated.sprint_goal,
      status: updated.status as SprintStatus,
      started_at: (updated as any).started_at ? (updated as any).started_at.toISOString() : null,
      completed_at: (updated as any).completed_at ? (updated as any).completed_at.toISOString() : null,
      total_tasks_count: updated.tasks.length,
      completed_tasks_count: updated.tasks.filter((t) => t.stage === 'completed').length,
      ...pts,
      created_at: updated.created_at.toISOString(),
      created_by: updated.created_by,
    };
  }

  async startSprint(projectId: number, sprintId: number, input: StartSprintInput): Promise<SprintEntity> {
    await this.prisma.$transaction(async (tx) => {
      const sprint = await tx.project_sprints.findUnique({ where: { sprint_id: sprintId } });
      if (!sprint || sprint.deleted_at || sprint.project_id !== projectId) {
        throw new NotFoundException('Sprint not found in this project.');
      }
      if (sprint.status !== 'planned') {
        throw new BadRequestException(
          sprint.status === 'active' ? 'This sprint is already active.' : 'A completed sprint cannot be started.',
        );
      }

      const existingActive = await tx.project_sprints.findFirst({
        where: { project_id: projectId, deleted_at: null, status: 'active', sprint_id: { not: sprintId } },
        select: { sprint_id: true, sprint_name: true },
      });
      if (existingActive) {
        throw new BadRequestException(`Complete "${existingActive.sprint_name}" before starting another sprint.`);
      }

      const startedAt = new Date();
      const updateData: any = {
        status: 'active',
        started_at: startedAt,
        updated_at: startedAt,
        updated_by: input.actor_emp_id,
      };
      if (input.sprint_name !== undefined && input.sprint_name.trim()) {
        updateData.sprint_name = input.sprint_name.trim();
      }
      if (input.start_date) updateData.start_date = new Date(input.start_date);
      if (input.end_date) updateData.end_date = new Date(input.end_date);
      if (input.sprint_goal !== undefined) updateData.sprint_goal = input.sprint_goal?.trim() || null;

      const updatedSprint = await tx.project_sprints.update({
        where: { sprint_id: sprintId },
        data: updateData,
      });

      const parentTasks = await tx.tasks.findMany({
        where: { project_id: projectId, sprint_id: sprintId, parent_task_id: null, deleted_at: null },
        select: { task_id: true, story_points: true, stage: true },
      });

      if (parentTasks.length > 0) {
        await tx.sprint_scope_events.createMany({
          data: parentTasks.map((t) => ({
            sprint_id: sprintId,
            task_id: t.task_id,
            event_type: 'added',
            old_points: null,
            new_points: t.story_points ?? null,
            occurred_at: startedAt,
            actor_emp_id: input.actor_emp_id,
          })),
        });
        const alreadyDone = parentTasks.filter((t) => t.stage === 'completed');
        if (alreadyDone.length > 0) {
          await tx.sprint_scope_events.createMany({
            data: alreadyDone.map((t) => ({
              sprint_id: sprintId,
              task_id: t.task_id,
              event_type: 'completed',
              old_points: null,
              new_points: t.story_points ?? null,
              occurred_at: startedAt,
              actor_emp_id: input.actor_emp_id,
            })),
          });
        }
      }

      await tx.activity_logs.create({
        data: {
          entity_type: 'PROJECT',
          entity_id: projectId,
          event: 'sprint_started',
          summary: `Sprint "${updatedSprint.sprint_name}" was started.`,
          performed_by: input.actor_emp_id,
        },
      });
    });

    const fresh = (await this.getSprints(projectId)).find((s) => s.sprint_id === sprintId)!;
    return fresh;
  }

  private async getTopLevelRanksLocked(
    tx: any,
    projectId: number,
    sprintId: number | null,
  ): Promise<Array<{ task_id: number; rank: string | null }>> {
    return tx.$queryRawUnsafe(
      `SELECT task_id, rank
       FROM tasks
       WHERE deleted_at IS NULL
         AND parent_task_id IS NULL
         AND project_id = $1
         AND sprint_id IS NOT DISTINCT FROM $2
       ORDER BY rank ASC NULLS LAST, created_at DESC, task_id DESC
       FOR UPDATE;`,
      projectId,
      sprintId,
    );
  }

  private async rebalanceRanks(tx: any, orderedTaskIds: number[], actorId: number): Promise<string[]> {
    const ranks = generateBalancedRanks(orderedTaskIds.length);
    for (let i = 0; i < orderedTaskIds.length; i += 1) {
      await tx.$executeRawUnsafe(
        `UPDATE tasks
         SET rank = $1, updated_at = NOW(), updated_by = $2
         WHERE task_id = $3 AND rank IS DISTINCT FROM $1;`,
        ranks[i],
        actorId,
        orderedTaskIds[i],
      );
    }
    return ranks;
  }

  private async computeAppendRank(
    tx: any,
    projectId: number,
    sprintId: number | null,
    actorId: number,
    excludeTaskId?: number,
  ): Promise<string> {
    const locked = await this.getTopLevelRanksLocked(tx, projectId, sprintId);
    const peers = excludeTaskId != null ? locked.filter((r) => r.task_id !== excludeTaskId) : locked;
    if (peers.length === 0) {
      return generateBalancedRanks(1)[0];
    }
    if (peers.some((p) => !p.rank)) {
      const fresh = await this.rebalanceRanks(
        tx,
        peers.map((p) => p.task_id),
        actorId,
      );
      const step = rankBetween(fresh[fresh.length - 1] ?? null, null);
      if (!step.needsRebalance) return step.rank;
    }
    const tail = peers[peers.length - 1]?.rank ?? null;
    const step = rankBetween(tail, null);
    if (!step.needsRebalance) return step.rank;
    const allRanks = generateBalancedRanks(peers.length + 1);
    for (let i = 0; i < peers.length; i += 1) {
      await tx.$executeRawUnsafe(
        `UPDATE tasks
         SET rank = $1, updated_at = NOW(), updated_by = $2
         WHERE task_id = $3 AND rank IS DISTINCT FROM $1;`,
        allRanks[i],
        actorId,
        peers[i].task_id,
      );
    }
    return allRanks[peers.length];
  }

  async moveTaskToSprint(projectId: number, taskId: number, sprintId: number | null, actorId: number): Promise<void> {
    const task = await this.prisma.tasks.findUnique({ where: { task_id: taskId } });
    if (!task || task.deleted_at || task.project_id !== projectId) {
      throw new NotFoundException('Task not found in this project.');
    }
    if (task.parent_task_id) {
      throw new BadRequestException('A sub-task moves together with its parent task.');
    }
    let sprintName = 'Backlog';
    if (sprintId !== null) {
      const sprint = await this.prisma.project_sprints.findUnique({ where: { sprint_id: sprintId } });
      if (!sprint || sprint.deleted_at || sprint.project_id !== projectId) {
        throw new BadRequestException('Please select a Sprint of this project.');
      }
      if (sprint.status === 'completed') {
        throw new BadRequestException('Tasks cannot be moved into a completed sprint.');
      }
      sprintName = sprint.sprint_name;
    }
    const eventIds: number[] = [];
    await this.prisma.$transaction(async (tx) => {
      if (task.sprint_id !== sprintId) {
        await this.enqueueSprintChangedTx(tx, eventIds, projectId, taskId, actorId, task.sprint_id, sprintId);
        const pts = task.story_points != null ? Number(task.story_points) : null;
        if (task.sprint_id != null) {
          await recordActiveSprintScopeEventTx(tx, {
            sprintId: task.sprint_id,
            taskId,
            parentTaskId: task.parent_task_id,
            eventType: 'removed',
            oldPoints: pts,
            actorEmpId: actorId,
          });
        }
        if (sprintId != null) {
          await recordActiveSprintScopeEventTx(tx, {
            sprintId,
            taskId,
            parentTaskId: task.parent_task_id,
            eventType: 'added',
            newPoints: pts,
            actorEmpId: actorId,
          });
        }
        const nextRank = await this.computeAppendRank(tx, projectId, sprintId, actorId, taskId);
        await tx.tasks.update({
          where: { task_id: taskId },
          data: { sprint_id: sprintId, rank: nextRank, updated_at: new Date(), updated_by: actorId },
        });
        await tx.tasks.updateMany({
          where: { parent_task_id: taskId, deleted_at: null },
          data: { sprint_id: sprintId, updated_at: new Date(), updated_by: actorId },
        });
      }
      await tx.activity_logs.create({
        data: {
          entity_type: 'PROJECT',
          entity_id: projectId,
          event: 'task_sprint_changed',
          summary: `Task ${task.task_code} was moved to ${sprintName}.`,
          performed_by: actorId,
        },
      });
    });
    this.automationDispatch?.dispatch(eventIds);
  }

  async rankTask(input: RankProjectTaskInput): Promise<RankProjectTaskResult> {
    const eventIds: number[] = [];
    const ranked = await this.prisma.$transaction(async (tx) => {
      const taskRows: any[] = await tx.$queryRawUnsafe(
        `SELECT task_id, task_code, project_id, sprint_id, parent_task_id, stage, rank, story_points
         FROM tasks
         WHERE task_id = $1 AND deleted_at IS NULL
         FOR UPDATE;`,
        input.task_id,
      );
      const task = taskRows[0];
      if (!task || task.project_id !== input.project_id) {
        throw new NotFoundException('Task not found in this project.');
      }
      if (task.parent_task_id != null) {
        throw new BadRequestException('Sub-tasks cannot be ranked independently.');
      }
      if (input.before_task_id != null && input.after_task_id != null && input.before_task_id === input.after_task_id) {
        throw new BadRequestException('before_task_id and after_task_id must be distinct.');
      }
      if (input.before_task_id === input.task_id || input.after_task_id === input.task_id) {
        throw new BadRequestException('Cannot rank a task relative to itself.');
      }

      const targetSprintId = input.sprint_id !== undefined ? input.sprint_id : task.sprint_id;
      const movedSprint = targetSprintId !== task.sprint_id;
      let targetSprintName = 'Backlog';

      if (movedSprint) {
        if (task.stage === 'completed') {
          throw new BadRequestException('Completed tasks cannot be moved between sprints or backlog.');
        }
        if (task.sprint_id !== null) {
          const srcSprint = await tx.project_sprints.findUnique({ where: { sprint_id: task.sprint_id } });
          if (srcSprint && !srcSprint.deleted_at && srcSprint.status === 'completed') {
            throw new BadRequestException('Tasks cannot be moved out of a completed sprint.');
          }
        }
      }

      if (targetSprintId !== null) {
        const sprint = await tx.project_sprints.findUnique({ where: { sprint_id: targetSprintId } });
        if (!sprint || sprint.deleted_at || sprint.project_id !== input.project_id) {
          throw new BadRequestException('Please select a Sprint of this project.');
        }
        if (movedSprint && sprint.status === 'completed') {
          throw new BadRequestException('Tasks cannot be moved into a completed sprint.');
        }
        targetSprintName = sprint.sprint_name;
      }

      const groupRows = await this.getTopLevelRanksLocked(tx, input.project_id, targetSprintId);
      const peers = groupRows.filter((r) => r.task_id !== input.task_id);

      let insertIdx = peers.length;
      let prevIdx = -1;
      let nextIdx = peers.length;

      if (input.after_task_id != null) {
        prevIdx = peers.findIndex((r) => r.task_id === input.after_task_id);
        if (prevIdx === -1) {
          throw new BadRequestException('after_task_id is not a top-level task in the target list.');
        }
      }
      if (input.before_task_id != null) {
        nextIdx = peers.findIndex((r) => r.task_id === input.before_task_id);
        if (nextIdx === -1) {
          throw new BadRequestException('before_task_id is not a top-level task in the target list.');
        }
      }

      if (input.after_task_id != null && input.before_task_id != null) {
        if (prevIdx >= nextIdx) {
          throw new BadRequestException('after_task_id must precede before_task_id in the target list.');
        }
        insertIdx = nextIdx;
      } else if (input.after_task_id != null) {
        insertIdx = prevIdx + 1;
        prevIdx = insertIdx - 1;
        nextIdx = insertIdx;
      } else if (input.before_task_id != null) {
        insertIdx = nextIdx;
        prevIdx = insertIdx - 1;
        nextIdx = insertIdx;
      } else {
        insertIdx = peers.length;
        prevIdx = peers.length - 1;
        nextIdx = peers.length;
      }

      const prevRow = prevIdx >= 0 ? peers[prevIdx] : null;
      const nextRow = nextIdx < peers.length ? peers[nextIdx] : null;

      let rebalanced = false;
      let newRank: string;

      const hasUnrankedPeer = peers.some((p) => !p.rank);
      if (hasUnrankedPeer) {
        const orderedIds = [
          ...peers.slice(0, insertIdx).map((p) => p.task_id),
          input.task_id,
          ...peers.slice(insertIdx).map((p) => p.task_id),
        ];
        const freshRanks = await this.rebalanceRanks(tx, orderedIds, input.actor_emp_id);
        newRank = freshRanks[insertIdx];
        rebalanced = true;
      } else {
        const step = rankBetween(prevRow?.rank ?? null, nextRow?.rank ?? null);
        if (step.needsRebalance) {
          const orderedIds = [
            ...peers.slice(0, insertIdx).map((p) => p.task_id),
            input.task_id,
            ...peers.slice(insertIdx).map((p) => p.task_id),
          ];
          const freshRanks = await this.rebalanceRanks(tx, orderedIds, input.actor_emp_id);
          newRank = freshRanks[insertIdx];
          rebalanced = true;
        } else {
          newRank = step.rank;
          await tx.$executeRawUnsafe(
            `UPDATE tasks
             SET rank = $1, updated_at = NOW(), updated_by = $2
             WHERE task_id = $3 AND rank IS DISTINCT FROM $1;`,
            newRank,
            input.actor_emp_id,
            input.task_id,
          );
        }
      }

      if (movedSprint) {
        const pts = task.story_points != null ? Number(task.story_points) : null;
        if (task.sprint_id != null) {
          await recordActiveSprintScopeEventTx(tx, {
            sprintId: task.sprint_id,
            taskId: input.task_id,
            parentTaskId: null,
            eventType: 'removed',
            oldPoints: pts,
            actorEmpId: input.actor_emp_id,
          });
        }
        if (targetSprintId != null) {
          await recordActiveSprintScopeEventTx(tx, {
            sprintId: targetSprintId,
            taskId: input.task_id,
            parentTaskId: null,
            eventType: 'added',
            newPoints: pts,
            actorEmpId: input.actor_emp_id,
          });
        }
        await tx.tasks.updateMany({
          where: { OR: [{ task_id: input.task_id }, { parent_task_id: input.task_id }], deleted_at: null },
          data: { sprint_id: targetSprintId, updated_at: new Date(), updated_by: input.actor_emp_id },
        });
        await tx.activity_logs.create({
          data: {
            entity_type: 'PROJECT',
            entity_id: input.project_id,
            event: 'task_sprint_changed',
            summary: `Task ${task.task_code} was moved to ${targetSprintName}.`,
            performed_by: input.actor_emp_id,
          },
        });
        await this.enqueueSprintChangedTx(
          tx,
          eventIds,
          input.project_id,
          input.task_id,
          input.actor_emp_id,
          task.sprint_id,
          targetSprintId,
        );
      }

      return {
        task_id: input.task_id,
        sprint_id: targetSprintId,
        rank: newRank,
        rebalanced,
        moved_sprint: movedSprint,
      };
    });
    this.automationDispatch?.dispatch(eventIds);
    return ranked;
  }

  async completeSprint(
    projectId: number,
    sprintId: number,
    moveToSprintId: number | null,
    actorId: number,
  ): Promise<{ sprint: SprintEntity; moved_tasks: number }> {
    const sprint = await this.prisma.project_sprints.findUnique({ where: { sprint_id: sprintId } });
    if (!sprint || sprint.deleted_at || sprint.project_id !== projectId) {
      throw new NotFoundException('Sprint not found in this project.');
    }
    if (sprint.status === 'completed') {
      throw new BadRequestException('This sprint is already completed.');
    }
    let target = 'the backlog';
    if (moveToSprintId !== null) {
      if (moveToSprintId === sprintId) {
        throw new BadRequestException('Choose a different sprint for the unfinished tasks.');
      }
      const next = await this.prisma.project_sprints.findUnique({ where: { sprint_id: moveToSprintId } });
      if (!next || next.deleted_at || next.project_id !== projectId) {
        throw new BadRequestException('Please select a Sprint of this project.');
      }
      if (next.status === 'completed') {
        throw new BadRequestException('Unfinished tasks cannot move into a completed sprint.');
      }
      target = next.sprint_name;
    }

    const moved = await this.prisma.$transaction(async (tx) => {
      const unfinishedParents: Array<{ task_id: number; story_points: any }> = await tx.$queryRawUnsafe(
        `SELECT task_id, story_points
         FROM tasks
         WHERE sprint_id = $1
           AND deleted_at IS NULL
           AND parent_task_id IS NULL
           AND stage <> 'completed'
         ORDER BY rank ASC NULLS LAST, created_at DESC, task_id DESC
         FOR UPDATE;`,
        sprintId,
      );
      const targetGroup = await this.getTopLevelRanksLocked(tx, projectId, moveToSprintId);
      const movedParentIds = unfinishedParents.map((p) => p.task_id);
      if (movedParentIds.length > 0) {
        for (const p of unfinishedParents) {
          const pts = p.story_points != null ? Number(p.story_points) : null;
          if (moveToSprintId != null) {
            await recordActiveSprintScopeEventTx(tx, {
              sprintId: moveToSprintId,
              taskId: p.task_id,
              parentTaskId: null,
              eventType: 'added',
              newPoints: pts,
              actorEmpId: actorId,
            });
          }
        }
        let curTail = targetGroup[targetGroup.length - 1]?.rank ?? null;
        let needFullRebalance = targetGroup.some((t) => !t.rank);
        const computed: string[] = [];
        if (!needFullRebalance) {
          for (let i = 0; i < movedParentIds.length; i += 1) {
            const step = rankBetween(curTail, null);
            if (step.needsRebalance) {
              needFullRebalance = true;
              break;
            }
            computed.push(step.rank);
            curTail = step.rank;
          }
        }
        if (needFullRebalance) {
          const allIds = [...targetGroup.map((t) => t.task_id), ...movedParentIds];
          const allRanks = await this.rebalanceRanks(tx, allIds, actorId);
          for (let i = 0; i < movedParentIds.length; i += 1) {
            await tx.tasks.update({
              where: { task_id: movedParentIds[i] },
              data: { sprint_id: moveToSprintId, rank: allRanks[targetGroup.length + i], updated_at: new Date(), updated_by: actorId },
            });
          }
        } else {
          for (let i = 0; i < movedParentIds.length; i += 1) {
            await tx.tasks.update({
              where: { task_id: movedParentIds[i] },
              data: { sprint_id: moveToSprintId, rank: computed[i], updated_at: new Date(), updated_by: actorId },
            });
          }
        }
      }
      const res = await tx.tasks.updateMany({
        where: { sprint_id: sprintId, deleted_at: null, stage: { not: 'completed' } },
        data: { sprint_id: moveToSprintId, updated_at: new Date(), updated_by: actorId },
      });
      const completedAt = new Date();
      await tx.project_sprints.update({
        where: { sprint_id: sprintId },
        data: { status: 'completed', completed_at: completedAt, updated_at: completedAt, updated_by: actorId },
      });
      await tx.activity_logs.create({
        data: {
          entity_type: 'PROJECT',
          entity_id: projectId,
          event: 'sprint_completed',
          summary: `Sprint "${sprint.sprint_name}" was completed.${res.count ? ` ${res.count} unfinished task(s) moved to ${target}.` : ''}`,
          performed_by: actorId,
        },
      });
      return res.count;
    });

    const fresh = (await this.getSprints(projectId)).find((x) => x.sprint_id === sprintId)!;
    return { sprint: fresh, moved_tasks: moved };
  }

  async createProjectTask(input: CreateProjectTaskInput): Promise<ProjectTaskEntity> {
    return this.prisma.$transaction(async (tx) => {
      const project = await tx.projects.findUnique({
        where: { project_id: input.project_id },
      });
      if (!project || project.deleted_at) {
        throw new NotFoundException('Project not found.');
      }

      // Jira-style key from the project's own counter, e.g. PWA-12
      const taskCode = await nextProjectIssueKeyTx(tx, input.project_id);

      const targetSprintId = input.sprint_id || null;
      const appendRank = await this.computeAppendRank(tx, input.project_id, targetSprintId, input.created_by);

      const created = await tx.tasks.create({
        data: {
          task_code: taskCode,
          title: input.title.trim(),
          description: input.description?.trim() || null,
          priority: (input.priority || 'medium') as any,
          project_id: input.project_id,
          sprint_id: targetSprintId,
          fix_version_id: input.fix_version_id ?? null,
          rank: appendRank,
          due_date: input.due_date ? new Date(input.due_date) : null,
          allocated_minutes: input.allocated_minutes || null,
          created_by: input.created_by,
          source: 'project',
          stage: 'assigned',
        },
        include: {
          project_sprints: true,
        },
      });

      // Assignees
      if (input.assignee_ids && input.assignee_ids.length > 0) {
        await tx.task_assignees.createMany({
          data: Array.from(new Set(input.assignee_ids)).map((empId) => ({
            task_id: created.task_id,
            employee_id: empId,
            created_by: input.created_by,
          })),
        });
      }

      // Task history
      await tx.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: created.task_id,
          event: 'created',
          summary: `Project task created for ${project.project_name}`,
          details: { to_stage: 'assigned' },
          performed_by: input.created_by,
        },
      });

      // Project activity log
      await tx.activity_logs.create({
        data: {
          entity_type: 'PROJECT',
          entity_id: input.project_id,
          event: 'task_created',
          summary: `Task "${created.title}" (${taskCode}) was added to project.`,
          performed_by: input.created_by,
        },
      });

      await recordActiveSprintScopeEventTx(tx, {
        sprintId: targetSprintId,
        taskId: created.task_id,
        parentTaskId: null,
        eventType: 'added',
        actorEmpId: input.created_by,
      });

      // Fetch full assignees
      const assignees = await tx.task_assignees.findMany({
        where: { task_id: created.task_id, deleted_at: null },
        include: {
          employees_task_assignees_employee_idToemployees: {
            select: { emp_id: true, name: true, email: true, profile_picture: true },
          },
        },
      });

      return {
        task_id: created.task_id,
        task_code: created.task_code,
        project_id: created.project_id!,
        sprint_id: created.sprint_id,
        sprint_name: created.project_sprints?.sprint_name ?? null,
        title: created.title,
        description: created.description,
        priority: created.priority,
        rank: created.rank ?? null,
        stage: created.stage,
        status: created.stage,
        progress_percentage: created.stage === 'completed' ? 100 : created.stage === 'in_progress' ? 50 : 0,
        due_date: created.due_date ? created.due_date.toISOString().slice(0, 10) : null,
        start_date: null,
        allocated_minutes: created.allocated_minutes,
        logged_seconds: 0,
        time_by_employee: [],
        assignees: assignees.map((a) => {
          const emp = a.employees_task_assignees_employee_idToemployees;
          return {
            emp_id: emp.emp_id,
            name: emp.name,
            email: emp.email,
            profile_picture: emp.profile_picture,
          };
        }),
        created_at: created.created_at.toISOString(),
      };
    }, ISSUE_CREATE_TX);
  }

  async getSprintTasks(projectId: number, sprintId?: number): Promise<ProjectTaskEntity[]> {
    const where: any = {
      project_id: projectId,
      deleted_at: null,
    };
    if (sprintId) {
      where.sprint_id = sprintId;
    }

    const rows = await this.prisma.tasks.findMany({
      where,
      include: {
        project_sprints: true,
        issue_type_lookup: true,
        project_epics: true,
        project_versions: true,
        tasks: { select: { project_epics: true, project_versions: true } },
        task_label_assignments: {
          where: { deleted_at: null, project_labels: { deleted_at: null } },
          include: { project_labels: true },
        },
        task_components: {
          where: { deleted_at: null, project_components: { deleted_at: null } },
          include: { project_components: { select: { component_id: true, name: true } } },
        },
        task_assignees: {
          where: { deleted_at: null },
          include: {
            employees_task_assignees_employee_idToemployees: {
              select: { emp_id: true, name: true, email: true, profile_picture: true },
            },
          },
        },
      },
      orderBy: [{ rank: { sort: 'asc', nulls: 'last' } }, { created_at: 'desc' }, { task_id: 'desc' }],
    });

    const empNameIds = Array.from(
      new Set([
        ...rows.map((t) => t.qa_assignee_id).filter((x): x is number => x != null),
        ...rows.map((t) => t.created_by).filter((x): x is number => x != null),
      ]),
    );
    const empNames = new Map<number, string>(
      empNameIds.length
        ? (
            await this.prisma.employees.findMany({
              where: { emp_id: { in: empNameIds } },
              select: { emp_id: true, name: true },
            })
          ).map((x) => [x.emp_id, x.name] as [number, string])
        : [],
    );

    const rowIds = rows.map((t) => t.task_id);
    const blockedByMap = new Map<number, string[]>();
    const attachmentCountMap = new Map<number, number>();
    const timeByTaskMap = new Map<number, ProjectTaskEntity['time_by_employee']>();
    const loggedMinutesByTask = new Map<number, number>();
    const categoryTotalsByTask = new Map<number, { development_minutes: number; qa_minutes: number; bug_fix_minutes: number; total_minutes: number }>();
    if (rowIds.length > 0) {
      const [blockerRows, workLogByEmpRows, workLogCatRows, attachmentCountRows] = await Promise.all([
        this.prisma.task_links.findMany({
          where: {
            target_task_id: { in: rowIds },
            deleted_at: null,
            master_lookup: {
              lookup_type: 'task_link_type',
              code: 'blocks',
              deleted_at: null,
            },
            tasks_task_links_source_task_idTotasks: {
              deleted_at: null,
              stage: { not: 'completed' },
            },
          },
          select: {
            target_task_id: true,
            tasks_task_links_source_task_idTotasks: {
              select: { task_code: true },
            },
          },
        }),
        this.prisma.$queryRaw<Array<{ task_id: number; employee_id: number; employee_name: string; minutes: number; dev: number; qa: number; bug: number }>>`
          SELECT
            w.task_id::int AS task_id,
            w.employee_id::int AS employee_id,
            e.name AS employee_name,
            COALESCE(SUM(w.duration_minutes), 0)::int AS minutes,
            COALESCE(SUM(w.duration_minutes) FILTER (WHERE w.category = 'development'), 0)::int AS dev,
            COALESCE(SUM(w.duration_minutes) FILTER (WHERE w.category = 'qa'), 0)::int AS qa,
            COALESCE(SUM(w.duration_minutes) FILTER (WHERE w.category = 'bug_fix'), 0)::int AS bug
          FROM task_work_logs w
          JOIN employees e ON e.emp_id = w.employee_id
          WHERE w.deleted_at IS NULL AND w.task_id = ANY(${rowIds}::int[])
          GROUP BY w.task_id, w.employee_id, e.name
        `,
        this.prisma.$queryRaw<Array<{ task_id: number; development_minutes: number; qa_minutes: number; bug_fix_minutes: number; total_minutes: number }>>`
          SELECT
            task_id::int AS task_id,
            COALESCE(SUM(duration_minutes) FILTER (WHERE category = 'development'), 0)::int AS development_minutes,
            COALESCE(SUM(duration_minutes) FILTER (WHERE category = 'qa'), 0)::int AS qa_minutes,
            COALESCE(SUM(duration_minutes) FILTER (WHERE category = 'bug_fix'), 0)::int AS bug_fix_minutes,
            COALESCE(SUM(duration_minutes), 0)::int AS total_minutes
          FROM task_work_logs
          WHERE deleted_at IS NULL AND task_id = ANY(${rowIds}::int[])
          GROUP BY task_id
        `,
        this.prisma.attachments.groupBy({
          by: ['entity_id'],
          where: {
            entity_type: 'TASK',
            entity_id: { in: rowIds },
            deleted_at: null,
          },
          _count: { attachment_id: true },
        }),
      ]);
      for (const ac of attachmentCountRows) {
        attachmentCountMap.set(ac.entity_id, ac._count.attachment_id);
      }
      for (const b of blockerRows) {
        const list = blockedByMap.get(b.target_task_id) ?? [];
        const code = b.tasks_task_links_source_task_idTotasks?.task_code;
        if (code && !list.includes(code)) list.push(code);
        blockedByMap.set(b.target_task_id, list);
      }
      for (const list of blockedByMap.values()) {
        list.sort();
      }
      for (const w of workLogByEmpRows) {
        if (!(w.minutes > 0)) continue;
        const list = timeByTaskMap.get(w.task_id) ?? [];
        list.push({
          employee_id: w.employee_id,
          employee_name: w.employee_name ?? '',
          seconds: w.minutes * 60,
          development_seconds: w.dev * 60,
          qa_seconds: w.qa * 60,
          bug_fix_seconds: w.bug * 60,
        });
        timeByTaskMap.set(w.task_id, list);
      }
      for (const c of workLogCatRows) {
        loggedMinutesByTask.set(c.task_id, c.total_minutes);
        categoryTotalsByTask.set(c.task_id, {
          development_minutes: c.development_minutes,
          qa_minutes: c.qa_minutes,
          bug_fix_minutes: c.bug_fix_minutes,
          total_minutes: c.total_minutes,
        });
      }
    }

    return rows.map((t) => {
      const activeEpic =
        t.parent_task_id != null
          ? (t as any).tasks?.project_epics
          : (t as any).project_epics;
      const epicObj = activeEpic && activeEpic.deleted_at == null ? activeEpic : null;
      const activeVersion =
        t.parent_task_id != null
          ? (t as any).tasks?.project_versions
          : (t as any).project_versions;
      const versionObj = activeVersion && activeVersion.deleted_at == null ? activeVersion : null;
      return {
      task_id: t.task_id,
      task_code: t.task_code,
      project_id: t.project_id!,
      sprint_id: t.sprint_id,
      sprint_name: t.project_sprints?.sprint_name ?? null,
      parent_task_id: t.parent_task_id,
      title: t.title,
      description: t.description,
      priority: t.priority,
      stage: t.stage,
      status: t.stage,
      progress_percentage: t.stage === 'completed' ? 100 : t.stage === 'in_progress' || t.stage === 'in_qa' ? 50 : 0,
      start_date: t.start_date ? t.start_date.toISOString().slice(0, 10) : null,
      due_date: t.due_date ? t.due_date.toISOString().slice(0, 10) : null,
      allocated_minutes: t.allocated_minutes,
      remaining_estimate_minutes: (t as any).remaining_estimate_minutes ?? null,
      effective_remaining_minutes: (() => {
        const logged = loggedMinutesByTask.get(t.task_id) ?? 0;
        const rem = (t as any).remaining_estimate_minutes;
        if (rem != null) return Math.max(0, Number(rem));
        if (t.allocated_minutes != null && t.allocated_minutes > 0) {
          return Math.max(0, t.allocated_minutes - logged);
        }
        return 0;
      })(),
      qa_estimate_minutes: (t as any).qa_estimate_minutes ?? null,
      overrun_notified_at: (t as any).overrun_notified_at ? new Date((t as any).overrun_notified_at).toISOString() : null,
      is_over_estimate: Boolean(
        t.allocated_minutes != null &&
          t.allocated_minutes > 0 &&
          (loggedMinutesByTask.get(t.task_id) ?? 0) > t.allocated_minutes,
      ),
      story_points: (t as any).story_points != null ? Number((t as any).story_points) : null,
      ...resolveDerivedIssueType({
        parentTaskId: t.parent_task_id,
        issueTypeId: (t as any).issue_type_id ?? null,
        lookupCode: (t as any).issue_type_lookup?.code ?? null,
        lookupLabel: (t as any).issue_type_lookup?.label ?? null,
      }),
      epic_id: epicObj?.epic_id ?? null,
      epic_key: epicObj?.epic_key ?? null,
      epic_name: epicObj?.name ?? null,
      epic_color: epicObj?.color ?? null,
      fix_version_id: versionObj?.version_id ?? null,
      fix_version_name: versionObj?.name ?? null,
      rank: t.rank ?? null,
      qa_assignee_id: t.qa_assignee_id ?? null,
      review_note: t.review_note ?? null,
      qa_assignee_name: t.qa_assignee_id != null ? empNames.get(t.qa_assignee_id) ?? null : null,
      created_by: t.created_by ?? null,
      created_by_name: t.created_by != null ? empNames.get(t.created_by) ?? null : null,
      logged_seconds: (loggedMinutesByTask.get(t.task_id) ?? 0) * 60,
      time_by_employee: timeByTaskMap.get(t.task_id) ?? [],
      category_totals: categoryTotalsByTask.get(t.task_id) ?? {
        development_minutes: 0,
        qa_minutes: 0,
        bug_fix_minutes: 0,
        total_minutes: 0,
      },
      assignees: t.task_assignees.map((a) => {
        const emp = a.employees_task_assignees_employee_idToemployees;
        return {
          emp_id: emp.emp_id,
          name: emp.name,
          email: emp.email,
          profile_picture: emp.profile_picture,
        };
      }),
      labels: ((t as any).task_label_assignments || [])
        .filter((a: any) => a.project_labels && a.project_labels.deleted_at === null)
        .map((a: any) => ({
          label_id: a.project_labels.label_id,
          project_id: a.project_labels.project_id,
          name: a.project_labels.name,
          color: a.project_labels.color,
          description: a.project_labels.description ?? null,
        }))
        .sort((x: any, y: any) => x.name.localeCompare(y.name)),
      components: ((t as any).task_components || [])
        .filter((tc: any) => tc.project_components)
        .map((tc: any) => ({
          component_id: tc.project_components.component_id,
          name: tc.project_components.name,
        }))
        .sort((x: any, y: any) => x.name.localeCompare(y.name)),
      is_blocked: (blockedByMap.get(t.task_id)?.length ?? 0) > 0,
      blocked_by_count: blockedByMap.get(t.task_id)?.length ?? 0,
      blocked_by_codes: blockedByMap.get(t.task_id) ?? [],
      attachment_count: attachmentCountMap.get(t.task_id) ?? 0,
      created_at: t.created_at.toISOString(),
    };
    });
  }

  async getDeliveryCounts(projectId: number): Promise<import('../../domain/services/delivery').DeliveryCounts> {
    const today = new Date(new Date().toISOString().slice(0, 10));
    const rootOpen = { project_id: projectId, deleted_at: null, parent_task_id: null, stage: { not: 'completed' as const } };
    const [openSprints, openIssues, openBugs, overdueIssues, rows, loggedRows] = await Promise.all([
      this.prisma.project_sprints.count({ where: { project_id: projectId, deleted_at: null, status: { not: 'completed' } } }),
      this.prisma.tasks.count({ where: rootOpen }),
      this.prisma.project_bugs.count({ where: { project_id: projectId, deleted_at: null, status: { notIn: ['done', 'not_a_bug'] as any } } }),
      this.prisma.tasks.count({ where: { ...rootOpen, due_date: { lt: today } } }),
      this.prisma.tasks.findMany({
        where: { project_id: projectId, deleted_at: null, parent_task_id: null },
        select: { allocated_minutes: true },
      }),
      this.prisma.$queryRaw<Array<{ minutes: number }>>`
        SELECT COALESCE(SUM(w.duration_minutes), 0)::int AS minutes
        FROM task_work_logs w
        JOIN tasks t ON t.task_id = w.task_id AND t.deleted_at IS NULL
        WHERE w.deleted_at IS NULL AND t.project_id = ${projectId}
      `,
    ]);
    return {
      openSprints,
      openIssues,
      openBugs,
      overdueIssues,
      estimatedMinutes: rows.reduce((n, r) => n + (r.allocated_minutes || 0), 0),
      loggedSeconds: (loggedRows[0]?.minutes ?? 0) * 60,
    };
  }

  /** The CRM client whose company has this name (the one the project is built for), so that client's login can see the project. */
  private async clientIdByName(db: { clients: PrismaService['clients'] }, name?: string | null): Promise<number | null> {
    const wanted = name?.trim();
    if (!wanted) return null;
    const rows = await db.clients.findMany({
      where: { deleted_at: null, companies: { name: { equals: wanted, mode: 'insensitive' }, deleted_at: null } },
      select: { client_id: true },
      take: 2,
    });
    return rows.length === 1 ? rows[0]!.client_id : null;
  }

  async getClientOptions(): Promise<Array<{ client_id: number; client_code: string | null; name: string }>> {
    const rows = await this.prisma.clients.findMany({
      where: { deleted_at: null },
      include: { companies: { select: { name: true } } },
    });
    return rows
      .map((r) => ({ client_id: r.client_id, client_code: r.client_code, name: r.companies.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async getTaskCodesFor(projectId: number, empId: number): Promise<string[]> {
    const rows = await this.prisma.tasks.findMany({
      where: {
        project_id: projectId,
        deleted_at: null,
        OR: [{ lead_employee_id: empId }, { qa_assignee_id: empId }, { task_assignees: { some: { employee_id: empId, deleted_at: null } } }],
      },
      select: {
        task_code: true,
        legacy_task_code: true,
        task_key_history: { select: { old_task_code: true } },
      },
    });
    const codes: string[] = [];
    for (const r of rows) {
      codes.push(r.task_code);
      if (r.legacy_task_code) codes.push(r.legacy_task_code);
      for (const h of r.task_key_history) codes.push(h.old_task_code);
    }
    return codes;
  }

  async updateProject(
    projectId: number,
    input: UpdateProjectInput,
    actorEmpId: number,
  ): Promise<ProjectEntity> {
    const existing = await this.prisma.projects.findUnique({
      where: { project_id: projectId },
    });
    if (!existing || existing.deleted_at) {
      throw new NotFoundException('Project not found.');
    }

    return this.prisma.$transaction(async (tx) => {
      const dataToUpdate: any = {};
      if (input.project_name !== undefined) dataToUpdate.project_name = input.project_name.trim();
      if (input.project_type !== undefined) dataToUpdate.project_type = input.project_type as any;
      if (input.category !== undefined) dataToUpdate.category = input.category as any;
      if (input.other_category !== undefined) dataToUpdate.other_category = input.other_category?.trim() || null;
      if (input.project_status !== undefined) dataToUpdate.project_status = input.project_status as any;
      if (input.start_date !== undefined) dataToUpdate.start_date = new Date(input.start_date);
      if (input.deadline !== undefined) dataToUpdate.deadline = new Date(input.deadline);
      if (input.project_manager_id !== undefined) dataToUpdate.project_manager_id = input.project_manager_id;
      if (input.client_name !== undefined) {
        dataToUpdate.client_name = input.client_name?.trim() || null;
        dataToUpdate.client_id = await this.clientIdByName(this.prisma, input.client_name);
      }
      if (input.lead_received_date !== undefined) {
        dataToUpdate.lead_received_date = input.lead_received_date ? new Date(input.lead_received_date) : null;
      }
      if (input.project_approved_date !== undefined) {
        dataToUpdate.project_approved_date = input.project_approved_date ? new Date(input.project_approved_date) : null;
      }
      if (input.tech_frontend !== undefined) dataToUpdate.tech_frontend = input.tech_frontend?.trim() || null;
      if (input.tech_backend !== undefined) dataToUpdate.tech_backend = input.tech_backend?.trim() || null;
      if (input.tech_cloud !== undefined) dataToUpdate.tech_cloud = input.tech_cloud?.trim() || null;
      if (input.tech_database !== undefined) dataToUpdate.tech_database = input.tech_database?.trim() || null;
      if (input.description !== undefined) dataToUpdate.description = input.description?.trim() || null;

      if (Object.keys(dataToUpdate).length > 0) {
        await tx.projects.update({
          where: { project_id: projectId },
          data: dataToUpdate,
        });
      }

      // Update members if member_ids provided
      if (input.member_ids !== undefined) {
        const pmId = input.project_manager_id ?? existing.project_manager_id;
        const allMemberIds = Array.from(new Set([...input.member_ids, pmId]));
        await tx.project_members.deleteMany({
          where: { project_id: projectId },
        });
        await tx.project_members.createMany({
          data: allMemberIds.map((empId) => ({
            project_id: projectId,
            employee_id: empId,
            role_in_project: empId === pmId ? 'manager' : 'member',
            created_by: actorEmpId,
          })),
        });
      }

      // Update deployment if provided
      if (input.deployment !== undefined) {
        const depData: any = {
          vercel_account: input.deployment.vercel_account?.trim() || null,
          vercel_link: input.deployment.vercel_link?.trim() || null,
          domain_link: input.deployment.domain_link?.trim() || null,
          storage_account: input.deployment.storage_account?.trim() || null,
          deployment_date: input.deployment.deployment_date ? new Date(input.deployment.deployment_date) : null,
          go_live_date: input.deployment.go_live_date ? new Date(input.deployment.go_live_date) : null,
          deployment_done_by: input.deployment.deployment_done_by || null,
          admin_login_link: input.deployment.admin_login_link?.trim() || null,
        };
        const existingDep = await tx.project_deployments.findFirst({
          where: { project_id: projectId },
        });
        if (existingDep) {
          await tx.project_deployments.update({
            where: { deployment_id: existingDep.deployment_id },
            data: depData,
          });
        } else {
          await tx.project_deployments.create({
            data: {
              project_id: projectId,
              ...depData,
              created_by: actorEmpId,
            },
          });
        }
      }

      // Update credentials if provided
      if (input.credentials !== undefined) {
        await tx.project_credentials.deleteMany({
          where: { project_id: projectId },
        });
        if (input.credentials.length > 0) {
          await tx.project_credentials.createMany({
            data: input.credentials.map((c) => ({
              project_id: projectId,
              admin_label: c.admin_label?.trim() || 'Admin',
              admin_id: c.admin_id.trim(),
              admin_password_encrypted: c.admin_password,
              created_by: actorEmpId,
            })),
          });
        }
      }

      // Log activity
      await tx.activity_logs.create({
        data: {
          entity_type: 'PROJECT',
          entity_id: projectId,
          event: 'project_updated',
          summary: `Project details were updated.`,
          performed_by: actorEmpId,
        },
      });

      const updated = await tx.projects.findUnique({
        where: { project_id: projectId },
        include: {
          employees_projects_project_manager_idToemployees: {
            select: { emp_id: true, name: true, email: true, profile_picture: true },
          },
          project_members: {
            include: {
              employees_project_members_employee_idToemployees: {
                select: { emp_id: true, name: true, email: true, profile_picture: true },
              },
            },
          },
          project_deployments: {
            include: {
              employees_project_deployments_deployment_done_byToemployees: {
                select: { emp_id: true, name: true },
              },
            },
          },
          project_credentials: true,
          tasks: {
            where: { deleted_at: null, parent_task_id: null },
            select: { task_id: true, stage: true, allocated_minutes: true, actual_minutes: true },
          },
        },
      });

      return this.mapProject(updated, actorEmpId, true);
    });
  }

  async getDiscussions(projectId: number): Promise<any[]> {
    const rows = await this.prisma.project_discussions.findMany({
      where: { project_id: projectId, deleted_at: null },
      include: {
        employees: {
          select: { emp_id: true, name: true, profile_picture: true },
        },
      },
      orderBy: { created_at: 'asc' },
    });

    return rows.map((r) => ({
      message_id: r.message_id.toString(),
      project_id: r.project_id,
      sender_emp_id: r.sender_emp_id,
      sender_name: r.employees?.name ?? 'Unknown',
      sender_avatar: r.employees?.profile_picture ?? null,
      message: r.message,
      attachments: Array.isArray(r.attachments) ? r.attachments : [],
      created_at: r.created_at.toISOString(),
    }));
  }

  async createDiscussion(
    projectId: number,
    senderEmpId: number,
    message: string,
    attachments?: any,
  ): Promise<any> {
    const created = await this.prisma.project_discussions.create({
      data: {
        project_id: projectId,
        sender_emp_id: senderEmpId,
        message: message.trim(),
        attachments: attachments ?? [],
      },
      include: {
        employees: {
          select: { emp_id: true, name: true, profile_picture: true },
        },
      },
    });

    return {
      message_id: created.message_id.toString(),
      project_id: created.project_id,
      sender_emp_id: created.sender_emp_id,
      sender_name: created.employees?.name ?? 'Unknown',
      sender_avatar: created.employees?.profile_picture ?? null,
      message: created.message,
      attachments: Array.isArray(created.attachments) ? created.attachments : [],
      created_at: created.created_at.toISOString(),
    };
  }

  async getActivityLogs(projectId: number): Promise<any[]> {
    // A task's own events (created, moved, time logged, approved) belong to the project's story too
    const tasks = await this.prisma.tasks.findMany({ where: { project_id: projectId }, select: { task_id: true, task_code: true } });
    const codeOf = new Map(tasks.map((t) => [t.task_id, t.task_code]));
    const rows = await this.prisma.activity_logs.findMany({
      where: {
        OR: [
          { entity_type: 'PROJECT', entity_id: projectId },
          { entity_type: 'TASK', entity_id: { in: [...codeOf.keys()] } },
        ],
      },
      include: {
        employees: {
          select: { emp_id: true, name: true, profile_picture: true },
        },
      },
      orderBy: [{ performed_at: 'desc' }, { log_id: 'desc' }],
      take: 300,
    });

    return rows.map((r: any) => {
      const code = r.entity_type === 'TASK' ? codeOf.get(r.entity_id) : undefined;
      const automation = r.details?.actor_type === 'automation';
      return {
        log_id: r.log_id.toString(),
        project_id: projectId,
        actor_emp_id: r.performed_by,
        actor_name: automation ? `Automation (${r.details.automation_rule_name || 'Rule'})` : (r.employees?.name ?? 'System'),
        actor_avatar: automation ? null : (r.employees?.profile_picture ?? null),
        action_type: r.event,
        description: code ? describeTaskEvent(code, r.summary, r.details) : r.summary,
        metadata: r.details,
        created_at: r.performed_at.toISOString(),
      };
    });
  }

  async getBugsForEmployee(empId: number | null): Promise<any[]> {
    const rows = await this.prisma.project_bugs.findMany({
      where: {
        deleted_at: null,
        ...(empId === null ? {} : { OR: [{ assigned_to: empId }, { reported_by: empId }, { qa_assignee_id: empId }] }),
        projects: { deleted_at: null },
      },
      include: {
        projects: { select: { project_no: true, project_name: true } },
        employees_project_bugs_assigned_toToemployees: { select: { name: true } },
        employees_project_bugs_reported_byToemployees: { select: { name: true } },
        employees_project_bugs_qa_assignee_idToemployees: { select: { name: true } },
      },
      orderBy: { created_at: 'desc' },
    });
    return rows.map((b) => ({
      bug_id: b.bug_id,
      bug_code: b.bug_code,
      project_id: b.project_id,
      project_no: b.projects?.project_no ?? null,
      project_name: b.projects?.project_name ?? null,
      task_id: b.task_id,
      title: b.title,
      priority: b.priority,
      status: b.status,
      is_timer_running: b.is_timer_running,
      timer_started_by: b.timer_started_by,
      on_hold_reason: b.on_hold_at ? b.on_hold_reason : null,
      on_hold_at: b.on_hold_at?.toISOString() ?? null,
      assigned_to: b.assigned_to,
      assigned_to_name: b.employees_project_bugs_assigned_toToemployees?.name ?? 'Unassigned',
      reported_by: b.reported_by,
      reported_by_name: b.employees_project_bugs_reported_byToemployees?.name ?? 'Unknown',
      qa_assignee_id: b.qa_assignee_id,
      qa_assignee_name: b.employees_project_bugs_qa_assignee_idToemployees?.name ?? null,
      start_date: b.start_date ? b.start_date.toISOString().slice(0, 10) : null,
      due_date: b.due_date ? b.due_date.toISOString().slice(0, 10) : null,
      created_at: b.created_at.toISOString(),
    }));
  }

  async getBugs(projectId: number): Promise<any[]> {
    const rows = await this.prisma.project_bugs.findMany({
      where: { project_id: projectId, deleted_at: null },
      include: {
        employees_project_bugs_assigned_toToemployees: {
          select: { emp_id: true, name: true },
        },
        employees_project_bugs_reported_byToemployees: {
          select: { emp_id: true, name: true },
        },
        employees_project_bugs_qa_assignee_idToemployees: { select: { name: true } },
      },
      orderBy: { created_at: 'desc' },
    });

    const entries = await loadBugTimeEntries(this.prisma, rows.map((b) => b.bug_id));
    const names = await this.employeeNames(entries.map((e) => e.employee_id));
    const timeOf = new Map<number, Map<number, { employee_id: number; employee_name: string; seconds: number; bug_fix_seconds: number; qa_seconds: number }>>();
    for (const e of entries) {
      const people = timeOf.get(e.bug_id) ?? new Map();
      const p = people.get(e.employee_id) ?? { employee_id: e.employee_id, employee_name: names.get(e.employee_id) ?? 'User', seconds: 0, bug_fix_seconds: 0, qa_seconds: 0 };
      p.seconds += e.seconds;
      if (e.kind === 'qa') p.qa_seconds += e.seconds;
      else p.bug_fix_seconds += e.seconds;
      people.set(e.employee_id, p);
      timeOf.set(e.bug_id, people);
    }

    return rows.map((b) => ({
      bug_id: b.bug_id,
      time_by_employee: [...(timeOf.get(b.bug_id)?.values() ?? [])],
      bug_code: b.bug_code,
      project_id: b.project_id,
      task_id: b.task_id,
      title: b.title,
      description: b.description,
      steps_to_reproduce: b.steps_to_reproduce,
      expected_result: b.expected_result,
      actual_result: b.actual_result,
      assigned_to: b.assigned_to,
      assigned_to_name: b.employees_project_bugs_assigned_toToemployees?.name ?? 'Unassigned',
      reported_by: b.reported_by,
      reported_by_name: b.employees_project_bugs_reported_byToemployees?.name ?? 'Unknown',
      qa_assignee_id: b.qa_assignee_id,
      qa_assignee_name: b.employees_project_bugs_qa_assignee_idToemployees?.name ?? null,
      priority: b.priority,
      status: b.status,
      is_timer_running: b.is_timer_running,
      timer_started_by: b.timer_started_by,
      on_hold_reason: b.on_hold_at ? b.on_hold_reason : null,
      on_hold_at: b.on_hold_at?.toISOString() ?? null,
      bug_type: b.bug_type,
      other_bug_type: b.other_bug_type,
      attachment_url: b.attachment_url,
      dev_started_at: b.dev_started_at?.toISOString() ?? null,
      dev_ended_at: b.dev_ended_at?.toISOString() ?? null,
      qa_started_at: b.qa_started_at?.toISOString() ?? null,
      qa_ended_at: b.qa_ended_at?.toISOString() ?? null,
      start_date: b.start_date ? b.start_date.toISOString().slice(0, 10) : null,
      due_date: b.due_date ? b.due_date.toISOString().slice(0, 10) : null,
      total_time_minutes: b.total_time_minutes,
      created_at: b.created_at.toISOString(),
    }));
  }

  async getBugDetail(bugId: number): Promise<any> {
    const bug = await this.prisma.project_bugs.findUnique({
      where: { bug_id: bugId },
      include: {
        employees_project_bugs_assigned_toToemployees: {
          select: { emp_id: true, name: true, profile_picture: true },
        },
        employees_project_bugs_reported_byToemployees: {
          select: { emp_id: true, name: true, profile_picture: true },
        },
        employees_project_bugs_qa_assignee_idToemployees: { select: { name: true } },
        tasks: { select: { task_id: true, task_code: true, title: true, deleted_at: true } },
        bug_comments: {
          where: { deleted_at: null },
          include: {
            employees: {
              select: { emp_id: true, name: true, profile_picture: true },
            },
          },
          orderBy: { created_at: 'asc' },
        },
        
      },
    });

    if (!bug || bug.deleted_at) {
      throw new NotFoundException('Bug not found.');
    }

    const [bugTimes, workLogs] = await Promise.all([
      loadBugTimes(this.prisma, bugId),
      this.prisma.bug_work_logs.findMany({
        where: { bug_id: bugId, deleted_at: null },
        include: { employees_bug_work_logs_employee_idToemployees: { select: { name: true } } },
      }),
    ]);
    const sessionPeople = new Map(
      (
        await this.prisma.employees.findMany({
          where: { emp_id: { in: [...new Set([...bugTimes.sessions.map((x) => x.by), bug.on_hold_by, bug.timer_started_by].filter((x): x is number => x !== null))] } },
          select: { emp_id: true, name: true },
        })
      ).map((e) => [e.emp_id, e.name]),
    );
    const loggedMinutes = workLogs.reduce((sum, w) => sum + w.duration_minutes, 0);

    return {
      bug_id: bug.bug_id,
      bug_code: bug.bug_code,
      project_id: bug.project_id,
      task_id: bug.task_id,
      linked_task: bug.tasks && !bug.tasks.deleted_at ? { task_id: bug.tasks.task_id, task_code: bug.tasks.task_code, title: bug.tasks.title } : null,
      title: bug.title,
      description: bug.description,
      steps_to_reproduce: bug.steps_to_reproduce,
      expected_result: bug.expected_result,
      actual_result: bug.actual_result,
      assigned_to: bug.assigned_to,
      assigned_to_name: bug.employees_project_bugs_assigned_toToemployees?.name ?? 'Unassigned',
      assigned_to_avatar: bug.employees_project_bugs_assigned_toToemployees?.profile_picture ?? null,
      reported_by: bug.reported_by,
      reported_by_name: bug.employees_project_bugs_reported_byToemployees?.name ?? 'Unknown',
      qa_assignee_id: bug.qa_assignee_id,
      qa_assignee_name: bug.employees_project_bugs_qa_assignee_idToemployees?.name ?? null,
      reported_by_avatar: bug.employees_project_bugs_reported_byToemployees?.profile_picture ?? null,
      priority: bug.priority,
      status: bug.status,
      bug_type: bug.bug_type,
      other_bug_type: bug.other_bug_type,
      attachment_url: bug.attachment_url,
      dev_started_at: bug.dev_started_at?.toISOString() ?? null,
      dev_ended_at: bug.dev_ended_at?.toISOString() ?? null,
      qa_started_at: bug.qa_started_at?.toISOString() ?? null,
      qa_ended_at: bug.qa_ended_at?.toISOString() ?? null,
      start_date: bug.start_date ? bug.start_date.toISOString().slice(0, 10) : null,
      due_date: bug.due_date ? bug.due_date.toISOString().slice(0, 10) : null,
      total_time_minutes: Math.round(totalBugSeconds(bugTimes, new Date()) / 60) + loggedMinutes,
      logged_minutes: loggedMinutes,
      is_timer_running: bug.is_timer_running,
      timer_started_by: bug.timer_started_by,
      timer_started_by_name: bug.timer_started_by ? (sessionPeople.get(bug.timer_started_by) ?? null) : null,
      timer_paused_reason: bug.timer_paused_reason,
      on_hold_reason: bug.on_hold_at ? bug.on_hold_reason : null,
      on_hold_at: bug.on_hold_at?.toISOString() ?? null,
      on_hold_by_name: bug.on_hold_by ? (sessionPeople.get(bug.on_hold_by) ?? null) : null,
      // Timed stretches and work logged by hand, newest first
      work_logs: [
        ...bugTimes.sessions.map((x) => ({
          work_log_id: null as number | null,
          source: 'timer',
          employee_id: x.by,
          employee_name: (x.by && sessionPeople.get(x.by)) || 'User',
          category: x.kind as string,
          started_at: x.from.toISOString(),
          duration_seconds: x.seconds,
          rework: x.rework,
          description: null as string | null,
        })),
        ...workLogs.map((w) => ({
          work_log_id: w.bug_work_log_id as number | null,
          source: 'manual',
          employee_id: w.employee_id as number | null,
          employee_name: w.employees_bug_work_logs_employee_idToemployees.name,
          category: w.category,
          started_at: w.started_at.toISOString(),
          duration_seconds: w.duration_minutes * 60,
          rework: false,
          description: w.description,
        })),
      ].sort((a, b) => b.started_at.localeCompare(a.started_at)),
      dev_closed_seconds: bugTimes.dev_closed_seconds,
      qa_closed_seconds: bugTimes.qa_closed_seconds,
      rework_count: bugTimes.rework_count,
      reopen_count: bugTimes.reopen_count,
      rework_closed_seconds: bugTimes.rework_closed_seconds,
      rework_running: bugTimes.rework_running,
      dev_running_since: bugTimes.dev_running_since?.toISOString() ?? null,
      qa_running_since: bugTimes.qa_running_since?.toISOString() ?? null,
      created_at: bug.created_at.toISOString(),
      comments: bug.bug_comments.map((c) => ({
        comment_id: c.comment_id,
        bug_id: c.bug_id,
        emp_id: c.emp_id,
        author_name: c.employees?.name ?? 'User',
        author_avatar: c.employees?.profile_picture ?? null,
        comment: c.comment,
        created_at: c.created_at.toISOString(),
      })),
      history: await (async () => {
        const historyRows = await this.prisma.activity_logs.findMany({
          where: { entity_type: 'BUG', entity_id: bugId },
          include: { employees: { select: { emp_id: true, name: true } } },
          orderBy: { performed_at: 'desc' },
        });
        return historyRows.map((h: any) => {
          const details = (h.details as any) || {};
          return {
            history_id: h.log_id.toString(),
            bug_id: h.entity_id,
            actor_emp_id: h.performed_by,
            actor_name: h.employees?.name ?? 'User',
            from_status: details.from_status ?? null,
            to_status: details.to_status ?? h.event,
            note: details.note ?? h.summary,
            created_at: h.performed_at.toISOString(),
          };
        });
      })(),
    };
  }

  async activeLookupCodes(lookupType: string): Promise<string[]> {
    const rows = await this.prisma.master_lookup.findMany({
      where: { lookup_type: lookupType, is_active: true, deleted_at: null },
      select: { code: true },
    });
    return rows.map((r) => r.code);
  }

  async createBug(
    projectId: number,
    reporterEmpId: number,
    input: any,
  ): Promise<any> {
    const year = new Date().getFullYear();
    const counterRows: any[] = await this.prisma.$queryRawUnsafe(
      `INSERT INTO entity_counters (entity_type, counter_key, last_number)
       VALUES ('BUG', $1, 1)
       ON CONFLICT (entity_type, counter_key)
       DO UPDATE SET last_number = entity_counters.last_number + 1
       RETURNING last_number;`,
      String(year),
    );
    const seq = counterRows[0]?.last_number ?? 1;
    const bugCode = `BUG-${year}-${seq.toString().padStart(3, '0')}`;

    const created = await this.prisma.project_bugs.create({
      data: {
        bug_code: bugCode,
        project_id: projectId,
        task_id: input.task_id || null,
        title: input.title.trim(),
        description: input.description.trim(),
        steps_to_reproduce: input.steps_to_reproduce.trim(),
        expected_result: input.expected_result.trim(),
        actual_result: input.actual_result.trim(),
        assigned_to: input.assigned_to,
        reported_by: reporterEmpId,
        qa_assignee_id: input.qa_assignee_id || null,
        priority: String(input.priority || 'low'),
        status: 'new' as any,
        bug_type: String(input.bug_type),
        other_bug_type: input.other_bug_type?.trim() || null,
        attachment_url: input.attachment_url?.trim() || null,
        start_date: input.start_date ? new Date(input.start_date) : null,
        due_date: input.due_date ? new Date(input.due_date) : null,
        created_by: reporterEmpId,
      },
      include: {
        employees_project_bugs_assigned_toToemployees: {
          select: { emp_id: true, name: true },
        },
        employees_project_bugs_reported_byToemployees: {
          select: { emp_id: true, name: true },
        },
        employees_project_bugs_qa_assignee_idToemployees: { select: { name: true } },
      },
    });

    // Record initial history
    await this.prisma.activity_logs.create({
      data: {
        entity_type: 'BUG',
        entity_id: created.bug_id,
        event: 'new',
        summary: 'Bug reported',
        details: { from_status: null, to_status: 'new', note: 'Bug reported' },
        performed_by: reporterEmpId,
      },
    });

    // Log in project_activity_logs
    await this.prisma.activity_logs.create({
      data: {
        entity_type: 'PROJECT',
        entity_id: projectId,
        event: 'bug_created',
        summary: `Bug "${created.title}" (${bugCode}) was reported.`,
        performed_by: reporterEmpId,
      },
    });

    return {
      bug_id: created.bug_id,
      bug_code: created.bug_code,
      project_id: created.project_id,
      task_id: created.task_id,
      title: created.title,
      description: created.description,
      steps_to_reproduce: created.steps_to_reproduce,
      expected_result: created.expected_result,
      actual_result: created.actual_result,
      assigned_to: created.assigned_to,
      assigned_to_name: created.employees_project_bugs_assigned_toToemployees?.name ?? 'Unassigned',
      reported_by: created.reported_by,
      reported_by_name: created.employees_project_bugs_reported_byToemployees?.name ?? 'Unknown',
      qa_assignee_id: created.qa_assignee_id,
      qa_assignee_name: created.employees_project_bugs_qa_assignee_idToemployees?.name ?? null,
      priority: created.priority,
      status: created.status,
      bug_type: created.bug_type,
      other_bug_type: created.other_bug_type,
      attachment_url: created.attachment_url,
      dev_started_at: null,
      dev_ended_at: null,
      qa_started_at: null,
      qa_ended_at: null,
      start_date: created.start_date ? created.start_date.toISOString().slice(0, 10) : null,
      due_date: created.due_date ? created.due_date.toISOString().slice(0, 10) : null,
      total_time_minutes: 0,
      created_at: created.created_at.toISOString(),
    };
  }

  async updateBugDates(
    projectId: number,
    bugId: number,
    dates: { start_date?: string | null; due_date?: string | null },
    actorId: number,
  ): Promise<any> {
    const bug = await this.prisma.project_bugs.findUnique({ where: { bug_id: bugId } });
    if (!bug || bug.project_id !== projectId) throw new NotFoundException('Bug not found in this project.');
    const pick = (next: string | null | undefined, current: Date | null) => (next === undefined ? current : next ? new Date(next) : null);
    const start = pick(dates.start_date, bug.start_date);
    const due = pick(dates.due_date, bug.due_date);
    if (start && due && start > due) throw new BadRequestException('Start date cannot be after the Due Date.');
    await this.prisma.project_bugs.update({
      where: { bug_id: bugId },
      data: { start_date: start, due_date: due, updated_by: actorId, updated_at: new Date() },
    });
    return this.getBugDetail(bugId);
  }

  async setBugQaAssignee(projectId: number, bugId: number, qaAssigneeId: number | null, actorId: number): Promise<any> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT bug_id FROM project_bugs WHERE bug_id = ${bugId} FOR UPDATE`;
      const bug = await tx.project_bugs.findUnique({ where: { bug_id: bugId } });
      if (!bug || bug.deleted_at || bug.project_id !== projectId) throw new NotFoundException('Bug not found in this project.');
      if (bug.qa_assignee_id === qaAssigneeId) return;
      if (bug.status === 'qa_in_progress' && bug.is_timer_running) throw new ConflictException('This bug is being tested now. Pause the timer before you change the QA person.');
      const next = qaAssigneeId ? await tx.employees.findUnique({ where: { emp_id: qaAssigneeId }, select: { name: true } }) : null;
      await tx.project_bugs.update({ where: { bug_id: bugId }, data: { qa_assignee_id: qaAssigneeId, updated_by: actorId, updated_at: new Date() } });
      await tx.activity_logs.create({
        data: {
          entity_type: 'BUG',
          entity_id: bugId,
          event: 'qa_assignee_changed',
          summary: next ? `QA person: ${next.name}` : 'QA person removed: whoever reported the bug tests it',
          details: { from_qa_assignee_id: bug.qa_assignee_id, to_qa_assignee_id: qaAssigneeId },
          performed_by: actorId,
        },
      });
    });
    return this.getBugDetail(bugId);
  }

  async updateBugStatus(
    bugId: number,
    actorEmpId: number,
    fromStatus: string,
    newStatus: string,
    note?: string,
  ): Promise<any> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT bug_id FROM project_bugs WHERE bug_id = ${bugId} FOR UPDATE`;
      const bug = await tx.project_bugs.findUnique({ where: { bug_id: bugId } });
      if (!bug || bug.deleted_at) throw new NotFoundException('Bug not found.');
      if (bug.status !== fromStatus) throw new ConflictException('Somebody else has just moved this bug. Please open it again.');
      if (bug.on_hold_at) throw new ConflictException('This bug is on hold. Take it off hold first.');

      const now = new Date();
      const working = isBugWorkStatus(newStatus);
      await tx.project_bugs.update({
        where: { bug_id: bugId },
        data: {
          status: newStatus as any,
          updated_by: actorEmpId,
          updated_at: now,
          // Back in development / QA after another round: the first start stays, the stage is open again
          ...(newStatus === 'dev_in_progress' ? { dev_started_at: bug.dev_started_at ?? now, dev_ended_at: null } : bug.status === 'dev_in_progress' ? { dev_ended_at: now } : {}),
          ...(newStatus === 'qa_in_progress' ? { qa_started_at: bug.qa_started_at ?? now, qa_ended_at: null } : bug.status === 'qa_in_progress' ? { qa_ended_at: now } : {}),
          // The clock runs for whoever starts the work and stops when the bug moves on
          is_timer_running: working,
          timer_started_at: working ? now : null,
          timer_started_by: working ? actorEmpId : null,
          timer_paused_reason: null,
          timer_paused_at: null,
          timer_paused_by: null,
        },
      });

      // The transition history (Section 3.7); the time spent is worked out from it
      await tx.activity_logs.create({
        data: {
          entity_type: 'BUG',
          entity_id: bugId,
          event: newStatus,
          summary: note || `Status changed to ${newStatus}`,
          details: { from_status: bug.status, to_status: newStatus, note: note || null },
          performed_by: actorEmpId,
          performed_at: now,
        },
      });
      await refreshBugTotal(tx, bugId, now);

      // Notifications (Section 3.7) are sent by the controller through the notifications module,
      // so they also arrive live in the app and as a browser notification.
      await tx.activity_logs.create({
        data: {
          entity_type: 'PROJECT',
          entity_id: bug.project_id,
          event: 'bug_status_updated',
          summary: `Bug "${bug.title}" (${bug.bug_code}) moved to ${newStatus.replace(/_/g, ' ')}.`,
          performed_by: actorEmpId,
        },
      });
    }, { timeout: 15_000, maxWait: 10_000 });

    return this.getBugDetail(bugId);
  }

  async addBugComment(
    bugId: number,
    empId: number,
    comment: string,
  ): Promise<any> {
    const created = await this.prisma.bug_comments.create({
      data: {
        bug_id: bugId,
        emp_id: empId,
        comment: comment.trim(),
      },
      include: {
        employees: {
          select: { emp_id: true, name: true, profile_picture: true },
        },
      },
    });

    return {
      comment_id: created.comment_id,
      bug_id: created.bug_id,
      emp_id: created.emp_id,
      author_name: created.employees?.name ?? 'User',
      author_avatar: created.employees?.profile_picture ?? null,
      comment: created.comment,
      created_at: created.created_at.toISOString(),
    };
  }

  private mapTasksForSprintReport(rows: any[]): SprintReportTaskInput[] {
    return rows.map((t) => {
      const resolved = resolveDerivedIssueType({
        parentTaskId: t.parent_task_id ?? null,
        issueTypeId: t.issue_type_id ?? null,
        lookupCode: t.issue_type_lookup?.code ?? null,
        lookupLabel: t.issue_type_lookup?.label ?? null,
      });
      const epicObj = t.project_epics && t.project_epics.deleted_at == null ? t.project_epics : null;
      return {
        task_id: t.task_id,
        task_code: t.task_code,
        title: t.title,
        priority: t.priority,
        stage: t.stage,
        story_points: t.story_points != null ? Number(t.story_points) : null,
        issue_type_id: resolved.issue_type_id,
        issue_type_code: resolved.issue_type_code,
        issue_type_label: resolved.issue_type_label,
        epic_id: epicObj?.epic_id ?? null,
        epic_key: epicObj?.epic_key ?? null,
        epic_name: epicObj?.name ?? null,
        epic_color: epicObj?.color ?? null,
        assignees: (t.task_assignees || []).map((a: any) => {
          const emp = a.employees_task_assignees_employee_idToemployees;
          return {
            emp_id: emp.emp_id,
            name: emp.name,
            email: emp.email,
            profile_picture: emp.profile_picture,
          };
        }),
        parent_task_id: t.parent_task_id ?? null,
      };
    });
  }

  private toSprintReportInput(s: any): SprintReportSprintInput {
    return {
      sprint_id: s.sprint_id,
      project_id: s.project_id,
      sprint_name: s.sprint_name,
      sprint_goal: s.sprint_goal ?? null,
      status: s.status,
      start_date: s.start_date.toISOString().slice(0, 10),
      end_date: s.end_date.toISOString().slice(0, 10),
      started_at: s.started_at ? s.started_at.toISOString() : null,
      completed_at: s.completed_at ? s.completed_at.toISOString() : null,
    };
  }

  async getSprintReport(
    projectId: number,
    sprintId: number,
    metric: SprintReportMetric,
  ): Promise<SprintReportResult> {
    const sprint = await this.prisma.project_sprints.findUnique({
      where: { sprint_id: sprintId },
    });
    if (!sprint || sprint.deleted_at || sprint.project_id !== projectId) {
      throw new NotFoundException('Sprint not found in this project.');
    }

    const taskInclude = {
      issue_type_lookup: { select: { lookup_id: true, code: true, label: true } },
      project_epics: { select: { epic_id: true, epic_key: true, name: true, color: true, deleted_at: true } },
      task_assignees: {
        where: { deleted_at: null },
        include: {
          employees_task_assignees_employee_idToemployees: {
            select: { emp_id: true, name: true, email: true, profile_picture: true },
          },
        },
      },
    };

    const [eventRows, currentTaskRows, holidayRows] = await Promise.all([
      this.prisma.sprint_scope_events.findMany({
        where: { sprint_id: sprintId },
        include: { tasks: { select: { parent_task_id: true } } },
        orderBy: [{ occurred_at: 'asc' }, { event_id: 'asc' }],
      }),
      this.prisma.tasks.findMany({
        where: { project_id: projectId, sprint_id: sprintId, deleted_at: null, parent_task_id: null },
        include: taskInclude,
        orderBy: [{ rank: { sort: 'asc', nulls: 'last' } }, { created_at: 'desc' }, { task_id: 'desc' }],
      }),
      this.prisma.company_holidays.findMany({
        where: { deleted_at: null },
        select: { holiday_date: true, name: true },
      }),
    ]);

    const currentIds = new Set(currentTaskRows.map((t) => t.task_id));
    const missingTaskIds = Array.from(
      new Set(
        eventRows
          .filter((e) => e.tasks?.parent_task_id == null && !currentIds.has(e.task_id))
          .map((e) => e.task_id),
      ),
    );

    const removedTaskRows = missingTaskIds.length
      ? await this.prisma.tasks.findMany({
          where: { task_id: { in: missingTaskIds }, project_id: projectId, deleted_at: null, parent_task_id: null },
          include: taskInclude,
        })
      : [];

    return buildSprintReport({
      sprint: this.toSprintReportInput(sprint),
      metric,
      scopeEvents: eventRows.map((e) => ({
        event_id: Number(e.event_id),
        task_id: e.task_id,
        parent_task_id: e.tasks?.parent_task_id ?? null,
        event_type: e.event_type as any,
        old_points: e.old_points != null ? Number(e.old_points) : null,
        new_points: e.new_points != null ? Number(e.new_points) : null,
        occurred_at: e.occurred_at.toISOString(),
      })),
      currentTasks: this.mapTasksForSprintReport(currentTaskRows),
      removedTasks: this.mapTasksForSprintReport(removedTaskRows),
      holidays: holidayRows.map((h) => ({
        date: h.holiday_date.toISOString().slice(0, 10),
        name: h.name,
      })),
    });
  }

  async getTimeReport(projectId: number, filters: TimeReportFilters): Promise<ProjectTimeReport> {
    const from = filters.from ?? null;
    const to = filters.to ?? null;
    const emp = filters.employeeId ?? null;
    const cat = filters.category ?? null;
    const sprint = filters.sprintId ?? null;
    // Logs are filtered (date / person / category); estimate and remaining compare with ALL time logged.
    const issueRows: any[] = await this.prisma.$queryRaw`
      WITH logs AS (
        SELECT COALESCE(t.parent_task_id, t.task_id) AS root_id, w.category, w.duration_minutes
        FROM task_work_logs w
        JOIN tasks t ON t.task_id = w.task_id AND t.deleted_at IS NULL
        WHERE w.deleted_at IS NULL
          AND t.project_id = ${projectId}
          AND (${from}::timestamptz IS NULL OR w.started_at >= ${from}::timestamptz)
          AND (${to}::timestamptz IS NULL OR w.started_at < ${to}::timestamptz)
          AND (${emp}::int IS NULL OR w.employee_id = ${emp}::int)
          AND (${cat}::text IS NULL OR w.category = ${cat}::text)
      ),
      agg AS (
        SELECT root_id,
               SUM(duration_minutes)::int AS logged,
               COALESCE(SUM(duration_minutes) FILTER (WHERE category = 'development'), 0)::int AS dev,
               COALESCE(SUM(duration_minutes) FILTER (WHERE category = 'qa'), 0)::int AS qa,
               COALESCE(SUM(duration_minutes) FILTER (WHERE category = 'bug_fix'), 0)::int AS bug
        FROM logs GROUP BY root_id
      ),
      all_time AS (
        SELECT COALESCE(parent_task_id, task_id) AS root_id, SUM(actual_minutes)::int AS total
        FROM tasks WHERE project_id = ${projectId} AND deleted_at IS NULL
        GROUP BY 1
      )
      SELECT r.task_id, r.task_code, r.title, r.stage::text AS stage, r.sprint_id, s.sprint_name,
             r.epic_id, e.epic_key, e.name AS epic_name, e.color AS epic_color,
             COALESCE(r.allocated_minutes, 0)::int AS estimate,
             COALESCE(at.total, 0)::int AS total_logged,
             COALESCE(r.remaining_estimate_minutes, GREATEST(COALESCE(r.allocated_minutes, 0) - COALESCE(at.total, 0), 0))::int AS remaining,
             COALESCE(a.logged, 0) AS logged, COALESCE(a.dev, 0) AS dev, COALESCE(a.qa, 0) AS qa, COALESCE(a.bug, 0) AS bug
      FROM tasks r
      LEFT JOIN agg a ON a.root_id = r.task_id
      LEFT JOIN all_time at ON at.root_id = r.task_id
      LEFT JOIN project_sprints s ON s.sprint_id = r.sprint_id
      LEFT JOIN project_epics e ON e.epic_id = r.epic_id
      WHERE r.project_id = ${projectId}
        AND r.deleted_at IS NULL
        AND r.parent_task_id IS NULL
        AND (${sprint}::int IS NULL OR r.sprint_id = ${sprint}::int)
    `;
    const people: any[] = await this.prisma.$queryRaw`
      SELECT w.employee_id, e.name,
             SUM(w.duration_minutes)::int AS logged,
             COALESCE(SUM(w.duration_minutes) FILTER (WHERE w.category = 'development'), 0)::int AS dev,
             COALESCE(SUM(w.duration_minutes) FILTER (WHERE w.category = 'qa'), 0)::int AS qa,
             COALESCE(SUM(w.duration_minutes) FILTER (WHERE w.category = 'bug_fix'), 0)::int AS bug
      FROM task_work_logs w
      JOIN tasks t ON t.task_id = w.task_id AND t.deleted_at IS NULL
      LEFT JOIN tasks p ON p.task_id = t.parent_task_id
      JOIN employees e ON e.emp_id = w.employee_id
      WHERE w.deleted_at IS NULL
        AND t.project_id = ${projectId}
        AND (${from}::timestamptz IS NULL OR w.started_at >= ${from}::timestamptz)
        AND (${to}::timestamptz IS NULL OR w.started_at < ${to}::timestamptz)
        AND (${emp}::int IS NULL OR w.employee_id = ${emp}::int)
        AND (${cat}::text IS NULL OR w.category = ${cat}::text)
        AND (${sprint}::int IS NULL OR COALESCE(p.sprint_id, t.sprint_id) = ${sprint}::int)
      GROUP BY w.employee_id, e.name
    `;
    const issues: TimeReportIssueRow[] = issueRows.map((r) => ({
      task_id: Number(r.task_id),
      task_code: String(r.task_code),
      title: String(r.title),
      stage: String(r.stage),
      sprint_id: r.sprint_id != null ? Number(r.sprint_id) : null,
      sprint_name: r.sprint_name ?? null,
      epic_id: r.epic_id != null ? Number(r.epic_id) : null,
      epic_key: r.epic_key ?? null,
      epic_name: r.epic_name ?? null,
      epic_color: r.epic_color ?? null,
      estimate_minutes: Number(r.estimate),
      logged_minutes: Number(r.logged),
      remaining_minutes: Number(r.remaining),
      development_minutes: Number(r.dev),
      qa_minutes: Number(r.qa),
      bug_fix_minutes: Number(r.bug),
      total_logged_minutes: Number(r.total_logged),
      over_by_minutes: Number(r.estimate) > 0 ? Math.max(0, Number(r.total_logged) - Number(r.estimate)) : 0,
    }));
    const report = buildProjectTimeReport(
      projectId,
      filters,
      // Without a log filter every issue shows; with one, only issues that have matching time.
      from || to || emp || cat ? issues.filter((i) => i.logged_minutes > 0) : issues,
      people.map((p) => ({
        employee_id: Number(p.employee_id),
        name: String(p.name),
        logged_minutes: Number(p.logged),
        development_minutes: Number(p.dev),
        qa_minutes: Number(p.qa),
        bug_fix_minutes: Number(p.bug),
      })),
      // Bugs are not in sprints
      sprint ? [] : await this.bugTimeEntries(projectId),
    );
    return { ...report, returns: buildReturnsReport(await this.returnEvents(projectId, filters), filters.employeeId) };
  }

  /** Every time a task or a bug of the project came back to its developer. Bugs are not in sprints. */
  private async returnEvents(projectId: number, filters: TimeReportFilters): Promise<ReturnEvent[]> {
    const from = filters.from ?? null;
    const to = filters.to ?? null;
    const sprint = filters.sprintId ?? null;
    const rows = await this.prisma.$queryRaw<
      Array<{ kind: 'task' | 'bug'; id: number; code: string; title: string; reason: ReturnEvent['reason']; note: string | null; at: Date; by_id: number | null; by_name: string | null; developers: ReturnEvent['developers'] | null }>
    >`
      SELECT 'task' AS kind, t.task_id AS id, t.task_code AS code, t.title,
             CASE WHEN a.event = 'reopened' THEN 'reopened' WHEN a.details->>'from_stage' = 'in_qa' THEN 'qa_failed' ELSE 'sent_back' END AS reason,
             a.details->>'note' AS note, a.performed_at AS at, a.performed_by AS by_id, e.name AS by_name,
             (SELECT json_agg(json_build_object('employee_id', d.emp_id, 'name', d.name) ORDER BY d.name)
              FROM task_assignees ta JOIN employees d ON d.emp_id = ta.employee_id
              WHERE ta.task_id = t.task_id AND ta.deleted_at IS NULL) AS developers
      FROM activity_logs a
      JOIN tasks t ON t.task_id = a.entity_id AND t.deleted_at IS NULL
      LEFT JOIN tasks p ON p.task_id = t.parent_task_id
      LEFT JOIN employees e ON e.emp_id = a.performed_by
      WHERE a.entity_type = 'TASK' AND t.project_id = ${projectId}
        -- A parent reopened only because its sub-task was is the same return, counted once on the sub-task
        AND (a.event = 'rejected' OR (a.event = 'reopened' AND a.details->>'triggered_by_sub_task_id' IS NULL))
        AND (${from}::timestamptz IS NULL OR a.performed_at >= ${from}::timestamptz)
        AND (${to}::timestamptz IS NULL OR a.performed_at < ${to}::timestamptz)
        AND (${sprint}::int IS NULL OR COALESCE(p.sprint_id, t.sprint_id) = ${sprint}::int)
      UNION ALL
      SELECT 'bug', b.bug_id, b.bug_code, b.title,
             CASE WHEN a.details->>'from_status' = 'done' THEN 'reopened' ELSE 'qa_failed' END,
             a.details->>'note', a.performed_at, a.performed_by, e.name,
             (SELECT json_agg(json_build_object('employee_id', d.emp_id, 'name', d.name)) FROM employees d WHERE d.emp_id = b.assigned_to)
      FROM activity_logs a
      JOIN project_bugs b ON b.bug_id = a.entity_id AND b.deleted_at IS NULL
      LEFT JOIN employees e ON e.emp_id = a.performed_by
      WHERE a.entity_type = 'BUG' AND b.project_id = ${projectId} AND ${sprint}::int IS NULL
        AND a.event = 'ready_for_dev' AND a.details->>'from_status' IN ('qa_in_progress', 'done')
        AND (${from}::timestamptz IS NULL OR a.performed_at >= ${from}::timestamptz)
        AND (${to}::timestamptz IS NULL OR a.performed_at < ${to}::timestamptz)
    `;
    return rows.map((r) => ({
      kind: r.kind,
      id: Number(r.id),
      code: r.code,
      title: r.title,
      reason: r.reason,
      note: r.note,
      at: r.at.toISOString(),
      returned_by: r.by_id !== null ? { employee_id: Number(r.by_id), name: r.by_name ?? 'User' } : null,
      developers: r.developers ?? [],
    }));
  }

  /** All finished work on the project's bugs, with the names the reports show. */
  private async bugTimeEntries(projectId: number): Promise<TimeReportBugEntry[]> {
    const bugs = await this.prisma.project_bugs.findMany({
      where: { project_id: projectId, deleted_at: null },
      select: { bug_id: true, bug_code: true, title: true, status: true },
    });
    const byId = new Map(bugs.map((b) => [b.bug_id, b]));
    const [entries, returns] = await Promise.all([
      loadBugTimeEntries(this.prisma, [...byId.keys()]),
      this.prisma.activity_logs.groupBy({
        by: ['entity_id'],
        where: { entity_type: 'BUG', entity_id: { in: [...byId.keys()] }, event: 'ready_for_dev', OR: ['qa_in_progress', 'done'].map((s) => ({ details: { path: ['from_status'], equals: s } })) },
        _count: { _all: true },
      }),
    ]);
    const returnsOf = new Map(returns.map((r) => [r.entity_id, r._count._all]));
    const names = await this.employeeNames(entries.map((e) => e.employee_id));
    return entries.map((e) => {
      const b = byId.get(e.bug_id)!;
      return {
        ...e,
        bug_code: b.bug_code,
        title: b.title,
        status: String(b.status),
        rework_count: returnsOf.get(e.bug_id) ?? 0,
        employee_name: names.get(e.employee_id) ?? 'User',
      };
    });
  }

  private async employeeNames(ids: number[]): Promise<Map<number, string>> {
    const rows = await this.prisma.employees.findMany({ where: { emp_id: { in: [...new Set(ids)] } }, select: { emp_id: true, name: true } });
    return new Map(rows.map((e) => [e.emp_id, e.name]));
  }

  async getVelocityReport(projectId: number): Promise<VelocityReportResult> {
    const completedSprints = await this.prisma.project_sprints.findMany({
      where: { project_id: projectId, deleted_at: null, status: 'completed' },
      orderBy: [{ start_date: 'asc' }, { sprint_id: 'asc' }],
    });
    const recent = completedSprints.slice(-7);
    if (recent.length === 0) {
      return buildVelocityReport([]);
    }

    const sprintIds = recent.map((s) => s.sprint_id);
    const [allEvents, allCurrentTasks] = await Promise.all([
      this.prisma.sprint_scope_events.findMany({
        where: { sprint_id: { in: sprintIds } },
        include: { tasks: { select: { parent_task_id: true } } },
        orderBy: [{ occurred_at: 'asc' }, { event_id: 'asc' }],
      }),
      this.prisma.tasks.findMany({
        where: { project_id: projectId, sprint_id: { in: sprintIds }, deleted_at: null, parent_task_id: null },
        include: {
          issue_type_lookup: { select: { lookup_id: true, code: true, label: true } },
          project_epics: { select: { epic_id: true, epic_key: true, name: true, color: true, deleted_at: true } },
        },
      }),
    ]);

    const currentTaskIdSet = new Set(allCurrentTasks.map((t) => t.task_id));
    const missingTaskIds = Array.from(
      new Set(
        allEvents
          .filter((e) => e.tasks?.parent_task_id == null && !currentTaskIdSet.has(e.task_id))
          .map((e) => e.task_id),
      ),
    );
    const extraTasks = missingTaskIds.length
      ? await this.prisma.tasks.findMany({
          where: { task_id: { in: missingTaskIds }, project_id: projectId, deleted_at: null, parent_task_id: null },
          include: {
            issue_type_lookup: { select: { lookup_id: true, code: true, label: true } },
            project_epics: { select: { epic_id: true, epic_key: true, name: true, color: true, deleted_at: true } },
          },
        })
      : [];

    const extraById = new Map(this.mapTasksForSprintReport(extraTasks).map((t) => [t.task_id, t]));
    const currentMapped = this.mapTasksForSprintReport(allCurrentTasks);
    const taskSprintMap = new Map(allCurrentTasks.map((t) => [t.task_id, t.sprint_id]));

    return buildVelocityReport(
      recent.map((s) => {
        const sEvents = allEvents
          .filter((e) => e.sprint_id === s.sprint_id)
          .map((e) => ({
            event_id: Number(e.event_id),
            task_id: e.task_id,
            parent_task_id: e.tasks?.parent_task_id ?? null,
            event_type: e.event_type as any,
            old_points: e.old_points != null ? Number(e.old_points) : null,
            new_points: e.new_points != null ? Number(e.new_points) : null,
            occurred_at: e.occurred_at.toISOString(),
          }));
        const sCurrent = currentMapped.filter((t) => taskSprintMap.get(t.task_id) === s.sprint_id);
        const sCurrentIds = new Set(sCurrent.map((t) => t.task_id));
        const sRemovedIds = Array.from(
          new Set(
            sEvents
              .filter((e) => e.parent_task_id == null && !sCurrentIds.has(e.task_id))
              .map((e) => e.task_id),
          ),
        );
        const sRemoved = sRemovedIds
          .map((id) => extraById.get(id) ?? currentMapped.find((t) => t.task_id === id))
          .filter((t): t is SprintReportTaskInput => Boolean(t));

        return {
          sprint: this.toSprintReportInput(s),
          scopeEvents: sEvents,
          currentTasks: sCurrent,
          removedTasks: sRemoved,
        };
      }),
    );
  }

  async getCfdReport(projectId: number, filters: ExtraReportFilters): Promise<CfdReportResult> {
    const { from, to } = resolveReportDateRange(filters.from, filters.to);
    const sprintId = filters.sprintId ?? null;
    const epicId = filters.epicId ?? null;

    const rows: Array<{
      d: string;
      assigned: number;
      in_progress: number;
      hold: number;
      in_qa: number;
      requested: number;
      completed: number;
    }> = await this.prisma.$queryRaw`
      WITH days AS (
        SELECT gs::date AS d
        FROM generate_series(${from}::date, ${to}::date, interval '1 day') AS gs
      ),
      scoped_tasks AS (
        SELECT t.task_id, t.created_at, t.stage::text AS current_stage, t.completed_at
        FROM tasks t
        WHERE t.project_id = ${projectId}
          AND t.deleted_at IS NULL
          AND t.parent_task_id IS NULL
          AND (${sprintId}::int IS NULL OR t.sprint_id = ${sprintId}::int)
          AND (${epicId}::int IS NULL OR t.epic_id = ${epicId}::int)
      ),
      eod_states AS (
        SELECT
          d.d,
          COALESCE(
            (
              SELECT a.details->>'to_stage'
              FROM activity_logs a
              WHERE a.entity_type = 'TASK'
                AND a.entity_id = st.task_id
                AND a.details->>'to_stage' IN ('assigned', 'in_progress', 'hold', 'in_qa', 'requested', 'completed')
                AND a.performed_at < ((d.d + interval '1 day')::timestamp AT TIME ZONE 'Asia/Kolkata')
              ORDER BY a.performed_at DESC, a.log_id DESC
              LIMIT 1
            ),
            CASE
              WHEN st.current_stage = 'completed'
               AND st.completed_at IS NOT NULL
               AND st.completed_at < ((d.d + interval '1 day')::timestamp AT TIME ZONE 'Asia/Kolkata')
              THEN 'completed'
              ELSE 'assigned'
            END
          ) AS stage_at_eod
        FROM days d
        JOIN scoped_tasks st
          ON st.created_at < ((d.d + interval '1 day')::timestamp AT TIME ZONE 'Asia/Kolkata')
      )
      SELECT
        to_char(d.d, 'YYYY-MM-DD') AS d,
        COUNT(*) FILTER (WHERE e.stage_at_eod = 'assigned')::int AS assigned,
        COUNT(*) FILTER (WHERE e.stage_at_eod = 'in_progress')::int AS in_progress,
        COUNT(*) FILTER (WHERE e.stage_at_eod = 'hold')::int AS hold,
        COUNT(*) FILTER (WHERE e.stage_at_eod = 'in_qa')::int AS in_qa,
        COUNT(*) FILTER (WHERE e.stage_at_eod = 'requested')::int AS requested,
        COUNT(*) FILTER (WHERE e.stage_at_eod = 'completed')::int AS completed
      FROM days d
      LEFT JOIN eod_states e ON e.d = d.d
      GROUP BY d.d
      ORDER BY d.d ASC;
    `;

    return {
      project_id: projectId,
      from,
      to,
      days: rows.map((r) => {
        const assigned = Number(r.assigned) || 0;
        const in_progress = Number(r.in_progress) || 0;
        const hold = Number(r.hold) || 0;
        const in_qa = Number(r.in_qa) || 0;
        const requested = Number(r.requested) || 0;
        const completed = Number(r.completed) || 0;
        return {
          date: r.d,
          assigned,
          in_progress,
          hold,
          in_qa,
          requested,
          completed,
          total: assigned + in_progress + hold + in_qa + requested + completed,
        };
      }),
    };
  }

  async getCreatedVsResolvedReport(
    projectId: number,
    filters: ExtraReportFilters,
  ): Promise<CreatedVsResolvedReportResult> {
    const { from, to, days } = resolveReportDateRange(filters.from, filters.to);
    const granularity: 'day' | 'week' = days > 60 ? 'week' : 'day';
    const sprintId = filters.sprintId ?? null;
    const epicId = filters.epicId ?? null;

    const rows: Array<{ bucket: string; created: number; resolved: number }> =
      granularity === 'week'
        ? await this.prisma.$queryRaw`
            WITH buckets AS (
              SELECT gs::date AS b
              FROM generate_series(
                date_trunc('week', ${from}::date)::date,
                date_trunc('week', ${to}::date)::date,
                interval '1 week'
              ) AS gs
            ),
            scoped_tasks AS (
              SELECT t.task_id, t.created_at, t.stage::text AS stage, t.completed_at
              FROM tasks t
              WHERE t.project_id = ${projectId}
                AND t.deleted_at IS NULL
                AND t.parent_task_id IS NULL
                AND (${sprintId}::int IS NULL OR t.sprint_id = ${sprintId}::int)
                AND (${epicId}::int IS NULL OR t.epic_id = ${epicId}::int)
            ),
            created_agg AS (
              SELECT date_trunc('week', (st.created_at AT TIME ZONE 'Asia/Kolkata')::date)::date AS b, COUNT(*)::int AS cnt
              FROM scoped_tasks st
              WHERE (st.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN ${from}::date AND ${to}::date
              GROUP BY 1
            ),
            resolved_ts AS (
              SELECT
                st.task_id,
                COALESCE(
                  MAX(a.performed_at) FILTER (WHERE a.details->>'to_stage' = 'completed'),
                  st.completed_at
                ) AS resolved_at
              FROM scoped_tasks st
              LEFT JOIN activity_logs a
                ON a.entity_type = 'TASK'
               AND a.entity_id = st.task_id
               AND a.details->>'to_stage' = 'completed'
              WHERE st.stage = 'completed'
              GROUP BY st.task_id, st.completed_at
            ),
            resolved_agg AS (
              SELECT date_trunc('week', (rt.resolved_at AT TIME ZONE 'Asia/Kolkata')::date)::date AS b, COUNT(*)::int AS cnt
              FROM resolved_ts rt
              WHERE rt.resolved_at IS NOT NULL
                AND (rt.resolved_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN ${from}::date AND ${to}::date
              GROUP BY 1
            )
            SELECT
              to_char(bk.b, 'YYYY-MM-DD') AS bucket,
              COALESCE(c.cnt, 0)::int AS created,
              COALESCE(r.cnt, 0)::int AS resolved
            FROM buckets bk
            LEFT JOIN created_agg c ON c.b = bk.b
            LEFT JOIN resolved_agg r ON r.b = bk.b
            ORDER BY bk.b ASC;
          `
        : await this.prisma.$queryRaw`
            WITH buckets AS (
              SELECT gs::date AS b
              FROM generate_series(${from}::date, ${to}::date, interval '1 day') AS gs
            ),
            scoped_tasks AS (
              SELECT t.task_id, t.created_at, t.stage::text AS stage, t.completed_at
              FROM tasks t
              WHERE t.project_id = ${projectId}
                AND t.deleted_at IS NULL
                AND t.parent_task_id IS NULL
                AND (${sprintId}::int IS NULL OR t.sprint_id = ${sprintId}::int)
                AND (${epicId}::int IS NULL OR t.epic_id = ${epicId}::int)
            ),
            created_agg AS (
              SELECT (st.created_at AT TIME ZONE 'Asia/Kolkata')::date AS b, COUNT(*)::int AS cnt
              FROM scoped_tasks st
              WHERE (st.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN ${from}::date AND ${to}::date
              GROUP BY 1
            ),
            resolved_ts AS (
              SELECT
                st.task_id,
                COALESCE(
                  MAX(a.performed_at) FILTER (WHERE a.details->>'to_stage' = 'completed'),
                  st.completed_at
                ) AS resolved_at
              FROM scoped_tasks st
              LEFT JOIN activity_logs a
                ON a.entity_type = 'TASK'
               AND a.entity_id = st.task_id
               AND a.details->>'to_stage' = 'completed'
              WHERE st.stage = 'completed'
              GROUP BY st.task_id, st.completed_at
            ),
            resolved_agg AS (
              SELECT (rt.resolved_at AT TIME ZONE 'Asia/Kolkata')::date AS b, COUNT(*)::int AS cnt
              FROM resolved_ts rt
              WHERE rt.resolved_at IS NOT NULL
                AND (rt.resolved_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN ${from}::date AND ${to}::date
              GROUP BY 1
            )
            SELECT
              to_char(bk.b, 'YYYY-MM-DD') AS bucket,
              COALESCE(c.cnt, 0)::int AS created,
              COALESCE(r.cnt, 0)::int AS resolved
            FROM buckets bk
            LEFT JOIN created_agg c ON c.b = bk.b
            LEFT JOIN resolved_agg r ON r.b = bk.b
            ORDER BY bk.b ASC;
          `;

    return buildCreatedVsResolvedResult(projectId, from, to, granularity, rows);
  }

  async getControlChartReport(
    projectId: number,
    filters: ExtraReportFilters,
  ): Promise<ControlChartReportResult> {
    const { from, to } = resolveReportDateRange(filters.from, filters.to);
    const sprintId = filters.sprintId ?? null;
    const epicId = filters.epicId ?? null;

    const rows: Array<{
      task_id: number;
      task_code: string;
      title: string;
      completed_date: string;
      cycle_days: number;
    }> = await this.prisma.$queryRaw`
      WITH scoped_tasks AS (
        SELECT t.task_id, t.task_code, t.title, t.started_at, t.completed_at
        FROM tasks t
        WHERE t.project_id = ${projectId}
          AND t.deleted_at IS NULL
          AND t.parent_task_id IS NULL
          AND t.stage = 'completed'
          AND (${sprintId}::int IS NULL OR t.sprint_id = ${sprintId}::int)
          AND (${epicId}::int IS NULL OR t.epic_id = ${epicId}::int)
      ),
      stage_bounds AS (
        SELECT
          st.task_id,
          COALESCE(
            MIN(a.performed_at) FILTER (WHERE a.details->>'to_stage' = 'in_progress'),
            st.started_at
          ) AS first_in_progress_at,
          COALESCE(
            MAX(a.performed_at) FILTER (WHERE a.details->>'to_stage' = 'completed'),
            st.completed_at
          ) AS latest_completed_at
        FROM scoped_tasks st
        LEFT JOIN activity_logs a
          ON a.entity_type = 'TASK'
         AND a.entity_id = st.task_id
         AND a.details->>'to_stage' IN ('in_progress', 'completed')
        GROUP BY st.task_id, st.started_at, st.completed_at
      )
      SELECT
        st.task_id::int,
        st.task_code,
        st.title,
        to_char((sb.latest_completed_at AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS completed_date,
        ROUND(GREATEST(0, EXTRACT(EPOCH FROM (sb.latest_completed_at - sb.first_in_progress_at)) / 86400.0)::numeric, 2)::float AS cycle_days
      FROM scoped_tasks st
      JOIN stage_bounds sb ON sb.task_id = st.task_id
      WHERE sb.latest_completed_at IS NOT NULL
        AND sb.first_in_progress_at IS NOT NULL
        AND (sb.latest_completed_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN ${from}::date AND ${to}::date
      ORDER BY sb.latest_completed_at ASC, st.task_id ASC;
    `;

    return buildControlChartResult(projectId, from, to, rows);
  }
}
