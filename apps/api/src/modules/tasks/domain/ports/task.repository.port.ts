import { TaskLabelEntity } from '../entities/task-label.entity';
import {
  TaskEntity,
  TaskHistoryEntity,
  TaskPriority,
  TaskSource,
  TaskStage,
} from '../entities/task.entity';
import type { TaskAutomationContext } from './automation-event.port';

export interface TaskBoardCard {
  task_id: number;
  task_code: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  task_type_id: number | null;
  task_type_label: string | null;
  issue_type_id: number | null;
  issue_type_code: string;
  issue_type_label: string;
  epic_id: number | null;
  epic_key: string | null;
  epic_name: string | null;
  epic_color: string | null;
  fix_version_id: number | null;
  fix_version_name: string | null;
  rank: string | null;
  due_date: string | null;
  allocated_minutes: number | null;
  stage: TaskStage;
  source: TaskSource;
  hold_reason: string | null;
  has_sub_tasks: boolean;
  sub_tasks_count: number;
  lead_employee_id: number | null;
  lead_employee_name: string | null;
  other_task_type: string | null;
  parent_task_id: number | null;
  parent_task_code?: string | null;
  parent_task_title?: string | null;
  /** The project the task belongs to (a subtask takes its parent's); null for a personal or quick task. */
  project_id?: number | null;
  project_no?: string | null;
  project_name?: string | null;
  is_overdue: boolean;
  started_at?: Date | null;
  actual_minutes?: number;
  remaining_estimate_minutes?: number | null;
  effective_remaining_minutes?: number;
  qa_estimate_minutes?: number | null;
  overrun_notified_at?: Date | null;
  is_over_estimate?: boolean;
  is_timer_running?: boolean;
  timer_started_at?: Date | null;
  requested_at: Date | null;
  completed_at: Date | null;
  created_at: Date;
  created_by?: number | null;
  created_by_name?: string | null;
  /** The tester (QA assignee) of the task, if any. */
  qa_assignee_id?: number | null;
  story_points?: number | null;
  /** The viewer is only this task's tester (not working on it): shown on their board to plan the testing. */
  as_tester?: boolean;
  assignees: {
    employee_id: number;
    name: string;
    email: string;
    avatar_url: string | null;
  }[];
  labels?: TaskLabelEntity[];
  components?: Array<{ component_id: number; name: string }>;
  is_blocked?: boolean;
  blocked_by_count?: number;
  blocked_by_codes?: string[];
}

export interface TaskBoardResult {
  columns: {
    assigned: TaskBoardCard[];
    in_progress: TaskBoardCard[];
    hold: TaskBoardCard[];
    requested: TaskBoardCard[];
    completed: TaskBoardCard[];
  };
  counts: {
    assigned: number;
    in_progress: number;
    hold: number;
    requested: number;
    completed: number;
    total: number;
  };
}

export interface TaskSummaryResult {
  total: number;
  todo_or_in_progress: number;
  on_hold: number;
  submitted: number;
  approved: number;
  assigned: number;
  in_progress: number;
  requested: number;
  overdue: number;
  completed_today: number;
  completed_this_month: number;
}

export interface TaskBoardFilters {
  search?: string;
  priority?: TaskPriority;
  task_type_id?: number;
  issue_type_id?: number;
  issue_type?: string;
  epic_id?: number;
  fix_version_id?: number;
  component_id?: number;
  assignee_id?: number;
  stage?: TaskStage;
  source?: TaskSource;
  overdue_only?: boolean;
  label?: string;
  /** Only tasks of projects this Project Manager manages. Set by the server, never taken from the request. */
  project_manager_id?: number | null;
  /** Return tasks the viewer is watching but not assigned to. */
  watching?: boolean;
  /** Set by the server from AccessPolicy when filtering watched tasks. */
  is_admin?: boolean;
}

export interface CreateSubTaskRepoInput {
  title: string;
  description?: string | null;
  priority?: TaskPriority;
  task_type_id?: number | null;
  other_task_type?: string | null;
  allocated_minutes?: number | null;
  story_points?: number | null;
  assignee_ids: number[];
  due_date?: string | null;
  start_date?: string | null;
}

export interface AddSubTaskRepoInput extends CreateSubTaskRepoInput {
  actor_emp_id: number;
  automation_context?: TaskAutomationContext;
}

export interface CreateTaskRepoInput {
  task_code: string;
  title: string;
  description?: string | null;
  priority?: TaskPriority;
  task_type_id?: number | null;
  issue_type_id?: number | null;
  epic_id?: number | null;
  fix_version_id?: number | null;
  fix_version_history_note?: string | null;
  component_ids?: number[];
  due_date?: string | null;
  start_date?: string | null;
  allocated_minutes?: number | null;
  story_points?: number | null;
  assignee_ids: number[];
  created_by: number;
  source?: TaskSource;
  parent_task_id?: number | null;
  lead_employee_id?: number | null;
  has_sub_tasks?: boolean;
  other_task_type?: string | null;
  sub_tasks?: CreateSubTaskRepoInput[];
  /** Project Task (Project Management BFD 2.7). */
  project_id?: number | null;
  sprint_id?: number | null;
  /** Tester a finished project task goes to before approval; null for no QA step. */
  qa_assignee_id?: number | null;
  automation_context?: TaskAutomationContext;
}

export interface UpdateTaskRepoInput {
  title?: string;
  description?: string | null;
  priority?: TaskPriority;
  task_type_id?: number | null;
  issue_type_id?: number | null;
  issue_type_history_note?: string | null;
  epic_id?: number | null;
  epic_history_note?: string | null;
  fix_version_id?: number | null;
  fix_version_history_note?: string | null;
  component_ids?: number[];
  due_date?: string | null;
  start_date?: string | null;
  allocated_minutes?: number | null;
  assignee_ids?: number[];
  updated_by: number;
  lead_employee_id?: number | null;
  other_task_type?: string | null;
  qa_assignee_id?: number | null;
  story_points?: number | null;
  story_points_history_note?: string | null;
  automation_context?: TaskAutomationContext;
}

export interface UpdateTaskEstimatesRepoInput {
  allocated_minutes?: number | null;
  remaining_estimate_minutes?: number | null;
  qa_estimate_minutes?: number | null;
  overrun_notified_at?: Date | null;
  actor_emp_id: number;
  history_notes: string[];
}

export interface MoveStageRepoInput {
  target_stage: TaskStage;
  actor_emp_id: number;
  note?: string | null;
  hold_reason?: string | null;
  self_approved?: boolean;
  automation_context?: TaskAutomationContext;
}

export interface TrackWorkSessionRepoInput {
  action: 'start' | 'pause' | 'finish';
  actor_emp_id: number;
  actor_name: string;
  note?: string | null;
}

export interface TaskRepositoryPort {
  /** PWA-12 for a project issue (the project's own counter), TSK-YYYY-NNNN for a task outside a project. */
  getNextTaskCode(year: number, projectId?: number | null): Promise<string>;
  createTask(input: CreateTaskRepoInput): Promise<TaskEntity>;
  findById(taskId: number): Promise<TaskEntity | null>;
  findByCode(taskCode: string): Promise<TaskEntity | null>;
  updateTask(taskId: number, input: UpdateTaskRepoInput): Promise<TaskEntity>;
  updateTaskEstimates(
    taskId: number,
    input: UpdateTaskEstimatesRepoInput,
  ): Promise<{ task: TaskEntity; updatedParent: TaskEntity | null }>;
  /**
   * Adds a sub-task to an existing task. The parent becomes a container: its estimate is the total of
   * its sub-tasks, the sub-task's employees join the parent, and a task already In Review goes back to In Progress.
   */
  addSubTask(parentTaskId: number, input: AddSubTaskRepoInput): Promise<{ parent: TaskEntity; sub_task: TaskEntity }>;
  moveStage(taskId: number, input: MoveStageRepoInput): Promise<TaskEntity>;
  /** Project Manager of the task's project (own or parent task), for Project Task approval. */
  getTaskProjectManagerId(taskId: number): Promise<number | null>;
  /** master_lookup code of a task type (e.g. 'other'), or null if it is not an active task type. */
  getTaskTypeCode(taskTypeId: number): Promise<string | null>;
  /** Active issue_type lookup row, or null if invalid/inactive. */
  getIssueTypeOption(issueTypeId: number): Promise<{ lookup_id: number; code: string; label: string } | null>;
  /** Pauses the employee's running task timer (break, clock-out). Returns the paused task ids. */
  pauseRunningTasks(empId: number, reason: string): Promise<number[]>;
  trackWorkSession(taskId: number, input: TrackWorkSessionRepoInput): Promise<TaskEntity>;
  getBoard(filters?: TaskBoardFilters): Promise<TaskBoardResult>;
  getMyBoard(empId: number, filters?: TaskBoardFilters): Promise<TaskBoardResult>;
  getSummary(projectManagerId?: number | null): Promise<TaskSummaryResult>;
  getMySummary(empId: number): Promise<TaskSummaryResult>;
  getPendingReviewCount(projectManagerId?: number | null): Promise<number>;
  getHistory(taskId: number): Promise<TaskHistoryEntity[]>;
  getSubTasks(parentTaskId: number): Promise<TaskEntity[]>;
  moveTaskSprint(taskId: number, sprintId: number | null, actorEmpId: number): Promise<TaskEntity>;
  softDeleteTask(taskId: number, actorEmpId: number): Promise<void>;
  getProjectActiveMemberIds(projectId: number): Promise<number[]>;
  getSprintInfo(
    sprintId: number,
  ): Promise<{ sprint_id: number; project_id: number; sprint_name: string; status: string } | null>;
  reopenTask(
    taskId: number,
    input: { reason: string; actor_emp_id: number; actor_name: string },
  ): Promise<{ task: TaskEntity; reopenedParent: TaskEntity | null }>;
  convertQuickTask(
    taskId: number,
    input: {
      project_id: number;
      issue_type_id?: number | null;
      epic_id?: number | null;
      sprint_id?: number | null;
      actor_emp_id: number;
    },
  ): Promise<TaskEntity>;
  resolveIssueKey(
    key: string,
  ): Promise<{ task_id: number; project_id: number | null; task_code: string } | null>;
  cloneTask(
    taskId: number,
    input: {
      title: string;
      include_subtasks: boolean;
      include_links: boolean;
      include_labels_components: boolean;
      actor_emp_id: number;
    },
  ): Promise<TaskEntity>;
  getMoveProjectPreview(
    taskId: number,
    targetProjectId: number,
  ): Promise<{
    task_id: number;
    task_code: string;
    source_project_id: number | null;
    target_project_id: number;
    target_project_key: string;
    target_project_name: string;
    target_project_manager_id: number | null;
    next_key_preview: string;
    subtasks_count: number;
    cleared_sprint_name: string | null;
    cleared_epic_name: string | null;
    cleared_fix_version_name: string | null;
    cleared_labels: string[];
    cleared_components: string[];
    cleared_assignees: string[];
    cleared_lead_name: string | null;
    cleared_qa_name: string | null;
    moved_bugs: string[];
    cleared_bug_assignees: Array<{ bug_code: string; assignee_name: string }>;
  } | null>;
  moveTaskToProject(
    taskId: number,
    input: {
      target_project_id: number;
      actor_emp_id: number;
    },
  ): Promise<{
    task: TaskEntity;
    old_task_code: string;
    new_task_code: string;
    source_project_id: number;
    target_project_id: number;
    moved_subtask_count: number;
  }>;
  convertTaskHierarchyType(
    taskId: number,
    input: {
      convert_to_subtask: boolean;
      parent_task_id?: number | null;
      issue_type_id?: number | null;
      history_note: string;
      actor_emp_id: number;
    },
  ): Promise<TaskEntity>;
}
