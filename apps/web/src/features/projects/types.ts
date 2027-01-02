export type ProjectType = 'client' | 'internal' | 'product' | 'maintenance' | (string & {});

/** The code of a Service Fit in Master Data (Settings > Sales > Service Fits): leads and projects share that list. */
export type ProjectCategory = string;

export type ProjectStatus =
  | 'new'
  | 'planning'
  | 'in_progress'
  | 'pending'
  | 'review'
  | 'delivered'
  | 'on_hold'
  | 'cancelled';

export interface AssignableEmployee {
  emp_id: number;
  name: string;
  email: string;
  profile_picture?: string | null;
  role_name?: string | null;
  department_name?: string | null;
}

export interface ProjectMember {
  member_id: number;
  project_id: number;
  employee_id: number;
  name: string;
  email: string;
  profile_picture?: string | null;
  role_in_project: string;
}

export interface ProjectDeployment {
  deployment_id: number;
  project_id: number;
  vercel_account?: string | null;
  vercel_link?: string | null;
  domain_link?: string | null;
  storage_account?: string | null;
  deployment_date?: string | null;
  go_live_date?: string | null;
  deployment_done_by?: number | null;
  deployment_done_by_name?: string | null;
  admin_login_link?: string | null;
}

export interface ProjectCredential {
  credential_id: number;
  project_id: number;
  admin_label: string;
  admin_id: string;
  admin_password_encrypted?: string | null;
}

export interface ProjectItem {
  project_id: number;
  project_no: string;
  /** Jira-style key; the project's issues are keyed PWA-1, PWA-2, ... */
  project_key?: string;
  project_name: string;
  project_type: ProjectType;
  category: ProjectCategory;
  other_category?: string | null;
  project_status: ProjectStatus;
  start_date: string;
  deadline: string;
  actual_end_date?: string | null;
  project_manager_id: number;
  project_manager_name: string;
  project_manager_email: string;
  project_manager_avatar?: string | null;
  status_change_reason?: string | null;
  client_name?: string | null;
  lead_received_date?: string | null;
  project_approved_date?: string | null;
  tech_frontend?: string | null;
  tech_backend?: string | null;
  tech_cloud?: string | null;
  tech_database?: string | null;
  description?: string | null;
  members: ProjectMember[];
  deployment?: ProjectDeployment | null;
  credentials: ProjectCredential[];
  total_tasks_count: number;
  completed_tasks_count: number;
  progress_percentage: number;
  total_estimated_minutes?: number;
  actual_work_minutes?: number;
  overdue_tasks_count?: number;
  created_at: string;
  created_by?: number | null;
}

export interface CreateProjectPayload {
  project_name: string;
  project_key?: string;
  project_type: ProjectType;
  category: ProjectCategory;
  other_category?: string;
  project_status?: ProjectStatus;
  start_date: string;
  deadline: string;
  project_manager_id: number;
  member_ids: number[];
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
    admin_label: string;
    admin_id: string;
    admin_password: string;
  }>;
}

export interface ProjectsFilterParams {
  status?: string;
  project_type?: string;
  project_manager_id?: number;
  start_date?: string;
  end_date?: string;
  search?: string;
}

export type SprintStatus = 'planned' | 'active' | 'completed';

export interface SprintItem {
  sprint_id: number;
  project_id: number;
  sprint_name: string;
  start_date: string;
  end_date: string;
  sprint_goal?: string | null;
  status: SprintStatus;
  started_at?: string | null;
  completed_at?: string | null;
  total_tasks_count: number;
  completed_tasks_count: number;
  progress_percentage: number;
  points_total?: number;
  points_todo?: number;
  points_in_progress?: number;
  points_done?: number;
  created_at: string;
}

export interface ProjectBacklogSummary {
  total_tasks_count: number;
  points_total: number;
  points_todo: number;
  points_in_progress: number;
  points_done: number;
}

export interface CreateSprintPayload {
  sprint_name: string;
  start_date: string;
  end_date: string;
  sprint_goal?: string;
  status?: SprintStatus;
}

export interface StartSprintPayload {
  sprint_name?: string;
  start_date?: string;
  end_date?: string;
  sprint_goal?: string;
}

export type SprintReportMetric = 'points' | 'count';

export interface SprintReportIssueItem {
  task_id: number;
  task_code: string;
  title: string;
  priority: string;
  stage: string;
  story_points: number | null;
  issue_type_id: number | null;
  issue_type_code: string;
  issue_type_label: string;
  epic_id: number | null;
  epic_key: string | null;
  epic_name: string | null;
  epic_color: string | null;
  assignees: Array<{
    emp_id: number;
    name: string;
    email: string;
    profile_picture?: string | null;
  }>;
  added_after_start: boolean;
}

export interface BurndownPoint {
  date: string;
  label: string;
  is_non_working: boolean;
  non_working_reason: string | null;
  ideal_remaining: number;
  actual_remaining: number | null;
  scope_change: number;
  completed_on_day: number;
}

export interface SprintReportResult {
  sprint: {
    sprint_id: number;
    project_id: number;
    sprint_name: string;
    sprint_goal: string | null;
    status: SprintStatus;
    start_date: string;
    end_date: string;
    started_at: string | null;
    completed_at: string | null;
  };
  metric: SprintReportMetric;
  has_historical_events: boolean;
  reports_available_from: string | null;
  summary: {
    committed_points: number;
    completed_points: number;
    not_completed_points: number;
    removed_points: number;
    added_points: number;
    committed_count: number;
    completed_count: number;
    not_completed_count: number;
    removed_count: number;
    added_count: number;
    completion_pct: number;
  };
  burndown: BurndownPoint[];
  buckets: {
    completed: SprintReportIssueItem[];
    not_completed: SprintReportIssueItem[];
    removed: SprintReportIssueItem[];
  };
}

export interface VelocitySprintEntry {
  sprint_id: number;
  sprint_name: string;
  start_date: string;
  end_date: string;
  completed_at: string | null;
  committed_points: number;
  completed_points: number;
  committed_count: number;
  completed_count: number;
  has_historical_events: boolean;
}

export interface VelocityReportResult {
  sprints: VelocitySprintEntry[];
  average_velocity_points: number;
  has_partial_history: boolean;
}

export interface ProjectTaskItem {
  task_id: number;
  task_code?: string;
  title: string;
  description?: string | null;
  priority?: string;
  stage?: string;
  status?: string;
  start_date?: string | null;
  due_date?: string | null;
  allocated_minutes?: number | null;
  remaining_estimate_minutes?: number | null;
  effective_remaining_minutes?: number;
  qa_estimate_minutes?: number | null;
  overrun_notified_at?: string | null;
  is_over_estimate?: boolean;
  story_points?: number | null;
  issue_type_id?: number | null;
  issue_type_code?: string | null;
  issue_type_label?: string | null;
  epic_id?: number | null;
  epic_key?: string | null;
  epic_name?: string | null;
  epic_color?: string | null;
  fix_version_id?: number | null;
  fix_version_name?: string | null;
  rank?: string | null;
  sprint_id?: number | null;
  parent_task_id?: number | null;
  project_id: number;
  /** Tester a finished task goes to before approval; null when the task has no QA step. */
  qa_assignee_id?: number | null;
  qa_assignee_name?: string | null;
  /** Set while the task is being reworked after QA or the approver sent it back. */
  review_note?: string | null;
  assignees: Array<{
    emp_id: number;
    name: string;
    email: string;
    profile_picture?: string | null;
  }>;
  progress_percentage: number;
  /** Exact seconds worked, from the work log. */
  logged_seconds?: number;
  /** Seconds each employee worked on this task. */
  time_by_employee?: Array<{
    employee_id: number;
    employee_name: string;
    seconds: number;
    development_seconds?: number;
    qa_seconds?: number;
    bug_fix_seconds?: number;
  }>;
  /** Minutes logged on this task, by work type. */
  category_totals?: { development_minutes: number; qa_minutes: number; bug_fix_minutes: number; total_minutes: number };
  labels?: Array<{
    label_id: number;
    project_id: number;
    name: string;
    color: string;
    description: string | null;
    created_at?: string;
    updated_at?: string;
  }>;
  components?: Array<{
    component_id: number;
    name: string;
  }>;
  is_blocked?: boolean;
  blocked_by_count?: number;
  blocked_by_codes?: string[];
  attachment_count?: number;
  created_at: string;
}

/** Same fields as Create Task in the Task Module, plus Sprint (Project BFD 2.7). */
export interface CreateProjectTaskPayload {
  title: string;
  description?: string;
  priority?: 'low' | 'medium' | 'high';
  allocated_minutes?: number;
  story_points?: number | null;
  sprint_id?: number;
  assignee_ids: number[];
  task_type_id?: number;
  issue_type_id?: number | null;
  epic_id?: number | null;
  other_task_type?: string;
  /** Optional QA step: who tests the issue after the developer finishes it. */
  qa_assignee_id?: number;
  has_sub_tasks?: boolean;
  lead_employee_id?: number;
  sub_tasks?: Array<{
    title: string;
    description?: string;
    allocated_minutes?: number;
    story_points?: number | null;
    assignee_ids: number[];
    priority?: 'low' | 'medium' | 'high';
    task_type_id?: number;
    other_task_type?: string;
  }>;
}

/** A file shared in a discussion or in the comments of an issue */
export interface DiscussionAttachment {
  attachment_id: number;
  name: string;
  mime: string;
  size: number;
  url: string;
}

export interface ProjectDiscussionItem {
  message_id: string;
  project_id: number;
  sender_emp_id: number;
  sender_name: string;
  sender_avatar?: string | null;
  message: string;
  attachments?: DiscussionAttachment[];
  created_at: string;
}

export interface ProjectActivityLogItem {
  log_id: string;
  project_id: number;
  actor_emp_id: number;
  actor_name: string;
  actor_avatar?: string | null;
  action_type: string;
  description: string;
  created_at: string;
}

export type BugStatus =
  | 'new'
  | 'open'
  | 'ready_for_dev'
  | 'dev_in_progress'
  | 'ready_for_qa'
  | 'qa_in_progress'
  | 'done'
  | 'not_a_bug';

/** The code of a Bug Priority row in Master Data (Settings > Projects > Bug Priorities) */
export type BugPriority = string;

/** The code of a Bug Type row in Master Data (Settings > Projects > Bug Types) */
export type BugType = string;

export interface BugCommentItem {
  comment_id: number;
  bug_id: number;
  emp_id: number;
  author_name: string;
  author_avatar?: string | null;
  comment: string;
  created_at: string;
}

export interface BugHistoryItem {
  history_id: string;
  bug_id: number;
  actor_emp_id: number;
  actor_name: string;
  from_status?: string | null;
  /** The status moved to, or timer_paused, timer_resumed, on_hold, hold_removed */
  to_status: BugStatus | string;
  note?: string | null;
  created_at: string;
}

/** A timed stretch (no id) or work logged by hand. */
export interface BugWorkLogItem {
  work_log_id: number | null;
  source: 'timer' | 'manual';
  employee_id: number | null;
  employee_name: string;
  category: 'development' | 'qa';
  started_at: string;
  duration_seconds: number;
  /** Development after a failed QA */
  rework?: boolean;
  description: string | null;
}

export interface BugWorkLogPayload {
  time_spent: string;
  started_at?: string;
  category: 'development' | 'qa';
  description?: string;
}

export interface ProjectBugItem {
  bug_id: number;
  bug_code: string;
  project_id: number;
  task_id?: number | null;
  /** The issue this bug was found in, in the bug's details */
  linked_task?: { task_id: number; task_code: string; title: string } | null;
  title: string;
  description: string;
  steps_to_reproduce: string;
  expected_result: string;
  actual_result: string;
  assigned_to: number;
  assigned_to_name?: string;
  assigned_to_avatar?: string | null;
  reported_by: number;
  reported_by_name?: string;
  reported_by_avatar?: string | null;
  /** Who tests the fix; empty means the person who reported the bug. */
  qa_assignee_id?: number | null;
  qa_assignee_name?: string | null;
  priority: BugPriority;
  status: BugStatus;
  bug_type: BugType;
  other_bug_type?: string | null;
  attachment_url?: string | null;
  start_date?: string | null;
  due_date?: string | null;
  dev_started_at?: string | null;
  dev_ended_at?: string | null;
  qa_started_at?: string | null;
  qa_ended_at?: string | null;
  total_time_minutes: number;
  /** Time already spent in development / QA, in seconds (all rounds), without the stretch that is still open */
  dev_closed_seconds?: number;
  /** How many times the bug came back (failed QA or reopened), how many of those were reopened after Done, and the development time spent after that (part of `dev_closed_seconds`) */
  rework_count?: number;
  reopen_count?: number;
  rework_closed_seconds?: number;
  rework_running?: boolean;
  /** Finished work per person, in bug lists */
  time_by_employee?: Array<{ employee_id: number; employee_name: string; seconds: number; bug_fix_seconds: number; qa_seconds: number }>;
  qa_closed_seconds?: number;
  /** When the open development / QA stretch began; null when that stage is not running */
  dev_running_since?: string | null;
  qa_running_since?: string | null;
  /** The bug's clock is running; false while it is paused */
  is_timer_running?: boolean;
  timer_started_by?: number | null;
  on_hold_reason?: string | null;
  on_hold_at?: string | null;
  timer_started_by_name?: string | null;
  timer_paused_reason?: string | null;
  on_hold_by_name?: string | null;
  /** Minutes logged by hand, on top of the timed work */
  logged_minutes?: number;
  work_logs?: BugWorkLogItem[];
  created_at: string;
  comments?: BugCommentItem[];
  history?: BugHistoryItem[];
}

export interface CreateProjectBugPayload {
  title: string;
  description: string;
  steps_to_reproduce: string;
  expected_result: string;
  actual_result: string;
  assigned_to: number;
  qa_assignee_id?: number;
  priority?: BugPriority;
  bug_type: BugType;
  other_bug_type?: string;
  attachment_url?: string;
  task_id?: number;
  start_date?: string;
  due_date?: string;
  /** Screenshot or document, max 5 MB (uploaded before the bug is saved). */
  attachment_file?: File | null;
}


/** A client (a won company) that a project can be for. */
export interface ClientOption {
  client_id: number;
  client_code: string | null;
  name: string;
}

export interface DeliveryCheck {
  key: 'sprints' | 'issues' | 'bugs';
  label: string;
  done: boolean;
  open: number;
  detail: string;
}

/** Is the project ready to be delivered, and what is still open. */
export interface DeliveryReadiness {
  ready: boolean;
  checks: DeliveryCheck[];
  blockers: string[];
  counts: {
    openSprints: number;
    openIssues: number;
    openBugs: number;
    overdueIssues: number;
    estimatedMinutes: number;
    loggedSeconds: number;
  };
}
