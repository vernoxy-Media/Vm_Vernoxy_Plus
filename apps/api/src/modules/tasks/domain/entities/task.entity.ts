import { TaskLabelEntity } from './task-label.entity';
import type { TaskCategoryTotals } from './task-work-log.entity';

export type TaskStage = 'assigned' | 'in_progress' | 'in_qa' | 'hold' | 'requested' | 'completed';
export type TaskPriority = 'low' | 'medium' | 'high' | 'critical';
export type TaskSource = 'personal' | 'project' | 'quick';

export type TaskEventType =
  | 'created'
  | 'edited'
  | 'assignee_added'
  | 'assignee_removed'
  | 'stage_changed'
  | 'hold'
  | 'requested'
  | 'withdrawn'
  | 'approved'
  | 'rejected'
  | 'reopened';

export interface TaskAssigneeEntity {
  task_assignee_id: number;
  task_id: number;
  employee_id: number;
  name: string;
  email: string;
  avatar_url: string | null;
}

export interface TaskWorkLogItem {
  log_id: string;
  employee_id: number;
  employee_name: string;
  action: 'start' | 'pause' | 'resume' | 'finish';
  timestamp: string;
  duration_seconds?: number;
  note?: string | null;
  /** 'qa' when the tester logged it while the task was In QA; missing for development time. */
  phase?: 'qa';
}

export interface TaskEntity {
  task_id: number;
  task_code: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  task_type_id: number | null;
  task_type_label: string | null;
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
  start_date: string | null;
  due_date: string | null;
  allocated_minutes: number | null;
  stage: TaskStage;
  review_note: string | null;
  hold_reason: string | null;
  source: TaskSource;
  parent_task_id: number | null;
  parent_task_code?: string | null;
  parent_task_title?: string | null;
  /** The project the task belongs to (a subtask takes its parent's); null for a personal or quick task. */
  project_id?: number | null;
  project_no?: string | null;
  project_name?: string | null;
  sprint_id?: number | null;
  /** Manager of the task's project; may approve or send back its submitted tasks. */
  project_manager_id?: number | null;
  lead_employee_id: number | null;
  lead_employee_name?: string | null;
  /** The tester a project task goes to after the developer finishes it; null when the task has no QA step. */
  qa_assignee_id?: number | null;
  qa_assignee_name?: string | null;
  story_points?: number | null;
  has_sub_tasks: boolean;
  other_task_type: string | null;
  sub_tasks_count?: number;
  sub_tasks?: TaskEntity[];
  started_at: Date | null;
  actual_minutes: number;
  own_actual_minutes?: number;
  remaining_estimate_minutes?: number | null;
  effective_remaining_minutes?: number;
  qa_estimate_minutes?: number | null;
  overrun_notified_at?: Date | null;
  is_over_estimate?: boolean;
  category_totals?: TaskCategoryTotals;
  own_category_totals?: TaskCategoryTotals;
  is_timer_running: boolean;
  timer_started_at: Date | null;
  timer_started_by?: number | null;
  /** Set by "start" when the person had other timers running: those were paused (one timer per person). */
  paused_other_tasks?: Array<{ task_id: number; task_code: string; title: string; logged_minutes: number }>;
  /** The same for bugs the person was working on. */
  paused_other_bugs?: Array<{ bug_id: number; bug_code: string; title: string; logged_minutes: number }>;
  work_logs: TaskWorkLogItem[];
  requested_at: Date | null;
  completed_at: Date | null;
  completed_by: number | null;
  completed_by_name: string | null;
  self_approved: boolean;
  row_version: number;
  created_at: Date;
  created_by: number | null;
  created_by_name: string | null;
  assignees: TaskAssigneeEntity[];
  labels?: TaskLabelEntity[];
  components?: Array<{ component_id: number; name: string }>;
  is_blocked?: boolean;
  blocked_by_count?: number;
  blocked_by_codes?: string[];
  attachment_count?: number;
}

export interface TaskHistoryEntity {
  history_id: string;
  task_id: number;
  event_type: TaskEventType;
  actor_id: number | null;
  actor_name: string | null;
  from_stage: TaskStage | null;
  to_stage: TaskStage | null;
  note: string | null;
  changes: Record<string, unknown> | null;
  created_at: Date;
}
