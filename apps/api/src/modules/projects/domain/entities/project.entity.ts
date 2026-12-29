export type ProjectType = 'client' | 'internal' | 'product' | 'maintenance' | (string & {});
/** The code of a Service Fit in Master Data (the same list leads use). */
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

export interface ProjectMemberEntity {
  member_id: number;
  project_id: number;
  employee_id: number;
  name: string;
  email: string;
  profile_picture?: string | null;
  role_in_project: string;
}

export interface ProjectDeploymentEntity {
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

export interface ProjectCredentialEntity {
  credential_id: number;
  project_id: number;
  admin_label?: string | null;
  admin_id: string;
  admin_password_encrypted: string;
}

export interface ProjectEntity {
  project_id: number;
  project_no: string;
  /** Jira-style key; the project's issues are keyed PWA-1, PWA-2, ... */
  project_key: string;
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
  client_id?: number | null;
  client_name?: string | null;
  lead_received_date?: string | null;
  project_approved_date?: string | null;
  tech_frontend?: string | null;
  tech_backend?: string | null;
  tech_cloud?: string | null;
  tech_database?: string | null;
  description?: string | null;
  members: ProjectMemberEntity[];
  deployment?: ProjectDeploymentEntity | null;
  credentials?: ProjectCredentialEntity[];
  total_tasks_count: number;
  completed_tasks_count: number;
  progress_percentage: number;
  total_estimated_minutes?: number;
  actual_work_minutes?: number;
  /** Open top-level tasks whose due date has passed. */
  overdue_tasks_count?: number;
  created_at: string;
  created_by?: number | null;
}

export interface ProjectSummaryStats {
  total_projects: number;
  in_progress_projects: number;
  planning_projects: number;
  completed_projects: number;
}

export type SprintStatus = 'planned' | 'active' | 'completed';

export interface SprintEntity {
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
  points_total?: number;
  points_todo?: number;
  points_in_progress?: number;
  points_done?: number;
  created_at: string;
  created_by?: number | null;
}

export interface BacklogSummaryEntity {
  project_id: number;
  total_tasks_count: number;
  points_total: number;
  points_todo: number;
  points_in_progress: number;
  points_done: number;
}

export interface ProjectTaskEntity {
  task_id: number;
  task_code: string;
  project_id: number;
  sprint_id?: number | null;
  sprint_name?: string | null;
  /** Set when this task is a sub-task of another task. */
  parent_task_id?: number | null;
  title: string;
  description?: string | null;
  priority: string;
  stage: string;
  status?: string;
  progress_percentage: number;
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
  /** Tester a finished task goes to before approval; null when the task has no QA step. */
  qa_assignee_id?: number | null;
  qa_assignee_name?: string | null;
  /** Why QA or the approver sent the task back to the developer; set while it is being reworked. */
  review_note?: string | null;
  /** Exact seconds worked on this task, from its work log. */
  logged_seconds: number;
  /** Seconds each employee worked on this task. */
  time_by_employee: Array<{
    employee_id: number;
    employee_name: string;
    seconds: number;
    /** The same time split by work type. */
    development_seconds?: number;
    qa_seconds?: number;
    bug_fix_seconds?: number;
  }>;
  assignees: Array<{
    emp_id: number;
    name: string;
    email: string;
    profile_picture?: string | null;
  }>;
  labels?: Array<{
    label_id: number;
    project_id: number;
    name: string;
    color: string;
    description: string | null;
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
  created_by?: number | null;
  created_by_name?: string | null;
}
