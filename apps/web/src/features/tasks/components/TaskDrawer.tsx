import React from 'react';
import {
  X,
  Calendar,
  Clock,
  Edit2,
  AlertCircle,
  AlertTriangle,
  GitBranch,
  Lock,
  Check,
  Play,
  Pause,
  Zap,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  Activity,
  Timer,
  FileText,
  Image as ImageIcon,
  Paperclip,
  AtSign,
  Send,
} from 'lucide-react';
import type { TaskDetailDto, TaskStage, TaskPriority } from '../types';
import { Avatar } from '@/shared/ui/Avatar';
import { IssueTypeIcon } from './IssueTypeIcon';
import { IssueTypePicker } from './IssueTypePicker';
import { EpicPicker } from './EpicPicker';
import { ComponentPicker } from '@/features/projects/components/ComponentPicker';
import { BlockedBadge } from './BlockedBadge';
import { StoryPointsField } from './StoryPointsField';
import { canEditStoryPointsRole } from '../utils/story-points';
import { TaskHistoryTimeline } from './TaskHistoryTimeline';
import { TaskLinksSection } from './TaskLinksSection';
import { IssueAttachmentsSection } from './IssueAttachmentsSection';
import { TaskWatchersPopover } from './TaskWatchersPopover';
import { formatBlockerWarning } from '../utils/task-links';
import {
  fetchTaskWorkLogs,
  updateTaskEstimates,
  type TaskWorkLogEntry,
  type WorkLogCategory,
} from '../api/task-work-logs.api';
import { useTimeTrackingSettings } from '../api/time-tracking-settings.api';
import { TimeTrackingBar } from './TimeTrackingBar';
import { LogWorkModal } from './LogWorkModal';
import { rollupEstimates, splitByCategory, useIncludeSubTasks } from '../utils/time-tracking-rollup';
import { canEditTaskEstimatesUi } from './time-tracking-bar.utils';
import { useAuth } from '@/features/auth/context/AuthContext';

export interface TaskDrawerProps {
  task: TaskDetailDto | null;
  isOpen: boolean;
  isAdmin: boolean;
  /** Approve / send back Submitted tasks: the Admin, or the Project Manager for Project Tasks. Defaults to isAdmin. */
  canApprove?: boolean;
  embedded?: boolean;
  onClose: () => void;
  onEdit?: (task: TaskDetailDto) => void;
  onMoveStage?: (taskId: number, targetStage: TaskStage, note?: string) => void;
  onTrackWorkSession?: (taskId: number, action: 'start' | 'pause' | 'finish', note?: string) => void | Promise<void>;
  onAddSubTask?: (taskId: number) => void;
  onSendMessage?: (taskId: number, message: string) => void | Promise<void>;
  onUpdated?: () => void;
}

const STAGE_LABELS: Record<TaskStage | 'in_qa', { label: string; badge: string }> = {
  in_qa: { label: 'In QA', badge: 'bg-teal-50 text-teal-700 border-teal-200' },
  assigned: { label: 'Assigned', badge: 'bg-slate-100 text-slate-700 border-slate-200' },
  in_progress: { label: 'In Progress', badge: 'bg-blue-100 text-blue-700 border-blue-200' },
  hold: { label: 'Hold', badge: 'bg-amber-100 text-amber-800 border-amber-200' },
  requested: { label: 'Submitted', badge: 'bg-purple-100 text-purple-700 border-purple-200' },
  completed: { label: 'Approved', badge: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
};

const PRIORITY_DOTS: Record<TaskPriority, string> = {
  low: 'text-slate-400',
  medium: 'text-amber-500',
  high: 'text-orange-500',
  critical: 'text-rose-600',
};

function computeSeconds(
  actualMinutes: number = 0,
  isRunning: boolean = false,
  timerStartedAt?: string | Date | null,
  currentNow: number = Date.now(),
  _workLogs?: any[],
): number {
  let sec = (actualMinutes || 0) * 60;
  if (isRunning && timerStartedAt) {
    const start = new Date(timerStartedAt).getTime();
    if (!isNaN(start) && currentNow > start) {
      sec += Math.floor((currentNow - start) / 1000);
    }
  }
  return Math.max(0, sec);
}

function formatHMS(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${h}h ${m}m ${s}s`;
}

function formatDateDisplay(d: string | Date | null | undefined): string {
  if (!d) return 'None';
  try {
    const dateObj = typeof d === 'string' ? new Date(d) : d;
    if (isNaN(dateObj.getTime())) return String(d);
    return dateObj.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return String(d);
  }
}

function formatDateTimeDisplay(d: string | Date | null | undefined): string {
  if (!d) return 'None';
  try {
    const dateObj = typeof d === 'string' ? new Date(d) : d;
    if (isNaN(dateObj.getTime())) return String(d);
    return dateObj.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(d);
  }
}

export const TaskDrawer: React.FC<TaskDrawerProps> = ({
  task,
  isOpen,
  isAdmin,
  canApprove: canApproveProp,
  embedded = false,
  onClose,
  onEdit,
  onMoveStage,
  onTrackWorkSession,
  onAddSubTask,
  onSendMessage,
  onUpdated,
}) => {
  const canApprove = canApproveProp ?? isAdmin;
  const { user } = useAuth();
  const { config: ttConfig } = useTimeTrackingSettings();
  const [nowMs, setNowMs] = React.useState<number>(Date.now());
  const [includeSubTasks, setIncludeSubTasks] = useIncludeSubTasks();
  const [expandedLogs, setExpandedLogs] = React.useState<boolean>(false);
  const [expandedSubTaskLogs, setExpandedSubTaskLogs] = React.useState<Record<number, boolean>>({});
  const [submittingAction, setSubmittingAction] = React.useState<string | null>(null);
  const [commentText, setCommentText] = React.useState<string>('');
  const [workLogEntries, setWorkLogEntries] = React.useState<TaskWorkLogEntry[]>([]);
  const [logWorkOpen, setLogWorkOpen] = React.useState(false);
  const [defaultLogCategory, setDefaultLogCategory] = React.useState<WorkLogCategory>('development');
  const [estimateOverride, setEstimateOverride] = React.useState<{
    taskId: number;
    allocated_minutes?: number | null;
    remaining_estimate_minutes?: number | null;
    qa_estimate_minutes?: number | null;
  } | null>(null);

  React.useEffect(() => {
    if (!isOpen || !task?.task_id) {
      setWorkLogEntries([]);
      return;
    }
    let cancelled = false;
    fetchTaskWorkLogs(task.task_id, true)
      .then((res) => {
        if (cancelled) return;
        setWorkLogEntries(res.items ?? []);
        if (res.default_category) setDefaultLogCategory(res.default_category);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, task?.task_id, task?.actual_minutes, task?.is_timer_running]);

  const subTasks = task?.sub_tasks || [];
  // If task has sub-tasks, check if the current user is assigned to one of them
  const mySubTask =
    (task?.has_sub_tasks || subTasks.length > 0)
      ? subTasks.find((st) => st.assignees.some((a) => a.employee_id === user?.emp_id))
      : null;

  const isTaskAssignee =
    task?.assignees?.some((a) => a.employee_id === user?.emp_id) ||
    task?.lead_employee_id === user?.emp_id;

  // The active task whose session this user is performing:
  // - If the task has sub-tasks and the user is assigned to one: mySubTask
  // - If the task has NO sub-tasks and user is assigned to task: task itself
  // - Otherwise (supervisor or non-assignee view): null
  const activeTask =
    mySubTask || (!task?.has_sub_tasks && subTasks.length === 0 && isTaskAssignee ? task : null);

  // Live ticking timer every 1000ms if active task or any subtask has is_timer_running === true
  React.useEffect(() => {
    const hasRunning =
      activeTask?.is_timer_running ||
      task?.is_timer_running ||
      subTasks.some((st) => st.is_timer_running);

    if (!hasRunning) return;

    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => clearInterval(interval);
  }, [activeTask?.is_timer_running, task?.is_timer_running, subTasks]);

  if (!isOpen || !task) return null;

  const stage = (task.stage as TaskStage) || 'assigned';
  const stageConfig = STAGE_LABELS[stage] || STAGE_LABELS.assigned;
  const isOverdue =
    stage !== 'completed' &&
    Boolean(task.due_date && new Date(task.due_date).getTime() < new Date().setHours(0, 0, 0, 0));

  // Time calculations for TIME PRECISION ENGINE
  // 1. Total Allocated: task.allocated_minutes or sum of subtasks' allocated_minutes
  const totalAllocatedMinutes =
    task.allocated_minutes ||
    (subTasks.length > 0 ? subTasks.reduce((sum, st) => sum + (st.allocated_minutes || 0), 0) : 0);

  const mySubTaskAllocatedStr =
    mySubTask && mySubTask.allocated_minutes
      ? `${(mySubTask.allocated_minutes / 60).toFixed(1)} hrs`
      : null;

  // 2. Total working time of task + sub-tasks (combinedTotalSec) - strictly 1x real-time speed.
  //    Jira's "Include sub-tasks" switch off: only the parent's own time and estimate.
  const ownOnly = Boolean(task.has_sub_tasks || subTasks.length > 0) && !includeSubTasks;
  let combinedTotalSec = 0;
  if (subTasks.length > 0) {
    const baseLoggedSec =
      workLogEntries.length > 0
        ? workLogEntries
            .filter((w) => !ownOnly || w.task_id === task.task_id)
            .reduce((sum, w) => sum + w.duration_minutes * 60, 0)
        : ((ownOnly ? task.own_actual_minutes : task.actual_minutes) || 0) * 60;

    const runningSts = ownOnly ? [] : subTasks.filter((st) => st.is_timer_running && st.timer_started_at);
    let liveElapsed = runningSts.reduce((sum, st) => {
      const start = new Date(st.timer_started_at!).getTime();
      return !isNaN(start) && nowMs > start ? sum + Math.floor((nowMs - start) / 1000) : sum;
    }, 0);
    if (
      task.is_timer_running &&
      task.timer_started_at &&
      (Boolean((task as { timer_started_by?: number | null }).timer_started_by) || runningSts.length === 0)
    ) {
      const pStart = new Date(task.timer_started_at).getTime();
      if (!isNaN(pStart) && nowMs > pStart) liveElapsed += Math.floor((nowMs - pStart) / 1000);
    }
    combinedTotalSec = baseLoggedSec + liveElapsed;
  } else {
    combinedTotalSec = computeSeconds(
      task.actual_minutes,
      task.is_timer_running,
      task.timer_started_at,
      nowMs,
    );
  }

  // 3. User's sub-task working time (if assigned)
  const mySubTaskSec = mySubTask
    ? computeSeconds(
        mySubTask.actual_minutes,
        mySubTask.is_timer_running,
        mySubTask.timer_started_at,
        nowMs,
      )
    : null;

  // 4. Any timer active indicator
  const isAnyTimerRunning =
    Boolean(task.is_timer_running) ||
    subTasks.some((st) => st.is_timer_running);

  // 5. Projected efficiency based on total working time of all sub-tasks
  let efficiencyPct = 0;
  if (totalAllocatedMinutes > 0 && combinedTotalSec > 0) {
    efficiencyPct = Math.round(((totalAllocatedMinutes * 60) / combinedTotalSec) * 100);
  } else if (totalAllocatedMinutes > 0 && combinedTotalSec === 0) {
    efficiencyPct = 100;
  }

  let allSubTasksFinished = subTasks.length > 0;
  let latestFinishDate: Date | null = null;

  if (subTasks.length > 0) {
    for (const st of subTasks) {
      if (st.stage !== 'completed') {
        allSubTasksFinished = false;
      }
      if (st.completed_at) {
        const cDate = new Date(st.completed_at);
        if (!latestFinishDate || cDate > latestFinishDate) {
          latestFinishDate = cDate;
        }
      }
    }
  }

  // Unified work logs collected from main task + subtasks
  interface UnifiedLog {
    log_id: string;
    task_code: string;
    task_title: string;
    employee_name: string;
    action: string;
    timestamp: string;
    duration_seconds?: number | null;
    note?: string | null;
  }

  const allLogs: UnifiedLog[] = workLogEntries
    .map((w) => ({
      log_id: String(w.work_log_id),
      task_code: w.task_code ?? task.task_code,
      task_title: w.task_title ?? task.title,
      employee_name: w.employee_name,
      action: w.source === 'timer' ? 'timer' : w.source === 'manual' ? 'manual' : 'legacy',
      timestamp: w.started_at,
      duration_seconds: w.duration_minutes * 60,
      note: w.description,
    }))
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const handleAction = async (taskId: number, action: 'start' | 'pause' | 'finish', note?: string) => {
    if (!onTrackWorkSession) return;
    try {
      setSubmittingAction(`${taskId}_${action}`);
      await onTrackWorkSession(taskId, action, note);
    } finally {
      setSubmittingAction(null);
    }
  };

  const toggleSubTaskLogs = (subTaskId: number) => {
    setExpandedSubTaskLogs((prev) => ({
      ...prev,
      [subTaskId]: !prev[subTaskId],
    }));
  };

  const drawerInner = (
    <div
      className={`flex flex-col bg-white ${
        embedded
          ? 'w-full rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden'
          : 'w-screen max-w-xl shadow-2xl border-l border-slate-200 h-full'
      }`}
    >
      {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70">
            <div className="flex items-center gap-2.5">
              <IssueTypeIcon
                code={task.issue_type_code}
                label={task.issue_type_label}
                parentTaskId={task.parent_task_id}
              />
              <span className="font-mono font-bold text-sm text-slate-800 tracking-tight">
                {task.task_code}
              </span>
              <span className="text-slate-300 font-light">/</span>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                TASK DETAILS
              </span>
              <BlockedBadge
                isBlocked={(task as { is_blocked?: boolean }).is_blocked}
                blockedByCodes={(task as { blocked_by_codes?: string[] }).blocked_by_codes}
                compact={false}
              />
              {isOverdue && (
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  OVERDUE
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <TaskWatchersPopover taskId={task.task_id} />
              {isAdmin && task.stage !== 'completed' && onEdit && (
                <button
                  type="button"
                  onClick={() => onEdit(task)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 transition-colors cursor-pointer"
                  title="Edit Task"
                >
                  <Edit2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Body Content */}
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
            {/* Task Title */}
            <div>
              <h2 className="text-xl font-bold text-slate-900 leading-snug tracking-tight">
                {task.title}
              </h2>
            </div>

            {/* 3 Status Cards Row: STATUS | PRIORITY | TEAM & LEAD */}
            <div className="grid grid-cols-3 gap-2.5">
              {/* STATUS CARD */}
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-2.5 flex flex-col justify-between">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  STATUS
                </span>
                <div className="mt-1 flex items-center gap-1">
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded-md border ${stageConfig.badge}`}
                  >
                    {stage === 'completed' && <Lock className="inline w-3 h-3 mr-1" />}
                    {stageConfig.label}
                  </span>
                </div>
              </div>

              {/* PRIORITY CARD */}
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-2.5 flex flex-col justify-between">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  PRIORITY
                </span>
                <div className="mt-1 flex items-center gap-1.5">
                  <span
                    className={`text-base font-black leading-none ${
                      PRIORITY_DOTS[task.priority as TaskPriority] || 'text-slate-400'
                    }`}
                  >
                    ●
                  </span>
                  <span className="text-xs font-semibold text-slate-800 capitalize">
                    {task.priority}
                  </span>
                </div>
              </div>

              {/* TEAM & LEAD CARD */}
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-2.5 flex flex-col justify-between">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  TEAM & LEAD
                </span>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  {task.lead_employee_name ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                      <span className="text-amber-500 text-xs">★</span>
                      {task.lead_employee_name} (Lead)
                    </span>
                  ) : task.assignees[0] ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded truncate">
                      {task.assignees[0].name}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400 italic">Unassigned</span>
                  )}
                </div>
              </div>
            </div>

            {/* Issue Type & Story Points */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  ISSUE TYPE
                </span>
                <IssueTypePicker
                  taskId={task.task_id}
                  parentTaskId={task.parent_task_id}
                  issueTypeId={task.issue_type_id}
                  issueTypeCode={task.issue_type_code}
                  issueTypeLabel={task.issue_type_label}
                  canEdit={canEditStoryPointsRole({
                    isAdmin,
                    isProjectManager:
                      Boolean(canApprove) ||
                      (task as { project_manager_id?: number | null }).project_manager_id === user?.emp_id,
                    currentEmpId: user?.emp_id,
                    assigneeIds: task.assignees?.map((a) => a.employee_id),
                    leadEmployeeId: task.lead_employee_id,
                    qaAssigneeId: (task as { qa_assignee_id?: number | null }).qa_assignee_id,
                    stage,
                  })}
                  disabled={stage === 'completed'}
                />
              </div>
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  STORY POINT ESTIMATE
                </span>
                <StoryPointsField
                  taskId={task.task_id}
                  value={(task as TaskDetailDto & { story_points?: number | null }).story_points}
                  canEdit={canEditStoryPointsRole({
                    isAdmin,
                    isProjectManager:
                      Boolean(canApprove) ||
                      (task as { project_manager_id?: number | null }).project_manager_id === user?.emp_id,
                    currentEmpId: user?.emp_id,
                    assigneeIds: task.assignees?.map((a) => a.employee_id),
                    leadEmployeeId: task.lead_employee_id,
                    qaAssigneeId: (task as { qa_assignee_id?: number | null }).qa_assignee_id,
                    stage,
                  })}
                />
              </div>
            </div>

            {task.project_id != null && (
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  EPIC
                </span>
                <EpicPicker
                  taskId={task.task_id}
                  projectId={task.project_id}
                  parentTaskId={task.parent_task_id}
                  epicId={task.epic_id}
                  epicKey={task.epic_key}
                  epicName={task.epic_name}
                  epicColor={task.epic_color}
                  canEdit={canEditStoryPointsRole({
                    isAdmin,
                    isProjectManager:
                      Boolean(canApprove) ||
                      (task as { project_manager_id?: number | null }).project_manager_id === user?.emp_id,
                    currentEmpId: user?.emp_id,
                    assigneeIds: task.assignees?.map((a) => a.employee_id),
                    leadEmployeeId: task.lead_employee_id,
                    qaAssigneeId: (task as { qa_assignee_id?: number | null }).qa_assignee_id,
                    stage,
                  })}
                  disabled={stage === 'completed'}
                />
              </div>
            )}

            {task.project_id != null && (
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0">
                  COMPONENTS
                </span>
                <div className="min-w-0 flex-1 max-w-[260px]">
                  <ComponentPicker
                    taskId={task.task_id}
                    projectId={task.project_id}
                    projectManagerId={(task as { project_manager_id?: number | null }).project_manager_id}
                    selectedItems={(task as { components?: Array<{ component_id: number; name: string }> }).components ?? []}
                    disabled={
                      stage === 'completed' ||
                      !canEditStoryPointsRole({
                        isAdmin,
                        isProjectManager:
                          Boolean(canApprove) ||
                          (task as { project_manager_id?: number | null }).project_manager_id === user?.emp_id,
                        currentEmpId: user?.emp_id,
                        assigneeIds: task.assignees?.map((a) => a.employee_id),
                        leadEmployeeId: task.lead_employee_id,
                        qaAssigneeId: (task as { qa_assignee_id?: number | null }).qa_assignee_id,
                        stage,
                      })
                    }
                  />
                </div>
              </div>
            )}

            {/* TIME PRECISION ENGINE CARD */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 tracking-wider uppercase">
                  <Zap className="w-4 h-4 text-emerald-600 fill-emerald-500/20" />
                  TIME PRECISION ENGINE
                  {subTasks.length > 0 && (
                    <span className="ml-1 text-[10px] font-semibold text-emerald-800 bg-emerald-100/80 px-1.5 py-0.5 rounded border border-emerald-200">
                      All Sub-tasks Combined
                    </span>
                  )}
                </div>
                {isAnyTimerRunning && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full animate-pulse border border-emerald-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                    LIVE TICKING
                  </span>
                )}
              </div>

              {/* Jira Time Tracking Bar & Estimates */}
              <TimeTrackingBar
                loggedMinutes={Math.floor(combinedTotalSec / 60)}
                originalMinutes={
                  estimateOverride?.taskId === task.task_id && estimateOverride.allocated_minutes !== undefined
                    ? estimateOverride.allocated_minutes
                    : rollupEstimates(task, subTasks, !ownOnly).originalMinutes
                }
                remainingEstimateMinutes={
                  estimateOverride?.taskId === task.task_id &&
                  estimateOverride.remaining_estimate_minutes !== undefined
                    ? estimateOverride.remaining_estimate_minutes
                    : rollupEstimates(task, subTasks, !ownOnly).remainingMinutes
                }
                qaEstimateMinutes={
                  estimateOverride?.taskId === task.task_id && estimateOverride.qa_estimate_minutes !== undefined
                    ? estimateOverride.qa_estimate_minutes
                    : task.qa_estimate_minutes ?? null
                }
                categories={
                  workLogEntries.length > 0
                    ? splitByCategory(workLogEntries, ownOnly ? task.task_id : undefined)
                    : {
                        development_minutes: (ownOnly ? task.own_category_totals : task.category_totals)?.development_minutes ?? 0,
                        qa_minutes: (ownOnly ? task.own_category_totals : task.category_totals)?.qa_minutes ?? 0,
                        bug_fix_minutes: (ownOnly ? task.own_category_totals : task.category_totals)?.bug_fix_minutes ?? 0,
                      }
                }
                hasSubTasks={Boolean(task.has_sub_tasks || subTasks.length > 0)}
                subTasksIncluded={!ownOnly}
                {...canEditTaskEstimatesUi({
                  currentEmpId: user?.emp_id,
                  isAdmin,
                  isProjectManager:
                    Boolean(canApprove) ||
                    (task as { project_manager_id?: number | null }).project_manager_id === user?.emp_id,
                  leadEmployeeId: task.lead_employee_id,
                  assigneeIds: task.assignees?.map((a) => a.employee_id),
                  qaAssigneeId: (task as { qa_assignee_id?: number | null }).qa_assignee_id,
                  isCompleted: stage === 'completed',
                })}
                isCompleted={stage === 'completed'}
                hoursPerDay={ttConfig.working_hours_per_day}
                daysPerWeek={ttConfig.working_days_per_week}
                onSaveEstimate={async (patch) => {
                  const updated = await updateTaskEstimates<TaskDetailDto>(task.task_id, patch);
                  setEstimateOverride({
                    taskId: task.task_id,
                    allocated_minutes: updated?.allocated_minutes ?? patch.allocated_minutes,
                    remaining_estimate_minutes:
                      updated?.remaining_estimate_minutes ?? patch.remaining_estimate_minutes,
                    qa_estimate_minutes: updated?.qa_estimate_minutes ?? patch.qa_estimate_minutes,
                  });
                  onUpdated?.();
                }}
                onBarClick={stage !== 'completed' || isAdmin || canApprove ? () => setLogWorkOpen(true) : undefined}
              />
              {(task.has_sub_tasks || subTasks.length > 0) && (
                <label className="flex w-fit cursor-pointer items-center gap-2 text-[13px] text-[#42526E]">
                  <input
                    type="checkbox"
                    checked={includeSubTasks}
                    onChange={(e) => setIncludeSubTasks(e.target.checked)}
                    className="h-3.5 w-3.5 cursor-pointer accent-[#0052CC]"
                  />
                  Include sub-tasks
                </label>
              )}
              {(stage !== 'completed' || isAdmin || canApprove) && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setLogWorkOpen(true)}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[3px] bg-[rgba(9,30,66,0.04)] px-3 text-[14px] font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]"
                  >
                    <Clock className="h-4 w-4" /> Log work
                  </button>
                </div>
              )}
              {logWorkOpen && (
                <LogWorkModal
                  taskId={task.task_id}
                  taskCode={task.task_code}
                  defaultCategory={defaultLogCategory}
                  remainingMinutes={task.remaining_estimate_minutes ?? null}
                  isCompleted={stage === 'completed'}
                  onClose={() => setLogWorkOpen(false)}
                  onSaved={() => {
                    fetchTaskWorkLogs(task.task_id, true).then((res) => setWorkLogEntries(res.items ?? [])).catch(() => {});
                    onUpdated?.();
                  }}
                />
              )}

              {mySubTask && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
                  <span>
                    Your sub-task: <strong className="text-slate-700">{mySubTask.task_code}</strong>
                  </span>
                  <span className="font-mono font-semibold text-emerald-700">
                    {mySubTaskAllocatedStr ? `${mySubTaskAllocatedStr} · ` : ''}
                    {mySubTaskSec !== null ? formatHMS(mySubTaskSec) : '00:00:00'}
                  </span>
                </div>
              )}

              {/* Row 2: Start Date & Due Date */}
              <div className="grid grid-cols-2 gap-4 pt-2.5 border-t border-slate-100">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider block">
                    START DATE
                  </span>
                  <div className="text-xs font-semibold text-slate-700 mt-1 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {task.started_at || task.created_at ? formatDateDisplay(task.started_at || task.created_at) : '---'}
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider block">
                    DUE DATE
                  </span>
                  <div className="text-xs font-semibold text-slate-700 mt-1 flex items-center gap-1.5">
                    <Calendar className={`w-3.5 h-3.5 ${isOverdue ? 'text-rose-500' : 'text-slate-400'}`} />
                    <span className={isOverdue ? 'text-rose-600 font-bold' : ''}>
                      {task.due_date ? formatDateDisplay(task.due_date) : '---'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Projected Efficiency */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">
                  PROJECTED EFFICIENCY
                </span>
                <span
                  className={`text-xs font-bold ${
                    efficiencyPct >= 100
                      ? 'text-emerald-600'
                      : efficiencyPct >= 70
                      ? 'text-blue-600'
                      : 'text-amber-600'
                  }`}
                >
                  {efficiencyPct}%
                </span>
              </div>
            </div>

            {/* EXECUTION TIMELINE CARD (Image 2) */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-3 shadow-2xs">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 tracking-wider uppercase pb-2 border-b border-slate-100">
                <History className="w-4 h-4 text-slate-500" />
                EXECUTION TIMELINE
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-50/70 p-3 rounded-xl border border-slate-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    FIRST STARTED
                  </span>
                  <span className="text-xs font-semibold text-slate-800 block mt-1">
                    {task.started_at ? formatDateTimeDisplay(task.started_at) : '---'}
                  </span>
                </div>
                <div className="bg-slate-50/70 p-3 rounded-xl border border-slate-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    TOTAL LOGGED TIME
                  </span>
                  <span className="text-xs font-semibold text-blue-700 font-mono block mt-1">
                    {formatHMS(combinedTotalSec)}
                  </span>
                </div>
              </div>
              <div className="bg-slate-50/70 p-3 rounded-xl border border-slate-100">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  END TIME / COMPLETED AT
                </span>
                <span className="text-xs font-semibold text-slate-800 block mt-1">
                  {task.completed_at ? formatDateTimeDisplay(task.completed_at) : '---'}
                </span>
              </div>
            </div>

            {/* DESCRIPTION */}
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1.5 shadow-2xs">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                <FileText className="w-3.5 h-3.5 text-slate-400" />
                DESCRIPTION
              </div>
              {task.description ? (
                <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">
                  {task.description}
                </p>
              ) : (
                <p className="text-xs italic text-slate-400">No description provided</p>
              )}
            </div>

            {/* Attachments: directly below Description, as in Jira */}
            <IssueAttachmentsSection
              entityType="task"
              taskId={task.task_id}
              projectId={task.project_id}
              currentEmpId={user?.emp_id}
              canModerate={Boolean(
                isAdmin ||
                  canApprove ||
                  (task as { project_manager_id?: number | null }).project_manager_id === user?.emp_id,
              )}
            />

            {/* Hold Reason Alert if present */}
            {task.hold_reason && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block">Hold Reason:</span>
                  <p className="mt-0.5">{task.hold_reason}</p>
                </div>
              </div>
            )}

            {/* Review feedback if present */}
            {task.review_note && task.stage === 'in_progress' && (
              <div className="rounded-xl border border-rose-300 bg-rose-50/80 p-3.5 text-xs text-rose-900 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block">Review Feedback / Changes Needed:</span>
                  <p className="mt-0.5">{task.review_note}</p>
                </div>
              </div>
            )}

            {/* TOTAL TIME SPENT CARD */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 flex items-center justify-between shadow-2xs">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600 shrink-0">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                    TOTAL TIME SPENT
                  </span>
                  <div className="text-base font-bold text-slate-900 font-mono tracking-tight">
                    {formatHMS(combinedTotalSec)}
                  </div>
                </div>
              </div>
              {subTasks.length > 0 && (
                <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded-md">
                  Combined Task + Subtasks
                </span>
              )}
            </div>

            {/* QA TESTING: the tester tracks testing time on the task itself while it is In QA */}
            {(task.stage as string) === 'in_qa' &&
              onTrackWorkSession &&
              (task as { qa_assignee_id?: number | null }).qa_assignee_id === user?.emp_id && (
                <div
                  className="rounded-2xl border border-violet-200 bg-violet-50/60 p-4 space-y-3 shadow-2xs"
                  data-testid="qa-testing-actions"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-violet-900 uppercase tracking-wider flex items-center gap-1.5">
                      <Activity className="w-4 h-4 text-violet-600" />
                      QA testing
                    </span>
                    <span className="text-[11px] font-medium text-violet-700">
                      {task.is_timer_running ? 'Testing in progress' : 'Testing paused'}
                    </span>
                  </div>
                  {task.is_timer_running ? (
                    <button
                      type="button"
                      disabled={submittingAction !== null}
                      onClick={() => handleAction(task.task_id, 'pause')}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-bold rounded-xl text-sm shadow-sm transition-all cursor-pointer"
                    >
                      <Pause className="w-4 h-4 fill-white" />
                      Pause testing
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={submittingAction !== null}
                      onClick={() => handleAction(task.task_id, 'start')}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-bold rounded-xl text-sm shadow-sm transition-all cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-white" />
                      Start testing
                    </button>
                  )}
                  <p className="text-[11px] text-violet-800/80 leading-relaxed">
                    Testing time is logged as QA work. Starting this pauses any other timer you have running.
                  </p>
                </div>
              )}

            {/* WORKFLOW ACTIONS SECTION */}
            {activeTask ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Activity className="w-4 h-4 text-emerald-600" />
                    WORKFLOW ACTIONS
                  </span>
                  <div className="flex items-center gap-1.5">
                    {mySubTask && (
                      <span className="text-[10px] font-bold text-sky-800 bg-sky-100/80 px-2 py-0.5 rounded-md border border-sky-200">
                        Your Sub-task: {mySubTask.task_code}
                      </span>
                    )}
                    {((activeTask.stage as TaskStage) || 'assigned') === 'in_progress' && (
                      <span className="text-[11px] font-medium text-slate-500">
                        {activeTask.is_timer_running ? 'Session Active' : 'Session Paused'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Action Buttons based on stage & timer */}
                {((activeTask.stage as TaskStage) || 'assigned') === 'assigned' && (
                  <button
                    type="button"
                    disabled={submittingAction !== null}
                    onClick={() => handleAction(activeTask.task_id, 'start')}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded-xl text-sm shadow-sm transition-all cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-white" />
                    Start Work
                  </button>
                )}

                {((activeTask.stage as TaskStage) || 'assigned') === 'in_progress' && (
                  <div className="flex items-center gap-2.5">
                    {activeTask.is_timer_running ? (
                      <button
                        type="button"
                        disabled={submittingAction !== null}
                        onClick={() => handleAction(activeTask.task_id, 'pause')}
                        className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-bold rounded-xl text-xs sm:text-sm shadow-sm transition-all cursor-pointer"
                        title="Pause session (stays In Progress)"
                      >
                        <Pause className="w-4 h-4 fill-white" />
                        Pause Work
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={submittingAction !== null}
                        onClick={() => handleAction(activeTask.task_id, 'start')}
                        className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs sm:text-sm shadow-sm transition-all cursor-pointer"
                      >
                        <Play className="w-4 h-4 fill-white" />
                        Resume Work
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={submittingAction !== null}
                      onClick={() => handleAction(activeTask.task_id, 'finish')}
                      className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs sm:text-sm shadow-sm transition-all cursor-pointer"
                      title="Finish work and submit for approval"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Finish Work
                    </button>
                  </div>
                )}

                {activeTask.stage === 'hold' && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <span className="font-bold block">Task is on Hold</span>
                    <p className="mt-0.5 text-amber-800">
                      Drag card to In Progress on board or resume to continue tracking.
                    </p>
                  </div>
                )}

                {activeTask.stage === 'requested' && (
                  <div className="rounded-xl border border-purple-200 bg-purple-50 p-3 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-bold text-purple-900 block">
                        Submitted for Approval
                      </span>
                      <span className="text-[11px] text-purple-700">
                        Work has been submitted and awaits review.
                      </span>
                    </div>
                    {canApprove && onMoveStage && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onMoveStage(activeTask.task_id, 'completed');
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold cursor-pointer shadow-xs transition-colors"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onMoveStage(activeTask.task_id, 'in_progress', 'Needs revisions');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-rose-100 hover:bg-rose-200 text-rose-700 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {activeTask.stage === 'completed' && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div>
                      <span className="font-bold">
                        {mySubTask ? 'Sub-task Approved & Completed' : 'Task Approved & Completed'}
                      </span>
                      {activeTask.completed_at && (
                        <span className="block text-[11px] text-emerald-700 mt-0.5">
                          Finished on {formatDateTimeDisplay(activeTask.completed_at)}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Activity className="w-4 h-4 text-emerald-600" />
                    WORKFLOW ACTIONS
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                    Supervisor View
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {subTasks.length > 0
                    ? `This task is delegated into ${subTasks.length} sub-tasks. Work sessions and timers are tracked by assigned team members on each individual sub-task below.`
                    : 'You are viewing this task in supervisor mode. Work sessions and timers are tracked by assigned employees.'}
                </p>
                {stage === 'requested' && canApprove && onMoveStage && (
                  <div className="pt-2 flex items-center gap-2 border-t border-slate-200/80">
                    <button
                      type="button"
                      onClick={() => {
                        onMoveStage(task.task_id, 'completed');
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold cursor-pointer shadow-xs transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve Full Task
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onMoveStage(task.task_id, 'in_progress', 'Needs revisions');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-rose-100 hover:bg-rose-200 text-rose-700 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* SUB-TASK DELEGATION SECTION (Image 2) */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-800">
                  <GitBranch className="w-4 h-4 text-sky-600" />
                  SUB-TASK DELEGATION {subTasks.length > 0 ? `(${subTasks.length})` : ''}
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => onAddSubTask?.(task.task_id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer"
                  >
                    + Add Member Sub-task
                  </button>
                )}
              </div>

                {subTasks.length > 0 ? (
                  <div className="space-y-3">
                    {subTasks.map((st) => {
                      const stStage = STAGE_LABELS[st.stage as TaskStage] || STAGE_LABELS.assigned;
                      const assignee = st.assignees[0];
                      const isStAssignee = st.assignees?.some((a) => a.employee_id === user?.emp_id);
                      const stSec = computeSeconds(
                        st.actual_minutes,
                        st.is_timer_running,
                        st.timer_started_at,
                        nowMs,
                        st.work_logs,
                      );
                      const isStLogsOpen = expandedSubTaskLogs[st.task_id] ?? false;

                      return (
                        <div
                          key={st.task_id}
                          className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5 shadow-2xs hover:border-slate-300 transition-colors"
                        >
                          {/* Subtask Header & Stage */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 mb-1">
                                <span className="font-mono font-bold text-[11px] text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                                  {st.task_code}
                                </span>
                                <span
                                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${stStage.badge}`}
                                >
                                  {st.stage === 'completed' && (
                                    <Lock className="inline w-2.5 h-2.5 mr-0.5" />
                                  )}
                                  {stStage.label}
                                </span>
                                {st.is_timer_running && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full border border-emerald-200 animate-pulse">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                                    Active
                                  </span>
                                )}
                              </div>
                              <h4 className="text-xs font-bold text-slate-900">{st.title}</h4>
                            </div>

                            {/* Duration & Spent */}
                            <div className="text-right shrink-0">
                              <div className="text-xs font-mono font-bold text-emerald-600">
                                {formatHMS(stSec)}
                              </div>
                              {st.allocated_minutes && (
                                <div className="text-[10px] text-slate-400 mt-0.5">
                                  Alloc: {(st.allocated_minutes / 60).toFixed(1)}h
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Assignee & Control Row */}
                          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {assignee ? (
                                <>
                                  <Avatar
                                    name={assignee.name}
                                    src={assignee.avatar_url}
                                    size={20}
                                  />
                                  <span className="text-xs font-medium text-slate-700 truncate">
                                    {assignee.name}
                                  </span>
                                </>
                              ) : (
                                <span className="text-xs text-slate-400 italic">Unassigned</span>
                              )}
                            </div>

                            {/* Subtask Action Buttons */}
                            <div className="flex items-center gap-1.5">
                              {isStAssignee && (
                                <>
                                  {st.stage === 'assigned' && onTrackWorkSession && (
                                    <button
                                      type="button"
                                      disabled={submittingAction !== null}
                                      onClick={() => handleAction(st.task_id, 'start')}
                                      className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                                    >
                                      <Play className="w-2.5 h-2.5 fill-emerald-700" /> Start
                                    </button>
                                  )}

                                  {st.stage === 'in_progress' && onTrackWorkSession && (
                                    <>
                                      {st.is_timer_running ? (
                                        <button
                                          type="button"
                                          disabled={submittingAction !== null}
                                          onClick={() => handleAction(st.task_id, 'pause')}
                                          className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                                        >
                                          <Pause className="w-2.5 h-2.5 fill-amber-700" /> Pause
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          disabled={submittingAction !== null}
                                          onClick={() => handleAction(st.task_id, 'start')}
                                          className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                                        >
                                          <Play className="w-2.5 h-2.5 fill-emerald-700" /> Resume
                                        </button>
                                      )}

                                      <button
                                        type="button"
                                        disabled={submittingAction !== null}
                                        onClick={() => handleAction(st.task_id, 'finish')}
                                        className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                                      >
                                        <CheckCircle2 className="w-2.5 h-2.5" /> Finish
                                      </button>
                                    </>
                                  )}
                                </>
                              )}

                              {canApprove && st.stage === 'requested' && onMoveStage && (
                                <button
                                  type="button"
                                  onClick={() => onMoveStage(st.task_id, 'completed')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-[11px] font-semibold cursor-pointer shadow-xs transition-colors"
                                >
                                  <Check className="w-3 h-3" /> Approve
                                </button>
                              )}

                              {st.stage === 'completed' && (
                                <span className="text-[11px] font-semibold text-emerald-600 flex items-center gap-0.5">
                                  <Check className="w-3.5 h-3.5" /> Approved
                                </span>
                              )}

                              {/* Toggle logs */}
                              {workLogEntries.some((w) => w.task_id === st.task_id) && (
                                <button
                                  type="button"
                                  onClick={() => toggleSubTaskLogs(st.task_id)}
                                  className="p-1 text-slate-400 hover:text-slate-600 rounded transition-colors"
                                  title="View subtask logs"
                                >
                                  {isStLogsOpen ? (
                                    <ChevronUp className="w-3.5 h-3.5" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Subtask Work Logs dropdown */}
                          {isStLogsOpen && (
                            <div className="pt-2 border-t border-slate-100 space-y-1.5 text-[11px]">
                              <span className="font-bold text-slate-500 uppercase tracking-wider block text-[10px]">
                                Sub-task Work Logs
                              </span>
                              {workLogEntries
                                .filter((w) => w.task_id === st.task_id)
                                .map((log) => (
                                  <div
                                    key={log.work_log_id}
                                    className="flex items-center justify-between p-1.5 rounded bg-slate-50 border border-slate-100 text-slate-700"
                                  >
                                    <div className="flex items-center gap-1.5">
                                      <span className="capitalize font-bold text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">
                                        {log.category === 'bug_fix' ? 'Rework / bug-fix' : log.category.toUpperCase()}
                                      </span>
                                      <span className="font-medium text-slate-800">
                                        {log.employee_name}
                                      </span>
                                    </div>
                                    <div className="text-right text-[10px] text-slate-400">
                                      {`${log.duration_minutes}m • `}
                                      {formatDateTimeDisplay(log.started_at)}
                                    </div>
                                  </div>
                                ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">
                    No sub-tasks attached to this task
                  </div>
                )}
              </div>

            {/* COMBINED SUB-TASK SUMMARY & COMBINED FINISH TIME */}
            {subTasks.length > 0 && (
              <div className="rounded-2xl border border-sky-200 bg-sky-50/50 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-sky-950 uppercase tracking-wider flex items-center gap-1.5">
                    <Timer className="w-4 h-4 text-sky-600" />
                    COMBINED PERFORMANCE SUMMARY
                  </span>
                  <span className="text-xs font-mono font-bold text-sky-700">
                    Total: {formatHMS(combinedTotalSec)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                  <div>
                    <span className="text-slate-400 font-medium block">Finish Status</span>
                    <span className="font-semibold text-slate-800">
                      {allSubTasksFinished
                        ? 'All sub-tasks finished'
                        : `${subTasks.filter((s) => s.stage === 'completed' || s.stage === 'requested').length} of ${subTasks.length} finished`}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-medium block">Combined Finish Time</span>
                    <span className="font-semibold text-slate-800">
                      {latestFinishDate
                        ? formatDateTimeDisplay(latestFinishDate)
                        : allSubTasksFinished
                        ? 'Finished'
                        : 'In Progress'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* UNIFIED WORK SESSION LOGS */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setExpandedLogs((prev) => !prev)}
                  className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-800 hover:text-emerald-700 transition-colors cursor-pointer"
                >
                  <History className="w-4 h-4 text-emerald-600" />
                  WORK SESSION LOGS ({allLogs.length})
                  {expandedLogs ? (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>
                <span className="text-[11px] text-slate-400">
                  {allLogs.length} logged sessions
                </span>
              </div>

              {expandedLogs && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  {allLogs.length > 0 ? (
                    allLogs.map((log) => (
                      <div
                        key={log.log_id}
                        className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                log.action === 'finish'
                                  ? 'bg-purple-100 text-purple-700 border border-purple-200'
                                  : log.action === 'pause'
                                  ? 'bg-amber-100 text-amber-700 border border-amber-200'
                                  : 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {log.action}
                            </span>
                            <span className="font-semibold text-slate-800">{log.employee_name}</span>
                            <span className="font-mono text-[10px] text-slate-400 bg-slate-200/60 px-1 rounded">
                              {log.task_code}
                            </span>
                          </div>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {formatDateTimeDisplay(log.timestamp)}
                          </span>
                        </div>
                        {Boolean(log.duration_seconds && log.duration_seconds > 0) && (
                          <div className="text-[11px] text-slate-600 flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-400" />
                            Session duration:{' '}
                            <span className="font-bold font-mono">
                              {formatHMS(log.duration_seconds!)}
                            </span>
                          </div>
                        )}
                        {log.note && (
                          <p className="text-[11px] text-slate-500 italic mt-0.5">"{log.note}"</p>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="text-center py-3 text-xs text-slate-400 italic">
                      No work sessions logged yet. Click Start Work to begin tracking.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Assignees */}
            <div>
              <span className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2.5">
                Assignees ({task.assignees.length})
              </span>
              <div className="space-y-2">
                {task.assignees.map((a) => (
                  <div
                    key={a.employee_id}
                    className="flex items-center gap-2.5 rounded-lg border border-slate-100 p-2"
                  >
                    <Avatar name={a.name} src={a.avatar_url} size={30} />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-slate-800 truncate">{a.name}</div>
                      <div className="text-[11px] text-slate-400 truncate">{a.email}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {formatBlockerWarning((task as { blocked_by_codes?: string[] }).blocked_by_codes) && (
              <div
                role="status"
                className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900"
              >
                {formatBlockerWarning((task as { blocked_by_codes?: string[] }).blocked_by_codes)}
              </div>
            )}

            {/* Linked issues */}
            <div className="pt-2 border-t border-slate-100">
              <TaskLinksSection taskId={task.task_id} />
            </div>

            {/* Timeline */}
            <div className="pt-2 border-t border-slate-100">
              <TaskHistoryTimeline history={task.history} />
            </div>
          </div>

          {/* Discussion Message Bar (Image 2) */}
          <div className="p-3 bg-white border-t border-slate-200 shrink-0">
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-2xl px-3 py-2 focus-within:border-blue-400 focus-within:bg-white transition">
              <input
                type="text"
                placeholder="Type your message..."
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (commentText.trim() && onSendMessage) {
                      onSendMessage(task.task_id, commentText.trim());
                      setCommentText('');
                    }
                  }
                }}
                className="flex-1 bg-transparent text-xs text-slate-800 placeholder-slate-400 focus:outline-none"
              />
              <button type="button" className="text-slate-400 hover:text-slate-600 p-1" title="Attach image">
                <ImageIcon className="w-4 h-4" />
              </button>
              <button type="button" className="text-slate-400 hover:text-slate-600 p-1" title="Attach file">
                <Paperclip className="w-4 h-4" />
              </button>
              <button type="button" className="text-slate-400 hover:text-slate-600 p-1" title="Mention team member">
                <AtSign className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (commentText.trim() && onSendMessage) {
                    onSendMessage(task.task_id, commentText.trim());
                    setCommentText('');
                  }
                }}
                disabled={!commentText.trim()}
                className="p-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-xl transition cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
  );

  if (embedded) {
    return drawerInner;
  }

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      <div
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />
      <div className="fixed inset-y-0 right-0 max-w-full flex pl-6 sm:pl-10">
        {drawerInner}
      </div>
    </div>
  );
};
