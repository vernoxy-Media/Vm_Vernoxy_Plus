import {
  ProjectEntity,
  ProjectStatus,
  ProjectType,
  ProjectCategory,
  SprintEntity,
  SprintStatus,
  ProjectTaskEntity,
  BacklogSummaryEntity,
} from '../entities/project.entity';

export const PROJECT_TOKENS = {
  ProjectRepository: Symbol('ProjectRepositoryPort'),
};

export interface CreateProjectInput {
  project_name: string;
  /** Jira-style key (PWA). Left out, it is suggested from the name. */
  project_key?: string;
  project_type: ProjectType;
  category: ProjectCategory;
  other_category?: string;
  start_date: string;
  deadline: string;
  project_manager_id: number;
  project_status?: ProjectStatus;
  member_ids: number[];
  client_name?: string;
  lead_received_date?: string;
  project_approved_date?: string;
  tech_frontend?: string;
  tech_backend?: string;
  tech_cloud?: string;
  tech_database?: string;
  description?: string;
  // Deployment details
  deployment?: {
    vercel_account?: string;
    vercel_link?: string;
    domain_link?: string;
    storage_account?: string;
    deployment_date?: string;
    go_live_date?: string;
    deployment_done_by?: number;
    admin_login_link?: string;
  };
  // Admin credentials
  credentials?: Array<{
    admin_label?: string;
    admin_id: string;
    admin_password: string;
  }>;
  created_by: number;
}

export interface UpdateProjectInput {
  project_name?: string;
  project_type?: ProjectType;
  category?: ProjectCategory;
  other_category?: string;
  start_date?: string;
  deadline?: string;
  project_manager_id?: number;
  project_status?: ProjectStatus;
  member_ids?: number[];
  client_name?: string;
  lead_received_date?: string;
  project_approved_date?: string;
  tech_frontend?: string;
  tech_backend?: string;
  tech_cloud?: string;
  tech_database?: string;
  description?: string;
  deployment?: {
    vercel_account?: string;
    vercel_link?: string;
    domain_link?: string;
    storage_account?: string;
    deployment_date?: string;
    go_live_date?: string;
    deployment_done_by?: number;
    admin_login_link?: string;
  };
  credentials?: Array<{
    admin_label?: string;
    admin_id: string;
    admin_password: string;
  }>;
}

export interface ProjectsFilter {
  status?: string;
  project_manager_id?: number;
  project_type?: string;
  search?: string;
  start_date?: string;
  end_date?: string;
  employee_id?: number; // for non-admin scope
  is_admin?: boolean;
  client_id?: number;
}

export interface AssignableEmployee {
  emp_id: number;
  name: string;
  email: string;
  profile_picture?: string | null;
  role_name?: string | null;
  department_name?: string | null;
}

export interface CreateSprintInput {
  project_id: number;
  sprint_name: string;
  start_date: string;
  end_date: string;
  sprint_goal?: string;
  status?: SprintStatus;
  created_by: number;
}

export interface UpdateSprintInput {
  sprint_name?: string;
  start_date?: string;
  end_date?: string;
  sprint_goal?: string;
  status?: SprintStatus;
  updated_by: number;
}

export interface CreateProjectTaskInput {
  project_id: number;
  sprint_id?: number;
  title: string;
  description?: string;
  priority?: 'low' | 'medium' | 'high' | 'critical';
  due_date?: string;
  allocated_minutes?: number;
  assignee_ids: number[];
  fix_version_id?: number | null;
  created_by: number;
}

export interface RankProjectTaskInput {
  project_id: number;
  task_id: number;
  sprint_id?: number | null;
  before_task_id?: number | null;
  after_task_id?: number | null;
  actor_emp_id: number;
}

export interface RankProjectTaskResult {
  task_id: number;
  sprint_id: number | null;
  rank: string;
  rebalanced: boolean;
  moved_sprint: boolean;
}

export interface StartSprintInput {
  sprint_name?: string;
  start_date?: string;
  end_date?: string;
  sprint_goal?: string;
  actor_emp_id: number;
}

export interface ProjectRepositoryPort {
  createProject(input: CreateProjectInput): Promise<ProjectEntity>;
  /** Suggests a key for a name (no key given), or says whether a typed key is valid and free. */
  projectNamed(name: string, exceptId?: number): Promise<{ project_key: string | null; project_no: string } | null>;
  checkProjectKey(key: string | null | undefined, name: string | null | undefined): Promise<{ key: string; available: boolean; error: string | null }>;
  getProjects(filter: ProjectsFilter): Promise<ProjectEntity[]>;
  getProjectById(projectId: number, requestingEmpId: number, isAdmin: boolean): Promise<ProjectEntity | null>;
  updateProjectStatus(
    projectId: number,
    status: ProjectStatus,
    reason: string | undefined,
    actorId: number,
  ): Promise<ProjectEntity>;
  getAssignableEmployees(): Promise<AssignableEmployee[]>;
  // Sprints & Project Tasks
  createSprint(input: CreateSprintInput): Promise<SprintEntity>;
  getSprints(projectId: number): Promise<SprintEntity[]>;
  updateSprint(sprintId: number, input: UpdateSprintInput): Promise<SprintEntity>;
  /** Transitions a planned sprint to active, sets started_at, and snapshots initial scope events. */
  startSprint(projectId: number, sprintId: number, input: StartSprintInput): Promise<SprintEntity>;
  /** Computes Jira-style Burndown + Sprint Report buckets (parent tasks only). */
  getSprintReport(
    projectId: number,
    sprintId: number,
    metric: import('../services/sprint-reports').SprintReportMetric,
  ): Promise<import('../services/sprint-reports').SprintReportResult>;
  /** Computes Jira-style Velocity chart data for up to the last 7 completed sprints (parent tasks only). */
  getVelocityReport(projectId: number): Promise<import('../services/sprint-reports').VelocityReportResult>;
  getCfdReport(
    projectId: number,
    filters: import('../services/extra-reports').ExtraReportFilters,
  ): Promise<import('../services/extra-reports').CfdReportResult>;
  getCreatedVsResolvedReport(
    projectId: number,
    filters: import('../services/extra-reports').ExtraReportFilters,
  ): Promise<import('../services/extra-reports').CreatedVsResolvedReportResult>;
  getControlChartReport(
    projectId: number,
    filters: import('../services/extra-reports').ExtraReportFilters,
  ): Promise<import('../services/extra-reports').ControlChartReportResult>;
  /** Time tracking report: estimate vs logged per issue (sub-tasks rolled up), epics, sprints, people. */
  getTimeReport(
    projectId: number,
    filters: import('../services/time-report').TimeReportFilters,
  ): Promise<import('../services/time-report').ProjectTimeReport>;
  /** Moves a task (and its sub-tasks) into a sprint, or back to the backlog when sprintId is null. */
  moveTaskToSprint(projectId: number, taskId: number, sprintId: number | null, actorId: number): Promise<void>;
  /** Ranks a top-level task inside a sprint or backlog, optionally moving across sprints atomically. */
  rankTask(input: RankProjectTaskInput): Promise<RankProjectTaskResult>;
  /** Completes a sprint; unfinished tasks go to moveToSprintId, or to the backlog when it is null. */
  completeSprint(projectId: number, sprintId: number, moveToSprintId: number | null, actorId: number): Promise<{ sprint: SprintEntity; moved_tasks: number }>;
  createProjectTask(input: CreateProjectTaskInput): Promise<ProjectTaskEntity>;
  getSprintTasks(projectId: number, sprintId?: number): Promise<ProjectTaskEntity[]>;
  getBacklogSummary(projectId: number): Promise<BacklogSummaryEntity>;
  /** What is still open in a project, for the delivery check. */
  getDeliveryCounts(projectId: number): Promise<import('../services/delivery').DeliveryCounts>;
  /** Won clients, for choosing the client of a project. */
  getClientOptions(): Promise<Array<{ client_id: number; client_code: string | null; name: string }>>;
  /** Codes (TSK-…) of the tasks and sub-tasks of the project that are assigned to, or led by, the employee. */
  getTaskCodesFor(projectId: number, empId: number): Promise<string[]>;
  updateProject(projectId: number, input: UpdateProjectInput, actorEmpId: number): Promise<ProjectEntity>;
  getDiscussions(projectId: number): Promise<any[]>;
  createDiscussion(projectId: number, senderEmpId: number, message: string, attachments?: any): Promise<any>;
  getActivityLogs(projectId: number): Promise<any[]>;
  getBugs(projectId: number): Promise<any[]>;
  /** Bugs, across all projects, assigned to, tested by or reported by the employee (null: every bug). */
  getBugsForEmployee(empId: number | null): Promise<any[]>;
  getBugDetail(bugId: number): Promise<any>;
  createBug(projectId: number, reporterEmpId: number, input: any): Promise<any>;
  /** Codes of the active rows of a Master Data list (e.g. 'bug_priority', 'bug_type'). */
  activeLookupCodes(lookupType: string): Promise<string[]>;
  /** Changes the start / due date of a bug; a date left undefined stays, null clears it. */
  updateBugDates(projectId: number, bugId: number, dates: { start_date?: string | null; due_date?: string | null }, actorId: number): Promise<any>;
  /** Chooses who tests a bug; null gives it back to whoever reported it. */
  setBugQaAssignee(projectId: number, bugId: number, qaAssigneeId: number | null, actorId: number): Promise<any>;
  updateBugStatus(bugId: number, actorEmpId: number, fromStatus: string, newStatus: string, note?: string): Promise<any>;
  addBugComment(bugId: number, empId: number, comment: string): Promise<any>;
}
