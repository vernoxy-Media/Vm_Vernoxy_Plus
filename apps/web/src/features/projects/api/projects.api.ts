import { customFetch } from '@vernoxy-pulse/api-client';
import type {
  AssignableEmployee,
  ClientOption,
  CreateProjectPayload,
  CreateProjectTaskPayload,
  CreateSprintPayload,
  DeliveryReadiness,
  ProjectActivityLogItem,
  BugWorkLogPayload,
  ProjectBugItem,
  CreateProjectBugPayload,
  ProjectDiscussionItem,
  DiscussionAttachment,
  ProjectBacklogSummary,
  ProjectItem,
  ProjectStatus,
  ProjectTaskItem,
  ProjectsFilterParams,
  SprintItem,
  StartSprintPayload,
  SprintReportMetric,
  SprintReportResult,
  VelocityReportResult,
} from '../types';

const BASE_URL = '/api/v1/projects';

export async function fetchProjects(params?: ProjectsFilterParams): Promise<ProjectItem[]> {
  const query = new URLSearchParams();
  if (params?.status && params.status !== 'all') {
    query.set('status', params.status);
  }
  if (params?.project_type && params.project_type !== 'all') {
    query.set('project_type', params.project_type);
  }
  if (params?.project_manager_id) {
    query.set('project_manager_id', String(params.project_manager_id));
  }
  if (params?.start_date) {
    query.set('start_date', params.start_date);
  }
  if (params?.end_date) {
    query.set('end_date', params.end_date);
  }
  if (params?.search && params.search.trim().length > 0) {
    query.set('search', params.search.trim());
  }

  const qs = query.toString();
  const url = qs ? `${BASE_URL}?${qs}` : BASE_URL;

  try {
    return await customFetch<ProjectItem[]>(url);
  } catch (err) {
    console.warn('Failed to fetch projects:', err);
    return [];
  }
}

// The Projects page, the project drawer and the dashboard all ask for this list when they open, often together.
// One request serves them all for 30 s; a failed request is not kept.
const ASSIGNABLE_TTL_MS = 30_000;
let assignableCache: { at: number; promise: Promise<AssignableEmployee[]> } | null = null;

export async function fetchAssignableEmployees(): Promise<AssignableEmployee[]> {
  if (assignableCache && Date.now() - assignableCache.at < ASSIGNABLE_TTL_MS) return assignableCache.promise;
  const promise = customFetch<AssignableEmployee[]>(`${BASE_URL}/assignable-employees`);
  assignableCache = { at: Date.now(), promise };
  try {
    return await promise;
  } catch (err) {
    assignableCache = null;
    console.warn('Failed to fetch assignable employees:', err);
    return [];
  }
}

export async function fetchProjectDetail(projectId: number): Promise<ProjectItem> {
  return customFetch<ProjectItem>(`${BASE_URL}/${projectId}`);
}

export async function createProject(payload: CreateProjectPayload): Promise<ProjectItem> {
  return customFetch<ProjectItem>(BASE_URL, {
    method: 'POST',
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function updateProject(
  projectId: number,
  payload: Partial<CreateProjectPayload>
): Promise<ProjectItem> {
  return customFetch<ProjectItem>(`${BASE_URL}/${projectId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function updateProjectStatus(
  projectId: number,
  status: ProjectStatus,
  reason?: string,
  /** Admin only: deliver even though work is still open (a reason is required). */
  force?: boolean
): Promise<ProjectItem> {
  return customFetch<ProjectItem>(`${BASE_URL}/${projectId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status, reason, force }),
    headers: { 'Content-Type': 'application/json' },
  });
}

/** What is still open in the project, for the delivery check. */
export async function fetchDeliveryReadiness(projectId: number): Promise<DeliveryReadiness> {
  return customFetch<DeliveryReadiness>(`${BASE_URL}/${projectId}/delivery-readiness`);
}

/** A bug from any project that is assigned to, or was reported by, the signed-in employee. */
export interface MyBugItem {
  bug_id: number;
  bug_code: string;
  project_id: number;
  project_no: string | null;
  project_name: string | null;
  task_id?: number | null;
  title: string;
  priority: string;
  status: string;
  /** The bug's clock is running; false while it is paused */
  is_timer_running?: boolean;
  timer_started_by?: number | null;
  on_hold_reason?: string | null;
  on_hold_at?: string | null;
  assigned_to: number | null;
  assigned_to_name: string;
  reported_by: number | null;
  reported_by_name: string;
  /** Who tests the fix; empty means the person who reported the bug */
  qa_assignee_id?: number | null;
  qa_assignee_name?: string | null;
  start_date: string | null;
  due_date: string | null;
  created_at: string;
}

/** Admin: pass an employee id, or 'all', to see their bugs instead of your own. */
export async function fetchMyBugs(employeeId?: string): Promise<MyBugItem[]> {
  return customFetch<MyBugItem[]>(`${BASE_URL}/my-bugs${employeeId ? `?employee_id=${encodeURIComponent(employeeId)}` : ''}`);
}

/** The project a bug is in. Notifications know only the bug, and a project manager's own list does not hold every bug they review. */
export async function fetchBugLocation(bugId: number): Promise<{ bug_id: number; project_id: number }> {
  return customFetch<{ bug_id: number; project_id: number }>(`${BASE_URL}/bug-location/${bugId}`);
}

/** Clients to choose from when creating or editing a project. */
export async function fetchClientOptions(): Promise<ClientOption[]> {
  return customFetch<ClientOption[]>(`${BASE_URL}/client-options`);
}

export async function fetchProjectSprints(projectId: number): Promise<SprintItem[]> {
  try {
    return await customFetch<SprintItem[]>(`${BASE_URL}/${projectId}/sprints`);
  } catch (err) {
    console.warn(`Failed to fetch sprints for project ${projectId}:`, err);
    return [];
  }
}

export async function createSprint(
  projectId: number,
  payload: CreateSprintPayload
): Promise<SprintItem> {
  return customFetch<SprintItem>(`${BASE_URL}/${projectId}/sprints`, {
    method: 'POST',
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function updateSprint(
  projectId: number,
  sprintId: number,
  payload: Partial<CreateSprintPayload>
): Promise<SprintItem> {
  return customFetch<SprintItem>(`${BASE_URL}/${projectId}/sprints/${sprintId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function fetchSprintTasks(
  projectId: number,
  sprintId?: number
): Promise<ProjectTaskItem[]> {
  const url = sprintId
    ? `${BASE_URL}/${projectId}/tasks?sprint_id=${sprintId}`
    : `${BASE_URL}/${projectId}/tasks`;
  try {
    return await customFetch<ProjectTaskItem[]>(url);
  } catch (err) {
    console.warn(`Failed to fetch tasks for project ${projectId}:`, err);
    return [];
  }
}

export async function createProjectTask(
  projectId: number,
  payload: CreateProjectTaskPayload
): Promise<ProjectTaskItem> {
  return customFetch<ProjectTaskItem>(`${BASE_URL}/${projectId}/tasks`, {
    method: 'POST',
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function fetchProjectDiscussions(projectId: number): Promise<ProjectDiscussionItem[]> {
  try {
    return await customFetch<ProjectDiscussionItem[]>(`${BASE_URL}/${projectId}/discussions`);
  } catch (err) {
    console.warn(`Failed to fetch discussions for project ${projectId}:`, err);
    return [];
  }
}

export async function fetchProjectMentionable(projectId: number): Promise<Array<{ employee_id: number; name: string; email: string; profile_picture: string | null }>> {
  try {
    return await customFetch(`${BASE_URL}/${projectId}/mentionable`);
  } catch (err) {
    console.warn(`Failed to fetch mentionable people for project ${projectId}:`, err);
    return [];
  }
}

export async function createProjectDiscussion(
  projectId: number,
  message: string,
  attachments?: DiscussionAttachment[],
  tagged_employee_ids?: number[]
): Promise<ProjectDiscussionItem> {
  return customFetch<ProjectDiscussionItem>(`${BASE_URL}/${projectId}/discussions`, {
    method: 'POST',
    body: JSON.stringify({ message, attachments, tagged_employee_ids }),
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Uploads one file for a comment; the result is what createProjectDiscussion takes as an attachment. */
export async function uploadDiscussionFile(projectId: number, file: File): Promise<DiscussionAttachment> {
  const form = new FormData();
  form.append('file', file);
  form.append('entity_type', 'project_discussion');
  form.append('entity_id', String(projectId));
  const uploaded = await customFetch<{ attachment_id: number }>('/api/v1/attachments/upload', { method: 'POST', body: form });
  return {
    attachment_id: uploaded.attachment_id,
    name: file.name,
    mime: file.type || 'application/octet-stream',
    size: file.size,
    url: `/api/v1/attachments/${uploaded.attachment_id}/download`,
  };
}

export async function fetchProjectActivityLogs(projectId: number): Promise<ProjectActivityLogItem[]> {
  try {
    return await customFetch<ProjectActivityLogItem[]>(`${BASE_URL}/${projectId}/activity-logs`);
  } catch (err) {
    console.warn(`Failed to fetch activity logs for project ${projectId}:`, err);
    return [];
  }
}

export async function fetchProjectBugs(projectId: number): Promise<ProjectBugItem[]> {
  try {
    return await customFetch<ProjectBugItem[]>(`${BASE_URL}/${projectId}/bugs`);
  } catch (err) {
    console.warn(`Failed to fetch bugs for project ${projectId}:`, err);
    return [];
  }
}

export const BUG_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;

export async function createProjectBug(
  projectId: number,
  payload: CreateProjectBugPayload
): Promise<ProjectBugItem> {
  const { attachment_file, ...body } = payload;
  if (attachment_file) {
    // BFD 3.5: Attachment is optional, a screenshot or document of at most 5 MB.
    if (attachment_file.size > BUG_ATTACHMENT_MAX_BYTES) {
      throw new Error('The attachment cannot be larger than 5 MB.');
    }
    const form = new FormData();
    form.append('file', attachment_file);
    form.append('entity_type', 'project_bug');
    form.append('entity_id', '0');
    const uploaded = await customFetch<{ attachment_id: number; file_url?: string }>('/api/v1/attachments/upload', {
      method: 'POST',
      body: form,
    });
    body.attachment_url = `/api/v1/attachments/${uploaded.attachment_id}/download`;
  }
  return customFetch<ProjectBugItem>(`${BASE_URL}/${projectId}/bugs`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Change the start / due date of a bug. A date left out stays; null clears it. */
export async function updateBugDates(
  projectId: number,
  bugId: number,
  dates: { start_date?: string | null; due_date?: string | null },
): Promise<ProjectBugItem> {
  return customFetch<ProjectBugItem>(`${BASE_URL}/${projectId}/bugs/${bugId}/dates`, {
    method: 'PATCH',
    body: JSON.stringify(dates),
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Choose who tests a bug; null gives it back to whoever reported it. */
export async function updateBugQaAssignee(projectId: number, bugId: number, qaAssigneeId: number | null): Promise<ProjectBugItem> {
  return customFetch<ProjectBugItem>(`${BASE_URL}/${projectId}/bugs/${bugId}/qa-assignee`, {
    method: 'PATCH',
    body: JSON.stringify({ qa_assignee_id: qaAssigneeId }),
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function fetchProjectBugDetail(
  projectId: number,
  bugId: number
): Promise<ProjectBugItem> {
  return customFetch<ProjectBugItem>(`${BASE_URL}/${projectId}/bugs/${bugId}`);
}

export async function updateProjectBugStatus(
  projectId: number,
  bugId: number,
  status: string,
  note?: string
): Promise<ProjectBugItem> {
  return customFetch<ProjectBugItem>(`${BASE_URL}/${projectId}/bugs/${bugId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status, note }),
    headers: { 'Content-Type': 'application/json' },
  });
}

const bugAction = (projectId: number, bugId: number, path: string, method: string, body?: unknown) =>
  customFetch<ProjectBugItem>(`${BASE_URL}/${projectId}/bugs/${bugId}/${path}`, {
    method,
    ...(body ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}),
  });

export const setBugTimer = (projectId: number, bugId: number, action: 'pause' | 'resume') => bugAction(projectId, bugId, 'timer', 'PATCH', { action });
export const putBugOnHold = (projectId: number, bugId: number, reason: string) => bugAction(projectId, bugId, 'hold', 'POST', { reason });
export const takeBugOffHold = (projectId: number, bugId: number) => bugAction(projectId, bugId, 'hold', 'DELETE');
/** Adds work logged by hand, or changes it when its id is given. */
export const saveBugWorkLog = (projectId: number, bugId: number, payload: BugWorkLogPayload, workLogId?: number) =>
  bugAction(projectId, bugId, workLogId ? `work-logs/${workLogId}` : 'work-logs', workLogId ? 'PATCH' : 'POST', payload);
export const deleteBugWorkLog = (projectId: number, bugId: number, workLogId: number) => bugAction(projectId, bugId, `work-logs/${workLogId}`, 'DELETE');

export async function addProjectBugComment(
  projectId: number,
  bugId: number,
  comment: string
): Promise<any> {
  return customFetch(`${BASE_URL}/${projectId}/bugs/${bugId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ comment }),
    headers: { 'Content-Type': 'application/json' },
  });
}




/** Moves a task (with its sub-tasks) into a sprint, or back to the backlog when sprintId is null. */
export async function moveTaskToSprint(projectId: number, taskId: number, sprintId: number | null): Promise<void> {
  await customFetch(`${BASE_URL}/${projectId}/tasks/${taskId}/sprint`, {
    method: 'PATCH',
    body: JSON.stringify({ sprint_id: sprintId }),
    headers: { 'Content-Type': 'application/json' },
  });
}

export interface RankProjectTaskPayload {
  task_id: number;
  sprint_id?: number | null;
  before_task_id?: number | null;
  after_task_id?: number | null;
}

export interface RankProjectTaskResult {
  task_id: number;
  sprint_id: number | null;
  rank: string;
  rebalanced: boolean;
  moved_sprint: boolean;
}

/** Reorders a top-level task inside a sprint/backlog or moves it into another list at a specific slot. */
export async function rankProjectTask(
  projectId: number,
  payload: RankProjectTaskPayload,
): Promise<RankProjectTaskResult> {
  return customFetch<RankProjectTaskResult>(`${BASE_URL}/${projectId}/tasks/rank`, {
    method: 'POST',
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Starts a planned sprint with optional edits to name/dates/goal and captures initial baseline. */
export async function startSprint(
  projectId: number,
  sprintId: number,
  payload: StartSprintPayload = {},
): Promise<SprintItem> {
  return customFetch<SprintItem>(`${BASE_URL}/${projectId}/sprints/${sprintId}/start`, {
    method: 'POST',
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Fetches Burndown + Sprint Report buckets (visible read-only to all project members). */
export async function fetchSprintReport(
  projectId: number,
  sprintId: number,
  metric: SprintReportMetric = 'points',
): Promise<SprintReportResult> {
  return customFetch<SprintReportResult>(`${BASE_URL}/${projectId}/reports/sprint/${sprintId}?metric=${metric}`);
}

/** Fetches Velocity chart series across up to the last 7 completed sprints. */
export async function fetchVelocityReport(projectId: number): Promise<VelocityReportResult> {
  return customFetch<VelocityReportResult>(`${BASE_URL}/${projectId}/reports/velocity`);
}

/** Completes a sprint; unfinished tasks go to moveToSprintId, or to the backlog when it is null. */
export async function completeSprint(
  projectId: number,
  sprintId: number,
  moveToSprintId: number | null,
): Promise<{ sprint: SprintItem; moved_tasks: number }> {
  return customFetch<{ sprint: SprintItem; moved_tasks: number }>(`${BASE_URL}/${projectId}/sprints/${sprintId}/complete`, {
    method: 'POST',
    body: JSON.stringify({ move_to_sprint_id: moveToSprintId }),
    headers: { 'Content-Type': 'application/json' },
  });
}

export interface AddSubTaskPayload {
  title: string;
  description?: string;
  priority?: 'low' | 'medium' | 'high';
  allocated_minutes: number;
  story_points?: number | null;
  assignee_ids: number[];
  start_date?: string;
  due_date?: string;
  task_type_id?: number;
  other_task_type?: string;
}

/** Fetches aggregated story points across Backlog parent tasks (todo/in_progress/done/total). */
export async function fetchProjectBacklogSummary(projectId: number): Promise<ProjectBacklogSummary> {
  return customFetch<ProjectBacklogSummary>(`${BASE_URL}/${projectId}/backlog/summary`);
}

/** Adds a sub-task to a task that already exists. The parent's estimate becomes the total of its sub-tasks. */
export async function addSubTask(projectId: number, taskId: number, payload: AddSubTaskPayload): Promise<void> {
  await customFetch(`${BASE_URL}/${projectId}/tasks/${taskId}/sub-tasks`, {
    method: 'POST',
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Timeline drag / resize: move an issue's start and due dates (Jira's roadmap bars). */
export function updateTaskDates(taskId: number, dates: { start_date: string; due_date: string }): Promise<unknown> {
  return customFetch<unknown>(`/api/v1/admin/tasks/${taskId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dates),
  });
}
