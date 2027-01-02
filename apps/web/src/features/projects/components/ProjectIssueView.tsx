import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { parseApiError } from '@/shared/utils/api-error';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ChevronsUp,
  Clock,
  Equal,
  FolderKanban,
  History,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import { HoldReasonModal } from '@/features/tasks/components/HoldReasonModal';
import { StageDecisionDialog } from '@/features/tasks/components/StageDecisionDialog';
import { ReopenTaskModal } from '@/features/tasks/components/ReopenTaskModal';
import { ConvertQuickTaskModal } from '@/features/tasks/components/ConvertQuickTaskModal';
import { reopenTaskApi } from '@/features/tasks/api/task-reopen-quick.api';
import {
  canConvertQuickTask,
  canReopenTask,
  canReporterApprove,
} from '@/features/tasks/utils/task-quick-reopen';
import { IssueTypeIcon } from '@/features/tasks/components/IssueTypeIcon';
import { IssueTypePicker } from '@/features/tasks/components/IssueTypePicker';
import { EpicPicker } from '@/features/tasks/components/EpicPicker';
import { FixVersionPicker } from './FixVersionPicker';
import { ComponentPicker } from './ComponentPicker';
import type { TaskDetailDto, TaskStage } from '@/features/tasks/types';
import { JiraAvatar, JiraPerson } from '@/shared/ui/JiraAvatar';
import { useContainerWidth } from '@/shared/ui/useContainerWidth';
import { DUE_TONE_CLASS, dueLabel, dueStatus, isPastDate } from '@/shared/utils/schedule.utils';
import { useSocket } from '@/shared/socket/SocketContext';
import {
  createTaskComment,
  deleteTaskComment,
  fetchTaskComments,
  fetchTaskMentionable,
  toggleTaskCommentReaction,
  updateTaskComment,
  uploadTaskCommentFile,
  type TaskComment,
  type TaskMentionableEmployee,
} from '@/features/tasks/api/task-comments.api';
import {
  SingleCommentItem,
  TaskComments,
} from '@/features/tasks/components/TaskComments';
import {
  attachTaskLabel,
  createProjectLabel,
  detachTaskLabel,
  fetchProjectLabels,
  type TaskLabel,
} from '@/features/tasks/api/task-labels.api';
import { TaskLabelPicker } from '@/features/tasks/components/TaskLabels';
import {
  canEditTaskLabelsRole,
  canManageProjectLabelsRole,
  canShowTaskLabels,
} from '@/features/tasks/utils/task-labels';
import {
  fetchTaskWorkLogs,
  updateTaskEstimates,
  type TaskWorkLogEntry,
  type WorkLogCategory,
} from '@/features/tasks/api/task-work-logs.api';
import { DeleteWorkLogModal, LogWorkModal, WORK_LOG_CATEGORY_META } from '@/features/tasks/components/LogWorkModal';
import { rollupEstimates, splitByCategory, useIncludeSubTasks } from '@/features/tasks/utils/time-tracking-rollup';
import { RowActionsMenu } from '@/shared/ui/RowActionsMenu';
import { useTimeTrackingSettings } from '@/features/tasks/api/time-tracking-settings.api';
import { TimeTrackingBar } from '@/features/tasks/components/TimeTrackingBar';
import { canEditTaskEstimatesUi } from '@/features/tasks/components/time-tracking-bar.utils';
import { mergeTaskActivity, type ActivityWorkLogEntry } from '@/features/tasks/utils/task-activity';
import { formatBlockerWarning } from '@/features/tasks/utils/task-links';
import { BlockedBadge } from '@/features/tasks/components/BlockedBadge';
import { StoryPointsField } from '@/features/tasks/components/StoryPointsField';
import { canEditStoryPointsRole } from '@/features/tasks/utils/story-points';
import { TaskLinksSection, type LinkedBug } from '@/features/tasks/components/TaskLinksSection';
import { IssueAttachmentsSection } from '@/features/tasks/components/IssueAttachmentsSection';
import { customFetch } from '@vernoxy-pulse/api-client';
import { TaskWatchersPopover } from '@/features/tasks/components/TaskWatchersPopover';
import {
  CloneIssueModal,
  ConvertIssueTypeModal,
  MoveIssueModal,
} from '@/features/tasks/components/CloneMoveConvertModals';
import {
  fetchTaskCustomFields,
  setTaskCustomFields,
} from '../api/custom-fields.api';
import {
  deleteTaskRecurrence,
  fetchTaskRecurrence,
  updateTaskRecurrenceStatus,
} from '../api/task-recurrence.api';
import { IssueCustomFieldRow } from './CustomFieldInputs';
import { RepeatTaskModal } from './RepeatTaskModal';
import {
  listManualAutomationsForTask,
  runManualAutomationOnTask,
  type AutomationRuleItem,
} from '../api/automation.api';
import type { DiscussionAttachment, ProjectDiscussionItem, ProjectMember } from '../types';
import { LoadingText, Spinner } from '@/shared/ui/Loader';

/* ───────────────────────────── Jira vocabulary ───────────────────────────── */

const STAGES: Record<string, { label: string; cls: string }> = {
  assigned: { label: 'To Do', cls: 'bg-[#DFE1E6] text-[#42526E]' },
  in_progress: { label: 'In Progress', cls: 'bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-dark,#0747A6)]' },
  in_qa: { label: 'In QA', cls: 'bg-[#FFE2BD] text-[#974F0C]' },
  hold: { label: 'On Hold', cls: 'bg-[#FFF0B3] text-[#172B4D]' },
  requested: { label: 'In Review', cls: 'bg-[#EAE6FF] text-[#403294]' },
  completed: { label: 'Done', cls: 'bg-[#E3FCEF] text-[#006644]' },
};

const PRIORITY: Record<string, { label: string; icon: React.ElementType; color: string }> = {
  critical: { label: 'Highest', icon: ChevronsUp, color: 'text-[#CD1317]' },
  high: { label: 'High', icon: ChevronUp, color: 'text-[#E9494A]' },
  medium: { label: 'Medium', icon: Equal, color: 'text-[#E97F33]' },
  low: { label: 'Low', icon: ChevronDown, color: 'text-[#2D8738]' },
};

const BTN = 'inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[3px] px-3 text-[14px] font-medium transition disabled:cursor-not-allowed disabled:opacity-50';
const BTN_SUCCESS = `${BTN} bg-[#00875A] text-white hover:bg-[#006644]`;
const BTN_SUBTLE = `${BTN} bg-[rgba(9,30,66,0.04)] text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]`;

const Lozenge: React.FC<{ stage?: string }> = ({ stage }) => {
  const s = STAGES[stage ?? 'assigned'] ?? STAGES.assigned;
  return <span className={`inline-block rounded-[3px] px-1.5 py-px text-[11px] font-bold uppercase tracking-[0.01em] ${s.cls}`}>{s.label}</span>;
};

const PriorityBadge: React.FC<{ priority?: string }> = ({ priority }) => {
  const p = PRIORITY[priority ?? 'medium'] ?? PRIORITY.medium;
  const Icon = p.icon;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon className={`h-4 w-4 ${p.color}`} strokeWidth={3} />
      {p.label}
    </span>
  );
};

/* ─────────────────────────────── Time helpers ─────────────────────────────── */

function secondsFor(
  t: Pick<TaskDetailDto, 'actual_minutes' | 'is_timer_running' | 'timer_started_at'> & { own_actual_minutes?: number },
  now: number,
  useOwnOnly = false,
): number {
  const baseMinutes = useOwnOnly ? (t.own_actual_minutes ?? 0) : (t.actual_minutes || 0);
  let sec = baseMinutes * 60;
  if (t.is_timer_running && t.timer_started_at) {
    const start = new Date(t.timer_started_at).getTime();
    if (!Number.isNaN(start) && now > start) sec += Math.floor((now - start) / 1000);
  }
  return Math.max(0, sec);
}

/** Jira's duration style: 1d 2h 30m is not used here; hours and minutes are clearer for a work log. */
const dur = (sec: number, withSeconds = false) => {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const parts = [h ? `${h}h` : '', m ? `${m}m` : '', withSeconds || (!h && !m) ? `${s}s` : ''].filter(Boolean);
  return parts.join(' ');
};
const durMin = (min: number) => dur(min * 60);

const fmtDateTime = (d?: string | null) =>
  d ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

const WORK_ACTION: Record<string, string> = {
  start: 'started work',
  resume: 'resumed work',
  pause: 'paused work',
  finish: 'finished work',
  timer: 'logged work (timer)',
  manual: 'logged work',
  legacy: 'logged work',
};
const QA_ACTION: Record<string, string> = {
  start: 'started testing',
  resume: 'resumed testing',
  pause: 'paused testing',
  finish: 'finished testing',
  timer: 'logged QA testing (timer)',
  manual: 'logged QA testing',
  legacy: 'logged QA testing',
};

/* ───────────────────────────────── View ───────────────────────────────── */

export interface ProjectIssueViewProps {
  task: TaskDetailDto;
  projectName: string;
  /** The sprint's name, null for the backlog; leave it out for a task that has no sprints. */
  sprintName?: string | null;
  isAdmin: boolean;
  /** Approve or send back work that is In Review: the admin, or the project manager. */
  canApprove: boolean;
  currentEmpId?: number;
  /** Admin or project manager: may add child issues. */
  canManage?: boolean;
  members?: ProjectMember[];
  /** Legacy prop kept optional for backwards compatibility. */
  comments?: ProjectDiscussionItem[];
  currentUserName?: string;
  currentUserAvatar?: string | null;
  onClose: () => void;
  onEdit?: (task: TaskDetailDto) => void;
  onMoveStage: (taskId: number, stage: TaskStage, note?: string, holdReason?: string) => void | Promise<void>;
  onTrackWorkSession: (taskId: number, action: 'start' | 'pause' | 'finish', note?: string) => Promise<void>;
  /** Without it the issue has no comments (a task that is not part of a project has no discussion). */
  onComment?: (message: string, taggedEmployeeIds: number[], attachments: DiscussionAttachment[]) => Promise<void>;
  /** Uploads a file for a comment; leave out to hide the attach button. */
  onUploadFile?: (file: File) => Promise<DiscussionAttachment>;
  onAddChild?: (task: TaskDetailDto) => void;
  /** Open another issue of the project: a child from the list, or the parent from the breadcrumb. */
  onOpenIssue?: (taskId: number) => void;
  /** Deadline of the project, shown beside every due date. */
  projectDeadline?: string | null;
  /** Who may change a due date in place (the admin). */
  canEditDates?: boolean;
  onChangeDate?: (taskId: number, field: 'start_date' | 'due_date', date: string | null) => Promise<void>;
  onLabelsUpdated?: () => void;
  onStoryPointsUpdated?: () => void;
  /** Bugs reported against this task. */
  linkedBugs?: LinkedBug[];
  onOpenBug?: (bugId: number) => void;
}

export const ProjectIssueView: React.FC<ProjectIssueViewProps> = ({
  task,
  projectName,
  sprintName,
  isAdmin,
  canApprove,
  currentEmpId,
  canManage = false,
  members = [],
  currentUserName,
  currentUserAvatar,
  onClose,
  onEdit,
  onMoveStage,
  onTrackWorkSession,
  onAddChild,
  onOpenIssue,
  projectDeadline,
  canEditDates = false,
  onChangeDate,
  onLabelsUpdated,
  onStoryPointsUpdated,
  linkedBugs,
  onOpenBug,
}) => {
  const { socket } = useSocket();
  const { config: ttConfig } = useTimeTrackingSettings();
  const [box, boxWidth] = useContainerWidth<HTMLDivElement>();
  const twoColumns = boxWidth >= 760;
  const [tab, setTab] = useState<'all' | 'comments' | 'history' | 'worklog'>('comments');
  const [taskComments, setTaskComments] = useState<TaskComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(true);
  const [workLogEntries, setWorkLogEntries] = useState<TaskWorkLogEntry[]>([]);
  const [workLogsLoaded, setWorkLogsLoaded] = useState(false);
  const [defaultLogCategory, setDefaultLogCategory] = useState<WorkLogCategory>('development');
  /** Log work dialog: `true` = new log, an entry = edit that log. */
  const [logWork, setLogWork] = useState<TaskWorkLogEntry | true | null>(null);
  const [deletingLog, setDeletingLog] = useState<TaskWorkLogEntry | null>(null);
  const [taskLabels, setTaskLabels] = useState<TaskLabel[]>(() => ((task as TaskDetailDto & { labels?: TaskLabel[] }).labels ?? []));
  const [projectLabels, setProjectLabels] = useState<TaskLabel[]>([]);
  const [mentionablePeople, setMentionablePeople] = useState<TaskMentionableEmployee[]>(() =>
    members.map((m) => ({
      emp_id: m.employee_id,
      name: m.name,
      role_name:
        (m as { role_name?: string | null; role?: string | null }).role_name ??
        (m as { role?: string | null }).role ??
        null,
      profile_picture: m.profile_picture ?? null,
    })),
  );
  const [tick, setNow] = useState(Date.now());
  /* If this computer's clock runs behind the server's, a timer that "started in the future" would show no
     movement. Remember how far behind we are and add it, so the counter always moves from the moment it started. */
  const skewRef = useRef(0);
  [task, ...(task.sub_tasks ?? [])].forEach((t) => {
    if (t.is_timer_running && t.timer_started_at) {
      const start = new Date(t.timer_started_at).getTime();
      if (!Number.isNaN(start) && start > Date.now() + skewRef.current) skewRef.current = start - Date.now();
    }
  });
  const now = tick + skewRef.current;
  const [busy, setBusy] = useState<string | null>(null);
  const [holdOpen, setHoldOpen] = useState(false);
  const [sendBackFor, setSendBackFor] = useState<number | null>(null);
  const [qaFailFor, setQaFailFor] = useState<number | null>(null);
  /** QA Pass was pressed on an issue nobody logged testing time on. */
  const [qaPassNudge, setQaPassNudge] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [cloneModalOpen, setCloneModalOpen] = useState(false);
  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [convertTypeModalOpen, setConvertTypeModalOpen] = useState(false);
  const [repeatModalOpen, setRepeatModalOpen] = useState(false);
  const [manualAutoOpen, setManualAutoOpen] = useState(false);
  const [manualRules, setManualRules] = useState<AutomationRuleItem[]>([]);
  const [manualLoading, setManualLoading] = useState(false);

  const { data: customFieldValues = [], refetch: refetchCustomFields } = useQuery({
    queryKey: ['task-custom-fields', task.task_id],
    queryFn: () => fetchTaskCustomFields(task.task_id),
    enabled: Boolean(task.project_id),
  });

  const { data: taskRecurrence = null, refetch: refetchRecurrence } = useQuery({
    queryKey: ['task-recurrence', task.task_id],
    queryFn: () => fetchTaskRecurrence(task.task_id),
    enabled: Boolean(task.project_id && task.parent_task_id == null),
  });
  const [error, setError] = useState<string | null>(null);
  const [childFilter, setChildFilter] = useState<'all' | 'todo' | 'doing' | 'review' | 'done'>('all');
  const [childLimit, setChildLimit] = useState(8);

  const subs = task.sub_tasks ?? [];
  const stage = task.stage as string;
  const qa = task as TaskDetailDto & {
    qa_assignee_id?: number | null;
    qa_assignee_name?: string | null;
    review_note?: string | null;
    is_blocked?: boolean;
    blocked_by_codes?: string[];
  };
  const blockerWarning = formatBlockerWarning(qa.blocked_by_codes);
  /** The tester decides a task that is In QA; the admin or project manager may step in. */
  const canDecideQa = stage === 'in_qa' && (qa.qa_assignee_id === currentEmpId || canApprove);
  const isAssignee = task.assignees?.some((a) => a.employee_id === currentEmpId) || task.lead_employee_id === currentEmpId;
  const effectiveCanApprove =
    canApprove ||
    canReporterApprove({
      currentEmpId,
      createdBy: task.created_by,
      projectId: task.project_id,
      source: task.source,
      assigneeIds: task.assignees?.map((a) => a.employee_id),
      leadEmployeeId: task.lead_employee_id,
    });
  const canReopen = canReopenTask({
    stage,
    isAdmin,
    isManagerOrApprover: canApprove || canManage,
    currentEmpId,
    createdBy: task.created_by,
  });
  const canConvert = canConvertQuickTask({
    stage,
    source: task.source,
    projectId: task.project_id,
    isAdmin,
    currentEmpId,
    createdBy: task.created_by,
  });
  const canEditLabels = canEditTaskLabelsRole({
    projectId: task.project_id,
    isAdmin,
    isProjectManager: canApprove || canManage,
    currentEmpId,
    assigneeIds: task.assignees?.map((a) => a.employee_id),
    leadEmployeeId: task.lead_employee_id,
    qaAssigneeId: qa.qa_assignee_id,
  });
  const canManageProjectLabels = canManageProjectLabelsRole({
    isAdmin,
    isProjectManager: canApprove || canManage,
  });

  useEffect(() => {
    const onShortcutComment = () => {
      setTab('comments');
      window.setTimeout(() => {
        // The Comments tab has mounted by now: open its editor, then bring it into view
        window.dispatchEvent(new CustomEvent('vernoxy:open-comment-composer'));
      }, 0);
      window.setTimeout(() => {
        const el = document.querySelector<HTMLTextAreaElement>('[data-task-comment-input="true"]');
        if (el) {
          el.scrollIntoView({ block: 'center', behavior: 'smooth' });
          el.focus();
        }
      }, 80);
    };
    const onShortcutAssignMe = async () => {
      const canAssign = isAdmin || canApprove || canManage;
      if (!canAssign) {
        window.dispatchEvent(
          new CustomEvent('vernoxy:toast', {
            detail: { message: 'Only Admin or the project manager can assign this issue.', tone: 'error' },
          }),
        );
        return;
      }
      if (!currentEmpId) return;
      if (stage === 'completed') {
        window.dispatchEvent(
          new CustomEvent('vernoxy:toast', {
            detail: { message: 'Completed issues are locked and cannot be reassigned.', tone: 'error' },
          }),
        );
        return;
      }
      try {
        await customFetch(`/api/v1/admin/tasks/${task.task_id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assignee_ids: [currentEmpId] }),
        });
        window.dispatchEvent(
          new CustomEvent('vernoxy:toast', {
            detail: { message: `Assigned ${task.task_code} to you.`, tone: 'info' },
          }),
        );
        onLabelsUpdated?.();
      } catch {
        window.dispatchEvent(
          new CustomEvent('vernoxy:toast', {
            detail: { message: 'Could not assign this issue to you.', tone: 'error' },
          }),
        );
      }
    };
    window.addEventListener('vernoxy:shortcut-comment', onShortcutComment);
    window.addEventListener('vernoxy:shortcut-assign-me', onShortcutAssignMe);
    return () => {
      window.removeEventListener('vernoxy:shortcut-comment', onShortcutComment);
      window.removeEventListener('vernoxy:shortcut-assign-me', onShortcutAssignMe);
    };
  }, [isAdmin, canApprove, canManage, currentEmpId, stage, task.task_id, task.task_code, onLabelsUpdated]);
  const mySub = task.has_sub_tasks || subs.length ? subs.find((s) => s.assignees.some((a) => a.employee_id === currentEmpId)) : null;
  /** The issue this user does the work on: their own sub-task, or the task itself when it has none. */
  const mine = mySub ?? (!task.has_sub_tasks && subs.length === 0 && isAssignee ? task : null);

  // When a child issue may be added (mirrors the server's rules)
  // With many child issues: filter by status and show them a page at a time
  const childGroup = (st: string) => (st === 'completed' ? 'done' : st === 'requested' || st === 'in_qa' ? 'review' : st === 'in_progress' ? 'doing' : 'todo');
  const childCounts = { all: subs.length, todo: 0, doing: 0, review: 0, done: 0 };
  subs.forEach((x) => { childCounts[childGroup(x.stage as string) as 'todo' | 'doing' | 'review' | 'done'] += 1; });
  const filteredSubs = childFilter === 'all' ? subs : subs.filter((x) => childGroup(x.stage as string) === childFilter);
  const visibleSubs = filteredSubs.slice(0, childLimit);

  const hasKids = task.has_sub_tasks || subs.length > 0;
  const isChild = Boolean(task.parent_task_id);
  const canSplit = !isChild && stage !== 'completed' && (hasKids || (stage === 'assigned' && !(task.actual_minutes > 0) && !task.is_timer_running));
  const splitHint = stage === 'completed' ? 'Approved tasks are locked' : 'Work has already started on this task, so it cannot be split into sub-tasks';
  const showAddChild = Boolean(onAddChild && canManage && !isChild);

  const anyRunning = Boolean(task.is_timer_running) || subs.some((s) => s.is_timer_running);
  useEffect(() => {
    if (!anyRunning) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [anyRunning]);

  const loadWorkLogs = React.useCallback(async () => {
    try {
      const data = await fetchTaskWorkLogs(task.task_id, true);
      setWorkLogEntries(data.items ?? []);
      setWorkLogsLoaded(true);
      if (data.default_category) setDefaultLogCategory(data.default_category);
    } catch {
      // keep existing state on transient error
    }
  }, [task.task_id]);

  /* Log work (Jira): anyone who sees the issue logs their own time; a Done issue only the PM / Admin.
     Edit / delete: the author, the PM or an Admin. The API enforces the same rules. */
  const pmOrAdmin = isAdmin || canManage;
  const canLogWork = currentEmpId != null && (task.stage !== 'completed' || pmOrAdmin);
  const canModifyLog = (w: TaskWorkLogEntry) =>
    (task.stage !== 'completed' && w.employee_id === currentEmpId) || pmOrAdmin;
  const afterWorkLogChange = () => {
    loadWorkLogs();
    onStoryPointsUpdated?.();
  };

  /* Time tracking: the estimate, and the time worked from task_work_logs + running timers. */
  const estimateMin = task.allocated_minutes || subs.reduce((n, s) => n + (s.allocated_minutes || 0), 0);
  /* Jira's "Include sub-tasks": off shows only the parent's own time and estimate */
  const [includeSubTasks, setIncludeSubTasks] = useIncludeSubTasks();
  const ownOnly = hasKids && !includeSubTasks;
  const barEstimates = rollupEstimates(task, subs, !ownOnly);
  const runningElapsedFor = (t: Pick<TaskDetailDto, 'is_timer_running' | 'timer_started_at'>) => {
    if (!t.is_timer_running || !t.timer_started_at) return 0;
    const start = new Date(t.timer_started_at).getTime();
    return !Number.isNaN(start) && now > start ? Math.floor((now - start) / 1000) : 0;
  };
  const spentSec = useMemo(() => {
    const entries = ownOnly ? workLogEntries.filter((w) => w.task_id === task.task_id) : workLogEntries;
    const loggedSec =
      workLogEntries.length > 0
        ? entries.reduce((n, w) => n + w.duration_minutes * 60, 0)
        : ((ownOnly ? task.own_actual_minutes : task.actual_minutes) || 0) * 60;
    const parentOwnRunning =
      subs.length === 0 ||
      Boolean((task as { timer_started_by?: number | null }).timer_started_by) ||
      (task.is_timer_running && subs.every((s) => !s.is_timer_running));
    const liveTaskSec = parentOwnRunning ? runningElapsedFor(task) : 0;
    const liveSubSec = ownOnly ? 0 : subs.reduce((n, s) => n + runningElapsedFor(s), 0);
    return loggedSec + liveTaskSec + liveSubSec;
  }, [workLogEntries, task, subs, now, ownOnly]);

  /* Time per person: finished sessions from task_work_logs, plus any running timer */
  const byPerson = useMemo(() => {
    const map = new Map<number, { id: number; name: string; seconds: number; running: boolean }>();
    const credit = (id: number, name: string, sec: number, running = false) => {
      const row = map.get(id) ?? { id, name, seconds: 0, running: false };
      row.seconds += sec;
      row.running = row.running || running;
      map.set(id, row);
    };
    for (const w of workLogEntries) {
      if (w.duration_minutes > 0) credit(w.employee_id, w.employee_name, w.duration_minutes * 60);
    }
    const resolveRunner = (t: any): { id: number; name: string } | null => {
      const runnerId: number | null = t.timer_started_by ?? null;
      if (!runnerId) return null;
      const fromAssignee = (t.assignees ?? []).find((a: any) => a.employee_id === runnerId);
      if (fromAssignee) return { id: runnerId, name: fromAssignee.name };
      if (t.qa_assignee_id === runnerId && t.qa_assignee_name) return { id: runnerId, name: t.qa_assignee_name };
      const fromMember = members.find((m) => m.employee_id === runnerId);
      if (fromMember) return { id: runnerId, name: fromMember.name };
      const fromLog = workLogEntries.find((w) => w.employee_id === runnerId);
      return { id: runnerId, name: fromLog?.employee_name ?? 'Team Member' };
    };
    const runningTargets =
      subs.length === 0
        ? [task]
        : [
            ...(Boolean((task as { timer_started_by?: number | null }).timer_started_by) ||
            (task.is_timer_running && subs.every((s) => !s.is_timer_running))
              ? [task]
              : []),
            ...subs,
          ];
    runningTargets.forEach((t) => {
      const elapsed = runningElapsedFor(t);
      if (elapsed > 0) {
        const runner = resolveRunner(t);
        if (runner) credit(runner.id, runner.name, elapsed, true);
      }
    });
    return [...map.values()].sort((a, b) => b.seconds - a.seconds);
  }, [workLogEntries, task, subs, members, now]);
  const topPerson = byPerson[0]?.seconds || 0;
  /* Testing time is kept apart from development time, so the board shows how long QA took */
  const qaSec = useMemo(() => {
    const loggedQa = workLogEntries.reduce((n, w) => n + (w.category === 'qa' ? w.duration_minutes * 60 : 0), 0);
    const liveQa = [task, ...subs].reduce(
      (n, t) => n + ((t.stage as string) === 'in_qa' ? runningElapsedFor(t) : 0),
      0,
    );
    return loggedQa + liveQa;
  }, [workLogEntries, task, subs, now]);
  const devSec = Math.max(0, spentSec - qaSec);
  /** A reminder only: testing can be too short to log, so the decision is never blocked. */
  const noQaTime = workLogsLoaded && qaSec === 0;
  const qaRunning = [task, ...subs].some((t) => (t.stage as string) === 'in_qa' && t.is_timer_running);
  /** The tester times their own testing on a task that is In QA. */
  const isTesterOf = (t: { stage?: unknown; qa_assignee_id?: number | null }) => t.stage === 'in_qa' && currentEmpId != null && t.qa_assignee_id === currentEmpId;

  /* Rework: every send-back (QA fail, or the approver returning it) is a "rejected" event in the history. */
  const rework = useMemo(() => {
    const from = new Map<string, number>(); // task code -> when its first rework began
    let sec = 0;
    let rounds = 0;
    let running = false;
    [task, ...subs].forEach((t) => {
      const hist = (t as { history?: Array<{ event_type: string; created_at: string }> }).history ?? [];
      const sent = hist.filter((h) => h.event_type === 'rejected').map((h) => +new Date(h.created_at)).sort((a, b) => a - b);
      if (!sent.length) return;
      rounds += sent.length;
      from.set(t.task_code, sent[0]);
      workLogEntries
        .filter((w) => w.task_id === t.task_id && +new Date(w.started_at) >= sent[0])
        .forEach((w) => {
          sec += w.duration_minutes * 60;
        });
      if (t.is_timer_running && t.timer_started_at) {
        const begin = Math.max(+new Date(t.timer_started_at), sent[0]);
        if (now > begin) sec += Math.floor((now - begin) / 1000);
        running = true;
      }
    });
    return { sec, rounds, running, from };
  }, [workLogEntries, task, subs, now]);
  const overdue = stage !== 'completed' && isPastDate(task.due_date);
  const doneSubs = subs.filter((s) => s.stage === 'completed').length;

  const run = async (key: string, fn: () => void | Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (err) {
      const e = err as { detail?: string; message?: string } | null;
      setError(e?.detail || e?.message || 'That did not work. Please try again.');
    } finally {
      setBusy(null);
    }
  };
  const session = (t: { task_id: number }, action: 'start' | 'pause' | 'finish') => run(`${t.task_id}_${action}`, () => onTrackWorkSession(t.task_id, action));

  /* Work log and history feeds (from task_work_logs table) */
  const worklog = useMemo<Array<ActivityWorkLogEntry & { code: string; title: string }>>(
    () =>
      workLogEntries
        .map((w) => ({
          log_id: String(w.work_log_id),
          employee_id: w.employee_id,
          employee_name: w.employee_name,
          action: w.source,
          timestamp: w.started_at,
          duration_seconds: w.duration_minutes * 60,
          note: w.description,
          phase: w.category === 'qa' ? 'qa' : null,
          code: w.task_code ?? task.task_code,
          title: w.task_title ?? task.title,
        }))
        .sort((a, b) => +new Date(b.timestamp) - +new Date(a.timestamp)),
    [workLogEntries, task.task_code, task.title],
  );
  const history = useMemo(() => [...(task.history ?? [])].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at)), [task.history]);

  const loadComments = React.useCallback(async () => {
    try {
      const data = await fetchTaskComments(task.task_id);
      setTaskComments(data);
    } catch {
      // keep existing state on transient error
    } finally {
      setCommentsLoading(false);
    }
  }, [task.task_id]);

  const loadProjectLabels = React.useCallback(async () => {
    if (task.project_id == null) {
      setProjectLabels([]);
      return;
    }
    try {
      const list = await fetchProjectLabels(task.project_id);
      setProjectLabels(list);
    } catch {
      // keep existing state on transient error
    }
  }, [task.project_id]);

  useEffect(() => {
    setTaskLabels((task as TaskDetailDto & { labels?: TaskLabel[] }).labels ?? []);
  }, [task.task_id, (task as TaskDetailDto & { labels?: TaskLabel[] }).labels]);

  useEffect(() => {
    loadProjectLabels();
  }, [loadProjectLabels]);

  useEffect(() => {
    setCommentsLoading(true);
    loadComments();
    loadWorkLogs();
    fetchTaskMentionable(task.task_id)
      .then((list) => {
        if (list.length > 0) setMentionablePeople(list);
      })
      .catch(() => {});
  }, [task.task_id, task.actual_minutes, task.is_timer_running, loadComments, loadWorkLogs]);

  useEffect(() => {
    if (!socket) return;
    const onCommentSocket = (payload: { task_id?: number; taskId?: number }) => {
      const tid = Number(payload?.task_id ?? payload?.taskId);
      if (tid === task.task_id) {
        loadComments();
      }
    };
    const onTaskLabelsSocket = (payload: { task_id?: number; project_id?: number }) => {
      const tid = Number(payload?.task_id);
      if (tid === task.task_id) {
        onLabelsUpdated?.();
      }
    };
    const onProjectLabelsSocket = (payload: { project_id?: number }) => {
      if (task.project_id != null && Number(payload?.project_id) === task.project_id) {
        loadProjectLabels();
        onLabelsUpdated?.();
      }
    };
    const onTaskLinksSocket = (payload: { task_id?: number; taskId?: number }) => {
      const tid = Number(payload?.task_id ?? payload?.taskId);
      if (tid === task.task_id) {
        onLabelsUpdated?.();
      }
    };
    const onWorkLogSocket = (payload: { task_id?: number; taskId?: number }) => {
      const tid = Number(payload?.task_id ?? payload?.taskId);
      if (tid === task.task_id || subs.some((s) => s.task_id === tid)) {
        loadWorkLogs();
      }
    };
    socket.on('task:comment_added', onCommentSocket);
    socket.on('task:comment_updated', onCommentSocket);
    socket.on('task:comment_deleted', onCommentSocket);
    socket.on('task:labels_updated', onTaskLabelsSocket);
    socket.on('project:labels_updated', onProjectLabelsSocket);
    socket.on('task:links-changed', onTaskLinksSocket);
    socket.on('task:work_log_updated', onWorkLogSocket);
    return () => {
      socket.off('task:comment_added', onCommentSocket);
      socket.off('task:comment_updated', onCommentSocket);
      socket.off('task:comment_deleted', onCommentSocket);
      socket.off('task:labels_updated', onTaskLabelsSocket);
      socket.off('project:labels_updated', onProjectLabelsSocket);
      socket.off('task:links-changed', onTaskLinksSocket);
      socket.off('task:work_log_updated', onWorkLogSocket);
    };
  }, [socket, task.task_id, task.project_id, subs, loadComments, loadWorkLogs, loadProjectLabels, onLabelsUpdated]);

  const handleAttachLabel = async (labelId: number) => {
    const next = await attachTaskLabel(task.task_id, labelId);
    setTaskLabels(next);
    onLabelsUpdated?.();
  };

  const handleDetachLabel = async (labelId: number) => {
    const next = await detachTaskLabel(task.task_id, labelId);
    setTaskLabels(next);
    onLabelsUpdated?.();
  };

  const handleCreateProjectLabel = async (payload: { name: string; color: string }) => {
    if (task.project_id == null) {
      throw new Error('Labels are only supported on project tasks');
    }
    const created = await createProjectLabel(task.project_id, payload);
    setProjectLabels((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
    onLabelsUpdated?.();
    return created;
  };

  const totalCommentCount = useMemo(
    () =>
      taskComments.reduce(
        (sum, c) => sum + (c.is_deleted ? 0 : 1) + (c.replies?.length ?? 0),
        0,
      ),
    [taskComments],
  );

  const allActivity = useMemo(
    () => mergeTaskActivity({ comments: taskComments, worklog, history }),
    [taskComments, worklog, history],
  );

  const handleCreateComment = async (payload: {
    body: string;
    parent_comment_id?: number | null;
    mentioned_emp_ids: number[];
    attachment_ids: number[];
  }) => {
    await createTaskComment(task.task_id, payload);
    await loadComments();
  };

  const handleUpdateComment = async (
    commentId: number,
    payload: { body: string; mentioned_emp_ids: number[]; attachment_ids?: number[] },
  ) => {
    await updateTaskComment(task.task_id, commentId, payload);
    await loadComments();
  };

  const handleDeleteComment = async (commentId: number) => {
    await deleteTaskComment(task.task_id, commentId);
    await loadComments();
  };

  const handleToggleReaction = async (commentId: number, emoji: string) => {
    await toggleTaskCommentReaction(task.task_id, commentId, emoji);
    await loadComments();
  };

  /* A compact set of buttons for one issue (the task, or a sub-task row) */
  const WorkButtons: React.FC<{ t: TaskDetailDto; big?: boolean }> = ({ t, big }) => {
    const st = t.stage as string;
    const b = big ? BTN : `${BTN} !h-7 !px-2 !text-[13px]`;
    const wait = busy !== null;
    return (
      <>
        {st === 'assigned' && (
          <button type="button" disabled={wait} onClick={() => session(t, 'start')} className={`${b} ${big ? 'bg-[color:var(--ac-main,#0052CC)] text-white hover:bg-[color:var(--ac-hover,#0065FF)]' : 'bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-dark,#0747A6)] hover:bg-[color:var(--ac-200,#B3D4FF)]'}`}>
            <Play className="h-3.5 w-3.5" /> Start work
          </button>
        )}
        {st === 'in_progress' && (
          <>
            {t.is_timer_running ? (
              <button type="button" disabled={wait} onClick={() => session(t, 'pause')} className={`${b} bg-[#FFF0B3] text-[#172B4D] hover:bg-[#FFE380]`}>
                <Pause className="h-3.5 w-3.5" /> Pause
              </button>
            ) : (
              <button type="button" disabled={wait} onClick={() => session(t, 'start')} className={`${b} bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-dark,#0747A6)] hover:bg-[color:var(--ac-200,#B3D4FF)]`}>
                <Play className="h-3.5 w-3.5" /> Resume
              </button>
            )}
            <button type="button" disabled={wait} onClick={() => session(t, 'finish')} className={`${b} bg-[#EAE6FF] text-[#403294] hover:bg-[color:var(--ac-200,#C0B6F2)]`} title={qa.qa_assignee_id ? `Finish work and send it to QA (${qa.qa_assignee_name ?? 'tester'})` : 'Finish work and send it for review'}>
              <CheckCircle2 className="h-3.5 w-3.5" /> Finish
            </button>
          </>
        )}
        {isTesterOf(t as { stage?: unknown; qa_assignee_id?: number | null }) && (
          t.is_timer_running ? (
            <button type="button" disabled={wait} onClick={() => session(t, 'pause')} className={`${b} bg-[#FFF0B3] text-[#172B4D] hover:bg-[#FFE380]`} title="Pause your testing time">
              <Pause className="h-3.5 w-3.5" /> Pause testing
            </button>
          ) : (
            <button type="button" disabled={wait} onClick={() => session(t, 'start')} className={`${b} bg-[#FFE2BD] text-[#974F0C] hover:bg-[#FFD08A]`} title="Start timing your testing">
              <Play className="h-3.5 w-3.5" /> Start testing
            </button>
          )
        )}
        {st === 'hold' && (
          <button type="button" disabled={wait} onClick={() => run(`${t.task_id}_resume`, () => onMoveStage(t.task_id, 'in_progress'))} className={`${b} bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-dark,#0747A6)] hover:bg-[color:var(--ac-200,#B3D4FF)]`}>
            <Play className="h-3.5 w-3.5" /> Resume
          </button>
        )}
      </>
    );
  };

  const keyPrefix = `${task.task_code}`;

  return (
    <div ref={box} data-issue-view="true" className="mx-auto w-full max-w-[1100px]">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="mb-3 flex flex-wrap items-center gap-1.5 text-[13px] text-[#5E6C84]">
        <button type="button" onClick={onClose} className="cursor-pointer text-[color:var(--ac-main,#0052CC)] hover:underline">{projectName}</button>
        <span aria-hidden>/</span>
        {task.parent_task_code && (
          <>
            {onOpenIssue && task.parent_task_id ? (
              <button type="button" onClick={() => onOpenIssue(task.parent_task_id!)} title={task.parent_task_title ?? undefined} className="inline-flex cursor-pointer items-center gap-1 text-[color:var(--ac-main,#0052CC)] hover:underline"><IssueTypeIcon code="task" />{task.parent_task_code}</button>
            ) : (
              <span className="inline-flex items-center gap-1"><IssueTypeIcon code="task" />{task.parent_task_code}</span>
            )}
            <span aria-hidden>/</span>
          </>
        )}
        <span className="inline-flex items-center gap-1 font-medium text-[#172B4D]"><IssueTypeIcon code={task.issue_type_code} label={task.issue_type_label} parentTaskId={task.parent_task_id} />{keyPrefix}</span>
        <BlockedBadge isBlocked={qa.is_blocked} blockedByCodes={qa.blocked_by_codes} compact={false} />
        <div className="ml-auto flex items-center gap-1">
          <TaskWatchersPopover taskId={task.task_id} onChanged={onLabelsUpdated} />
          <div className="relative">
            <button
              type="button"
              onClick={() => setMoreMenuOpen((v) => !v)}
              aria-label="More actions"
              title="More actions"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[3px] text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {moreMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 z-30 mt-1 w-44 rounded-[3px] border border-[#DFE1E6] bg-white py-1 shadow-lg"
                onMouseLeave={() => setMoreMenuOpen(false)}
              >
                {!isChild && (isAdmin || canApprove || canManage) && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setCloneModalOpen(true);
                    }}
                    className="block w-full cursor-pointer px-3 py-1.5 text-left text-[13px] text-[#172B4D] hover:bg-[#F4F5F7]"
                  >
                    Clone
                  </button>
                )}
                {!isChild && task.project_id != null && stage !== 'completed' && (isAdmin || canApprove || canManage) && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setMoveModalOpen(true);
                    }}
                    className="block w-full cursor-pointer px-3 py-1.5 text-left text-[13px] text-[#172B4D] hover:bg-[#F4F5F7]"
                  >
                    Move
                  </button>
                )}
                {!isChild && task.project_id != null && (isAdmin || canApprove || canManage) && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setRepeatModalOpen(true);
                    }}
                    className="block w-full cursor-pointer px-3 py-1.5 text-left text-[13px] text-[#172B4D] hover:bg-[#F4F5F7]"
                  >
                    Repeat…
                  </button>
                )}
                {task.project_id != null && stage !== 'completed' && (isAdmin || canApprove || canManage || isAssignee || qa.qa_assignee_id === currentEmpId) && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={async () => {
                      setMoreMenuOpen(false);
                      setManualAutoOpen(true);
                      setManualLoading(true);
                      try {
                        const list = await listManualAutomationsForTask(task.task_id);
                        setManualRules(list);
                      } catch {
                        setManualRules([]);
                      } finally {
                        setManualLoading(false);
                      }
                    }}
                    className="block w-full cursor-pointer px-3 py-1.5 text-left text-[13px] text-[#172B4D] hover:bg-[#F4F5F7]"
                  >
                    Run automation
                  </button>
                )}
                {stage !== 'completed' && (isAdmin || canApprove || canManage || isAssignee || qa.qa_assignee_id === currentEmpId) && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setConvertTypeModalOpen(true);
                    }}
                    className="block w-full cursor-pointer px-3 py-1.5 text-left text-[13px] text-[#172B4D] hover:bg-[#F4F5F7]"
                  >
                    Convert to…
                  </button>
                )}
              </div>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Close issue" title="Back to board" className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[3px] text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]">
            <X className="h-4 w-4" />
          </button>
        </div>
      </nav>

      <div className={`grid gap-x-8 gap-y-6 ${twoColumns ? 'grid-cols-[minmax(0,1fr)_320px]' : 'grid-cols-1'}`}>
        {/* ───────── Main column ───────── */}
        <div className="min-w-0 space-y-6">
          <div>
            <h2 className="text-[24px] font-medium leading-8 text-[#172B4D]">{task.title}</h2>

            {/* Action bar */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {mine && <WorkButtons t={mine as TaskDetailDto} big />}
              {!mine && isTesterOf(qa) && <WorkButtons t={task} big />}
              {mine && (mine.stage === 'assigned' || mine.stage === 'in_progress') && (
                <button type="button" onClick={() => setHoldOpen(true)} className={BTN_SUBTLE}>On hold</button>
              )}
              {canDecideQa && (
                <>
                  <button type="button" disabled={busy !== null} onClick={() => (noQaTime ? setQaPassNudge(true) : run('qapass', () => onMoveStage(task.task_id, 'requested')))} className={BTN_SUCCESS}>
                    <Check className="h-4 w-4" /> QA Pass
                  </button>
                  <button type="button" disabled={busy !== null} onClick={() => setQaFailFor(task.task_id)} className={`${BTN} bg-[#FFEBE6] text-[#BF2600] hover:bg-[#FFBDAD]`}>
                    QA Fail
                  </button>
                </>
              )}
              {effectiveCanApprove && stage === 'requested' && (
                <>
                  <button type="button" disabled={busy !== null} onClick={() => run('approve', () => onMoveStage(task.task_id, 'completed'))} className={BTN_SUCCESS}>
                    <Check className="h-4 w-4" /> Approve
                  </button>
                  <button type="button" disabled={busy !== null} onClick={() => setSendBackFor(task.task_id)} className={BTN_SUBTLE}>Send back</button>
                </>
              )}
              {canReopen && (
                <button
                  type="button"
                  id="issue-reopen-btn"
                  disabled={busy !== null}
                  onClick={() => setReopenOpen(true)}
                  className={`${BTN} bg-[#FFF0B3] text-[#172B4D] hover:bg-[#FFE380]`}
                >
                  <RotateCcw className="h-4 w-4" /> Reopen
                </button>
              )}
              {canConvert && (
                <button
                  type="button"
                  id="issue-convert-project-btn"
                  disabled={busy !== null}
                  onClick={() => setConvertOpen(true)}
                  className={BTN_SUBTLE}
                >
                  <FolderKanban className="h-4 w-4" /> Link to project
                </button>
              )}
              {showAddChild && (
                <button type="button" disabled={!canSplit} title={canSplit ? 'Add a child issue' : splitHint} onClick={() => onAddChild!(task)} className={BTN_SUBTLE}>
                  <Plus className="h-4 w-4" /> Child issue
                </button>
              )}
              {isAdmin && stage !== 'completed' && onEdit && (
                <button type="button" onClick={() => onEdit(task)} className={BTN_SUBTLE}>
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
              )}
              {busy && <Spinner className="h-4 w-4 text-[#5E6C84]" />}
            </div>

            {error && <p role="alert" className="mt-3 rounded-[3px] bg-[#FFEBE6] px-3 py-2 text-[13px] text-[#BF2600] shadow-[inset_3px_0_0_#DE350B]">{error}</p>}
            {(stage === 'in_progress' || stage === 'assigned') && qa.review_note && (
              <p role="status" className="mt-3 rounded-[3px] bg-[#FFEBE6] px-3 py-2 text-[13px] text-[#172B4D] shadow-[inset_3px_0_0_#DE350B]">
                <b className="font-semibold text-[#BF2600]">Returned for rework.</b> {qa.review_note}
              </p>
            )}
            {stage === 'in_qa' && (
              <p className="mt-3 rounded-[3px] bg-[#FFFAE6] px-3 py-2 text-[13px] text-[#172B4D] shadow-[inset_3px_0_0_#FF991F]">
                Development is finished. {qa.qa_assignee_name ? <b>{qa.qa_assignee_name}</b> : 'The tester'} is testing this issue. After QA passes it, it goes to the approver.
              </p>
            )}
            {stage === 'completed' && (
              <p className="mt-3 flex items-center gap-2 rounded-[3px] bg-[#E3FCEF] px-3 py-2 text-[13px] text-[#006644] shadow-[inset_3px_0_0_#36B37E]">
                <CheckCircle2 className="h-4 w-4" /> Done{task.completed_by_name ? ` · approved by ${task.completed_by_name}` : ''} on {fmtDateTime(task.completed_at)}
              </p>
            )}
            {stage === 'hold' && task.hold_reason && (
              <p className="mt-3 rounded-[3px] bg-[#FFFAE6] px-3 py-2 text-[13px] text-[#172B4D] shadow-[inset_3px_0_0_#FF991F]"><b>On hold:</b> {task.hold_reason}</p>
            )}
            {stage === 'in_progress' && task.review_note && (
              <p className="mt-3 rounded-[3px] bg-[#FFFAE6] px-3 py-2 text-[13px] text-[#172B4D] shadow-[inset_3px_0_0_#FF991F]"><b>Sent back:</b> {task.review_note}</p>
            )}
          </div>

          {/* Description */}
          <section aria-label="Description">
            <h3 className="mb-2 text-[16px] font-semibold text-[#172B4D]">Description</h3>
            {task.description ? (
              <p className="whitespace-pre-wrap break-words text-[14px] leading-6 text-[#172B4D]">{task.description}</p>
            ) : (
              <p className="text-[14px] text-[#7A869A]">No description yet.</p>
            )}
          </section>

          {/* Attachments: directly below Description, as in Jira */}
          <IssueAttachmentsSection
            entityType="task"
            taskId={task.task_id}
            projectId={task.project_id}
            currentEmpId={currentEmpId}
            canModerate={Boolean(isAdmin || canApprove || canManage)}
            onChanged={onLabelsUpdated}
          />

          {/* Child issues */}
          {(subs.length > 0 || showAddChild) && (
            <section aria-label="Child issues">
              <div className="mb-2 flex items-center justify-between gap-3">
                <h3 className="text-[16px] font-semibold text-[#172B4D]">Child issues {subs.length > 0 && <span className="ml-1 text-[13px] font-normal text-[#5E6C84]">{doneSubs} of {subs.length} done</span>}</h3>
                {showAddChild && (
                  <button
                    type="button"
                    disabled={!canSplit}
                    onClick={() => onAddChild!(task)}
                    aria-label="Add child issue"
                    title={canSplit ? 'Add a child issue' : splitHint}
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[3px] text-[#42526E] hover:bg-[rgba(9,30,66,0.08)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                )}
              </div>
              {subs.length > 0 && (
                <div className="mb-3 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#DFE1E6]">
                    <div className="h-full rounded-full bg-[#36B37E] transition-all" style={{ width: `${Math.round((doneSubs / subs.length) * 100)}%` }} />
                  </div>
                  <span className="w-10 text-right text-[12px] text-[#5E6C84]">{Math.round((doneSubs / subs.length) * 100)}%</span>
                </div>
              )}
              {subs.length === 0 ? (
                <p className="rounded-[3px] bg-[#F4F5F7] px-3 py-5 text-center text-[13px] text-[#5E6C84]">
                  No child issues yet. Split this work into smaller pieces and give each one an owner and an estimate.
                </p>
              ) : (
                <>
                {subs.length > 5 && (
                  <div role="tablist" aria-label="Filter child issues" className="mb-2 flex flex-wrap gap-1.5">
                    {([['all', 'All'], ['todo', 'To Do'], ['doing', 'In Progress'], ['review', 'In Review'], ['done', 'Done']] as const).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={childFilter === id}
                        onClick={() => { setChildFilter(id); setChildLimit(8); }}
                        className={`h-7 cursor-pointer rounded-[3px] px-2.5 text-[13px] font-medium transition ${childFilter === id ? 'bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-main,#0052CC)]' : 'bg-[rgba(9,30,66,0.04)] text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]'}`}
                      >
                        {label} <span className="opacity-70">{childCounts[id]}</span>
                      </button>
                    ))}
                  </div>
                )}
                <ul className="overflow-hidden rounded-[3px] border border-[#DFE1E6]">
                  {visibleSubs.length === 0 && <li className="bg-white px-3 py-4 text-center text-[13px] text-[#5E6C84]">No child issues in this status.</li>}
                  {visibleSubs.map((s) => {
                    const own = s.assignees.some((a) => a.employee_id === currentEmpId);
                    const p = PRIORITY[s.priority as string] ?? PRIORITY.medium;
                    const PIcon = p.icon;
                    return (
                      <li key={s.task_id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[#DFE1E6] bg-white px-3 py-2 last:border-b-0 hover:bg-[#F4F5F7]">
                        <IssueTypeIcon code={s.issue_type_code} label={s.issue_type_label} parentTaskId={s.parent_task_id ?? task.task_id} />
                        <span className={`w-[110px] shrink-0 truncate text-[13px] text-[#5E6C84] ${s.stage === 'completed' ? 'line-through' : ''}`}>{s.task_code}</span>
                        {onOpenIssue ? (
                          <button type="button" onClick={() => onOpenIssue(s.task_id)} className="min-w-0 flex-1 basis-40 cursor-pointer truncate text-left text-[14px] text-[#172B4D] hover:text-[color:var(--ac-main,#0052CC)] hover:underline">{s.title}</button>
                        ) : (
                          <span className="min-w-0 flex-1 basis-40 truncate text-[14px] text-[#172B4D]">{s.title}</span>
                        )}
                        {s.due_date && (
                          <span
                            title="Due date"
                            className={`inline-flex items-center gap-1 rounded-[3px] px-1 py-px text-[12px] font-medium ${(() => { const d = dueStatus(s.due_date, s.stage === 'completed'); return d ? DUE_TONE_CLASS[d.tone] : 'bg-[rgba(9,30,66,0.08)] text-[#42526E]'; })()}`}
                          >
                            <Clock className="h-3 w-3" />
                            {(() => {
                              const f = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
                              const from = (s as { start_date?: string | null }).start_date;
                              return from ? `${f(from)} – ${f(s.due_date!)}` : f(s.due_date!);
                            })()}
                          </span>
                        )}
                        <span className="text-[12px] tabular-nums text-[#5E6C84]" title="Time worked">{dur(secondsFor(s, now))}{s.allocated_minutes ? ` / ${durMin(s.allocated_minutes)}` : ''}</span>
                        <PIcon className={`h-4 w-4 ${p.color}`} strokeWidth={3} aria-label={`${p.label} priority`} />
                        <div className="flex -space-x-1.5">
                          {s.assignees.slice(0, 3).map((a) => <JiraAvatar key={a.employee_id} name={a.name} id={a.employee_id} src={a.avatar_url} size={24} ring />)}
                        </div>
                        <Lozenge stage={s.stage} />
                        <div className="flex items-center gap-1.5">
                          {(own || isTesterOf(s as { stage?: unknown; qa_assignee_id?: number | null })) && <WorkButtons t={s} />}
                          {effectiveCanApprove && s.stage === 'requested' && (
                            <button type="button" disabled={busy !== null} onClick={() => run(`${s.task_id}_ok`, () => onMoveStage(s.task_id, 'completed'))} className={`${BTN} !h-7 !px-2 !text-[13px] bg-[#E3FCEF] text-[#006644] hover:bg-[#ABF5D1]`}>
                              <Check className="h-3.5 w-3.5" /> Approve
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {filteredSubs.length > childLimit && (
                  <button type="button" onClick={() => setChildLimit((n) => n + 8)} className="mt-2 h-8 w-full cursor-pointer rounded-[3px] bg-[rgba(9,30,66,0.04)] text-[13px] font-medium text-[#42526E] transition hover:bg-[rgba(9,30,66,0.08)]">
                    Show {Math.min(8, filteredSubs.length - childLimit)} more ({filteredSubs.length - childLimit} remaining)
                  </button>
                )}
                </>
              )}
            </section>
          )}

          {/* Linked issues */}
          <TaskLinksSection
            taskId={task.task_id}
            onOpenIssue={onOpenIssue}
            onChanged={onLabelsUpdated}
            bugs={linkedBugs}
            onOpenBug={onOpenBug}
          />

          {/* Activity */}
          <section aria-label="Activity">
            <h3 className="mb-3 text-[16px] font-semibold text-[#172B4D]">Activity</h3>
            <div role="tablist" aria-label="Activity" className="mb-4 flex flex-wrap gap-1.5">
              {([
                ['all', 'All', allActivity.length],
                ['comments', 'Comments', totalCommentCount],
                ['history', 'History', history.length],
                ['worklog', 'Work log', worklog.length],
              ] as const).map(([id, label, n]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={`h-7 cursor-pointer rounded-[3px] px-2.5 text-[13px] font-medium transition ${tab === id ? 'bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-main,#0052CC)]' : 'bg-[rgba(9,30,66,0.04)] text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]'}`}
                >
                  {label} <span className="ml-0.5 opacity-70">{n}</span>
                </button>
              ))}
            </div>

            {tab === 'all' && (
              allActivity.length === 0 ? (
                <p className="rounded-[3px] bg-[#F4F5F7] px-3 py-6 text-center text-[13px] text-[#5E6C84]">
                  No activity recorded on this issue yet.
                </p>
              ) : (
                <ul className="space-y-4">
                  {allActivity.map((item) => {
                    if (item.kind === 'comment') {
                      return (
                        <li key={item.id} className="space-y-3">
                          <SingleCommentItem
                            comment={item.comment}
                            mentionable={mentionablePeople}
                            currentEmpId={currentEmpId}
                            isAdmin={isAdmin}
                            onUpdateComment={handleUpdateComment}
                            onDeleteComment={handleDeleteComment}
                            onToggleReaction={handleToggleReaction}
                            onUploadFile={uploadTaskCommentFile}
                          />
                          {item.comment.replies.length > 0 && (
                            <div className="ml-10 space-y-3 border-l-2 border-[#DFE1E6] pl-4">
                              {item.comment.replies.map((reply) => (
                                <SingleCommentItem
                                  key={reply.comment_id}
                                  comment={reply}
                                  isReply
                                  mentionable={mentionablePeople}
                                  currentEmpId={currentEmpId}
                                  isAdmin={isAdmin}
                                  onUpdateComment={handleUpdateComment}
                                  onDeleteComment={handleDeleteComment}
                                  onToggleReaction={handleToggleReaction}
                                  onUploadFile={uploadTaskCommentFile}
                                />
                              ))}
                            </div>
                          )}
                        </li>
                      );
                    }
                    if (item.kind === 'worklog') {
                      const l = item.worklog;
                      return (
                        <li key={item.id} className="flex gap-3">
                          <JiraAvatar name={l.employee_name} id={l.employee_id} size={32} />
                          <div className="min-w-0 flex-1">
                            <p className="text-[14px] leading-5 text-[#172B4D]">
                              <b className="font-semibold">{l.employee_name}</b>{' '}
                              <span className="text-[#42526E]">
                                {(l.phase === 'qa' ? QA_ACTION : WORK_ACTION)[l.action] ?? l.action}
                              </span>
                              {l.phase === 'qa' && (
                                <span className="ml-1.5 rounded-[3px] bg-[#FFE2BD] px-1 py-px text-[11px] font-bold uppercase text-[#974F0C]">
                                  QA
                                </span>
                              )}
                              {l.code && l.code !== task.task_code && (
                                <span className="ml-1.5 rounded-[3px] bg-[#DFE1E6] px-1 py-px text-[11px] font-semibold text-[#42526E]">
                                  {l.code}
                                </span>
                              )}
                              {typeof l.duration_seconds === 'number' && l.duration_seconds > 0 && (
                                <span className="ml-2 inline-flex items-center gap-1 rounded-[3px] bg-[color:var(--ac-50,#DEEBFF)] px-1 py-px text-[12px] font-medium text-[color:var(--ac-dark,#0747A6)]">
                                  <Clock className="h-3 w-3" />
                                  {dur(l.duration_seconds)}
                                </span>
                              )}
                            </p>
                            {l.note && (
                              <p className="mt-1 whitespace-pre-wrap text-[14px] text-[#172B4D]">
                                {l.note}
                              </p>
                            )}
                            <p className="mt-0.5 text-[12px] text-[#5E6C84]">
                              {fmtDateTime(l.timestamp)}
                            </p>
                          </div>
                        </li>
                      );
                    }
                    const h = item.history;
                    return (
                      <li key={item.id} className="flex gap-3">
                        <JiraAvatar name={h.actor_name ?? 'System'} id={h.actor_id ?? 0} size={32} />
                        <div className="min-w-0 flex-1">
                          <p className="text-[14px] leading-5 text-[#172B4D]">
                            <b className="font-semibold">{h.actor_name ?? 'System'}</b>{' '}
                            <span className="text-[#42526E]">
                              {h.event_type.replace(/_/g, ' ')}
                            </span>
                          </p>
                          {h.from_stage && h.to_stage && (
                            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px]">
                              <Lozenge stage={h.from_stage} />{' '}
                              <span className="text-[#5E6C84]">→</span>{' '}
                              <Lozenge stage={h.to_stage} />
                            </p>
                          )}
                          {h.note && (
                            <p className="mt-1 whitespace-pre-wrap text-[14px] text-[#172B4D]">
                              {h.note}
                            </p>
                          )}
                          <p className="mt-0.5 flex items-center gap-1 text-[12px] text-[#5E6C84]">
                            <History className="h-3 w-3" />
                            {fmtDateTime(h.created_at)}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )
            )}

            {tab === 'comments' && (
              <TaskComments
                comments={taskComments}
                mentionable={mentionablePeople}
                currentEmpId={currentEmpId}
                currentUserName={currentUserName}
                currentUserAvatar={currentUserAvatar}
                isAdmin={isAdmin}
                loading={commentsLoading}
                onCreateComment={handleCreateComment}
                onUpdateComment={handleUpdateComment}
                onDeleteComment={handleDeleteComment}
                onToggleReaction={handleToggleReaction}
                onUploadFile={uploadTaskCommentFile}
              />
            )}

            {tab === 'worklog' && (
              <div className="space-y-5">
                {rework.rounds > 0 && (
                  <div className="rounded-[3px] border border-[#DFE1E6]">
                    <h4 className="border-b border-[#DFE1E6] px-4 py-2.5 text-[14px] font-semibold text-[#172B4D]">Original work and rework</h4>
                    <div className="px-4 py-3">
                    <div className="flex h-2 overflow-hidden rounded-full bg-[#DFE1E6]" role="img" aria-label="Original work against rework">
                      <span className="h-full bg-[color:var(--ac-main,#0052CC)]" style={{ width: `${spentSec ? Math.max(0, 100 - Math.round((rework.sec / spentSec) * 100)) : 0}%` }} />
                      <span className="h-full bg-[#DE350B]" style={{ width: `${spentSec ? Math.min(100, Math.round((rework.sec / spentSec) * 100)) : 0}%` }} />
                    </div>
                    <dl className="mt-2.5 grid grid-cols-3 gap-2 text-[13px]">
                      <div><dt className="flex items-center gap-1.5 text-[#5E6C84]"><span className="h-2 w-2 rounded-full bg-[color:var(--ac-main,#0052CC)]" />Original</dt><dd className="font-semibold tabular-nums text-[#172B4D]">{dur(Math.max(0, spentSec - rework.sec), anyRunning) || '0m'}</dd></div>
                      <div><dt className="flex items-center gap-1.5 text-[#5E6C84]"><span className="h-2 w-2 rounded-full bg-[#DE350B]" />Rework</dt><dd className="font-semibold tabular-nums text-[#BF2600]">{dur(rework.sec, rework.running) || '0m'}</dd></div>
                      <div><dt className="text-[#5E6C84]">Sent back</dt><dd className="font-semibold tabular-nums text-[#172B4D]">{rework.rounds} {rework.rounds === 1 ? 'time' : 'times'}</dd></div>
                    </dl>
                    </div>
                  </div>
                )}
                {(qaSec > 0 || stage === 'in_qa') && (
                  <div className="rounded-[3px] border border-[#DFE1E6]">
                    <h4 className="border-b border-[#DFE1E6] px-4 py-2.5 text-[14px] font-semibold text-[#172B4D]">Development and QA time</h4>
                    <dl className="grid grid-cols-3 gap-2 px-4 py-3 text-[13px]">
                      <div><dt className="flex items-center gap-1.5 text-[#5E6C84]"><span className="h-2 w-2 rounded-full bg-[color:var(--ac-main,#0052CC)]" />Development</dt><dd className="font-semibold tabular-nums text-[#172B4D]">{dur(devSec, anyRunning && !qaRunning) || '0m'}</dd></div>
                      <div><dt className="flex items-center gap-1.5 text-[#5E6C84]"><span className="h-2 w-2 rounded-full bg-[#FF991F]" />QA testing</dt><dd className="flex items-center gap-1.5 font-semibold tabular-nums text-[#974F0C]">{qaRunning && <span title="Testing timer running" className="h-2 w-2 animate-pulse rounded-full bg-[#36B37E]" />}{dur(qaSec, qaRunning) || '0m'}</dd></div>
                      <div><dt className="text-[#5E6C84]">Total</dt><dd className="font-semibold tabular-nums text-[#172B4D]">{dur(spentSec, anyRunning) || '0m'}</dd></div>
                    </dl>
                  </div>
                )}
                {byPerson.length > 0 && (
                  <div className="rounded-[3px] border border-[#DFE1E6]">
                    <div className="flex items-center justify-between border-b border-[#DFE1E6] px-4 py-2.5">
                      <h4 className="text-[14px] font-semibold text-[#172B4D]">Time by person</h4>
                      <span className="text-[13px] text-[#5E6C84]">Total <b className="font-semibold text-[#172B4D]">{dur(spentSec, anyRunning) || '0m'}</b></span>
                    </div>
                    <ul className="divide-y divide-[#DFE1E6]">
                      {byPerson.map((p) => (
                        <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                          <JiraAvatar name={p.name} id={p.id} size={28} />
                          <span className="w-32 min-w-0 shrink-0 truncate text-[14px] text-[#172B4D] sm:w-40">{p.name}</span>
                          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#DFE1E6]">
                            <span className="block h-full rounded-full bg-[color:var(--ac-main,#0052CC)] transition-all" style={{ width: `${topPerson ? Math.max(4, Math.round((p.seconds / topPerson) * 100)) : 0}%` }} />
                          </span>
                          <span className="flex w-24 shrink-0 items-center justify-end gap-1.5 text-[14px] font-medium tabular-nums text-[#172B4D]">
                            {p.running && <span title="Timer running" className="h-2 w-2 animate-pulse rounded-full bg-[#36B37E]" />}
                            {dur(p.seconds, p.running) || '0m'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              {canLogWork && (
                <div className="flex justify-end">
                  <button type="button" onClick={() => setLogWork(true)} className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[3px] bg-[rgba(9,30,66,0.04)] px-3 text-[14px] font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]">
                    <Clock className="h-4 w-4" /> Log work
                  </button>
                </div>
              )}
              {workLogEntries.length === 0 ? (
                <p className="rounded-[3px] bg-[#F4F5F7] px-3 py-6 text-center text-[13px] text-[#5E6C84]">No work has been logged yet. Use “Start work” or “Log work” to record time.</p>
              ) : (
                <ul className="divide-y divide-[#DFE1E6]">
                  {[...workLogEntries]
                    .sort((a, b) => +new Date(b.started_at) - +new Date(a.started_at))
                    .map((w) => {
                      const cat = WORK_LOG_CATEGORY_META[w.category] ?? WORK_LOG_CATEGORY_META.development;
                      return (
                        <li key={w.work_log_id} className="flex gap-3 py-3 first:pt-0">
                          <JiraAvatar name={w.employee_name} id={w.employee_id} size={32} />
                          <div className="min-w-0 flex-1">
                            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[14px] leading-5 text-[#172B4D]">
                              <b className="font-semibold">{w.employee_name}</b>
                              <span className="text-[#42526E]">logged</span>
                              <span className="inline-flex items-center gap-1 rounded-[3px] bg-[color:var(--ac-50,#DEEBFF)] px-1 py-px text-[12px] font-semibold tabular-nums text-[color:var(--ac-dark,#0747A6)]">
                                <Clock className="h-3 w-3" />
                                {dur(w.duration_minutes * 60) || '0m'}
                              </span>
                              <span className={`rounded-[3px] px-1 py-px text-[11px] font-bold uppercase ${cat.chip}`}>{cat.label}</span>
                              {w.source !== 'manual' && (
                                <span className="rounded-[3px] bg-[#F4F5F7] px-1 py-px text-[11px] font-semibold text-[#5E6C84]">{w.source === 'timer' ? 'Timer' : 'Imported'}</span>
                              )}
                              {w.task_code && w.task_code !== task.task_code && (
                                <span className="rounded-[3px] bg-[#DFE1E6] px-1 py-px text-[11px] font-semibold text-[#42526E]">{w.task_code}</span>
                              )}
                            </p>
                            {w.description && <p className="mt-1 whitespace-pre-wrap text-[14px] text-[#172B4D]">{w.description}</p>}
                            <p className="mt-0.5 text-[12px] text-[#5E6C84]">
                              {fmtDateTime(w.started_at)}
                              {w.edited_at && <> · edited{w.edited_by_name ? ` by ${w.edited_by_name}` : ''}</>}
                            </p>
                          </div>
                          {w.task_id === task.task_id && canModifyLog(w) && (
                            <RowActionsMenu
                              label={`Actions for work log by ${w.employee_name}`}
                              actions={[
                                { label: 'Edit', icon: Pencil, onClick: () => setLogWork(w) },
                                { label: 'Delete', icon: X, danger: true, onClick: () => setDeletingLog(w) },
                              ]}
                            />
                          )}
                        </li>
                      );
                    })}
                </ul>
              )}
              </div>
            )}

            {tab === 'history' && (
              history.length === 0 ? (
                <p className="rounded-[3px] bg-[#F4F5F7] px-3 py-6 text-center text-[13px] text-[#5E6C84]">Nothing has changed on this issue yet.</p>
              ) : (
                <ul className="space-y-4">
                  {history.map((h) => (
                    <li key={h.history_id} className="flex gap-3">
                      <JiraAvatar name={h.actor_name ?? 'System'} id={h.actor_id ?? 0} size={32} />
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] leading-5 text-[#172B4D]">
                          <b className="font-semibold">{h.actor_name ?? 'System'}</b>{' '}
                          <span className="text-[#42526E]">{h.event_type.replace(/_/g, ' ')}</span>
                        </p>
                        {h.from_stage && h.to_stage && (
                          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px]">
                            <Lozenge stage={h.from_stage} /> <span className="text-[#5E6C84]">→</span> <Lozenge stage={h.to_stage} />
                          </p>
                        )}
                        {h.note && <p className="mt-1 whitespace-pre-wrap text-[14px] text-[#172B4D]">{h.note}</p>}
                        <p className="mt-0.5 flex items-center gap-1 text-[12px] text-[#5E6C84]"><History className="h-3 w-3" />{fmtDateTime(h.created_at)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )
            )}
          </section>
        </div>

        {/* ───────── Details panel ───────── */}
        <aside className="space-y-4" aria-label="Issue details">
          <div className="rounded-[3px] border border-[#DFE1E6]">
            <h3 className="border-b border-[#DFE1E6] px-4 py-2.5 text-[14px] font-semibold text-[#172B4D]">Details</h3>
            <dl className="space-y-3.5 px-4 py-3.5 text-[14px]">
              <Row label="Status"><Lozenge stage={stage} /></Row>
              <Row label="Assignee">
                {task.assignees?.length ? (
                  <ul className="space-y-1.5">
                    {task.assignees.map((a) => (
                      <li key={a.employee_id}>
                        <JiraPerson name={a.name} id={a.employee_id} src={a.avatar_url} />
                      </li>
                    ))}
                  </ul>
                ) : <span className="text-[#7A869A]">Unassigned</span>}
              </Row>
              {task.lead_employee_name && <Row label="Lead"><span className="block truncate" title={task.lead_employee_name}>{task.lead_employee_name}</span></Row>}
              {qa.qa_assignee_name && (
                <Row label="QA">
                  <JiraPerson name={qa.qa_assignee_name} id={qa.qa_assignee_id ?? 0} />
                </Row>
              )}
              <Row label="Reporter">
                {task.created_by_name ? (
                  <JiraPerson name={task.created_by_name} id={task.created_by ?? 0} />
                ) : <span className="text-[#7A869A]">—</span>}
              </Row>
              <Row label="Priority"><PriorityBadge priority={task.priority as string} /></Row>
              <Row label="Issue type">
                <IssueTypePicker
                  taskId={task.task_id}
                  parentTaskId={task.parent_task_id}
                  issueTypeId={task.issue_type_id}
                  issueTypeCode={task.issue_type_code}
                  issueTypeLabel={task.issue_type_label}
                  canEdit={canEditStoryPointsRole({
                    isAdmin,
                    isProjectManager: Boolean(canApprove || canManage),
                    currentEmpId,
                    assigneeIds: task.assignees?.map((a) => a.employee_id),
                    leadEmployeeId: task.lead_employee_id,
                    qaAssigneeId: qa.qa_assignee_id,
                    stage,
                  })}
                  disabled={stage === 'completed'}
                  onUpdated={() => {
                    onStoryPointsUpdated?.();
                    onLabelsUpdated?.();
                  }}
                />
              </Row>
              <Row label="Epic">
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
                    isProjectManager: Boolean(canApprove || canManage),
                    currentEmpId,
                    assigneeIds: task.assignees?.map((a) => a.employee_id),
                    leadEmployeeId: task.lead_employee_id,
                    qaAssigneeId: qa.qa_assignee_id,
                    stage,
                  })}
                  disabled={stage === 'completed'}
                  onUpdated={() => {
                    onStoryPointsUpdated?.();
                    onLabelsUpdated?.();
                  }}
                />
              </Row>
              {task.project_id != null && (
                <Row label="Fix version">
                  <FixVersionPicker
                    taskId={task.task_id}
                    projectId={task.project_id}
                    parentTaskId={task.parent_task_id}
                    value={(task as { fix_version_id?: number | null }).fix_version_id}
                    versionName={(task as { fix_version_name?: string | null }).fix_version_name}
                    disabled={
                      stage === 'completed' ||
                      !canEditStoryPointsRole({
                        isAdmin,
                        isProjectManager: Boolean(canApprove || canManage),
                        currentEmpId,
                        assigneeIds: task.assignees?.map((a) => a.employee_id),
                        leadEmployeeId: task.lead_employee_id,
                        qaAssigneeId: qa.qa_assignee_id,
                        stage,
                      })
                    }
                    onUpdated={() => {
                      onStoryPointsUpdated?.();
                      onLabelsUpdated?.();
                    }}
                  />
                </Row>
              )}
              {task.project_id != null && (
                <Row label="Components">
                  <ComponentPicker
                    taskId={task.task_id}
                    projectId={task.project_id}
                    projectManagerId={(task as { project_manager_id?: number | null }).project_manager_id}
                    selectedItems={(task as { components?: Array<{ component_id: number; name: string }> }).components ?? []}
                    disabled={
                      stage === 'completed' ||
                      !canEditStoryPointsRole({
                        isAdmin,
                        isProjectManager: Boolean(canApprove || canManage),
                        currentEmpId,
                        assigneeIds: task.assignees?.map((a) => a.employee_id),
                        leadEmployeeId: task.lead_employee_id,
                        qaAssigneeId: qa.qa_assignee_id,
                        stage,
                      })
                    }
                    onUpdated={() => {
                      onStoryPointsUpdated?.();
                      onLabelsUpdated?.();
                    }}
                  />
                </Row>
              )}
              <Row label="Work type"><span>{task.other_task_type || task.task_type_label || 'General'}</span></Row>
              {canShowTaskLabels(task.project_id) && (
                <Row label="Labels">
                  <TaskLabelPicker
                    labels={taskLabels}
                    availableLabels={projectLabels}
                    canEdit={canEditLabels}
                    canManageLabels={canManageProjectLabels}
                    onAttach={handleAttachLabel}
                    onDetach={handleDetachLabel}
                    onCreateProjectLabel={canManageProjectLabels ? handleCreateProjectLabel : undefined}
                  />
                </Row>
              )}
              <Row label="Story point estimate">
                <StoryPointsField
                  taskId={task.task_id}
                  value={(task as TaskDetailDto & { story_points?: number | null }).story_points}
                  canEdit={canEditStoryPointsRole({
                    isAdmin,
                    isProjectManager: Boolean(canApprove || canManage),
                    currentEmpId,
                    assigneeIds: task.assignees?.map((a) => a.employee_id),
                    leadEmployeeId: task.lead_employee_id,
                    qaAssigneeId: qa.qa_assignee_id,
                    stage,
                  })}
                  onUpdated={() => {
                    if (onStoryPointsUpdated) onStoryPointsUpdated();
                    else onLabelsUpdated?.();
                  }}
                />
              </Row>
              {sprintName !== undefined && <Row label="Sprint"><span className={sprintName ? '' : 'text-[#7A869A]'}>{sprintName || 'Backlog'}</span></Row>}
              <Row label="Start date">
                <DueDateRow
                  label="start date"
                  value={(task as TaskDetailDto & { start_date?: string | null }).start_date}
                  overdue={false}
                  canEdit={canEditDates && stage !== 'completed'}
                  onSave={onChangeDate ? (d) => onChangeDate(task.task_id, 'start_date', d) : undefined}
                />
              </Row>
              <Row label="Due date">
                <DueDateRow
                  value={task.due_date}
                  overdue={overdue}
                  showStatus
                  closed={stage === 'completed'}
                  canEdit={canEditDates && stage !== 'completed'}
                  projectDeadline={projectDeadline}
                  onSave={onChangeDate ? (d) => onChangeDate(task.task_id, 'due_date', d) : undefined}
                />
              </Row>
              {projectDeadline && <Row label="Project ends"><span>{fmtDate(projectDeadline)}</span></Row>}
            </dl>
            {customFieldValues.length > 0 && (
              <div className="border-t border-[#DFE1E6] px-4 py-3">
                {customFieldValues.map((cf) => (
                  <IssueCustomFieldRow
                    key={cf.field_id}
                    item={cf}
                    members={members.map((m) => ({
                      emp_id: m.employee_id,
                      name: m.name,
                    }))}
                    canEdit={canEditStoryPointsRole({
                      isAdmin,
                      isProjectManager: Boolean(canApprove || canManage),
                      currentEmpId,
                      assigneeIds: task.assignees?.map((a) => a.employee_id),
                      leadEmployeeId: task.lead_employee_id,
                      qaAssigneeId: qa.qa_assignee_id,
                      stage,
                    })}
                    onSave={async (fieldId, val) => {
                      try {
                        await setTaskCustomFields(task.task_id, { [String(fieldId)]: val });
                        await refetchCustomFields();
                        onLabelsUpdated?.();
                      } catch (err) {
                        window.dispatchEvent(
                          new CustomEvent('vernoxy:toast', {
                            detail: { message: parseApiError(err, 'Failed to update custom field').message, tone: 'error' },
                          }),
                        );
                        throw err;
                      }
                    }}
                  />
                ))}
              </div>
            )}
            {taskRecurrence && (
              <div className="rounded-[3px] border border-[#DFE1E6] p-4 text-[13px]" aria-label="Recurring schedule">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="font-semibold text-[#172B4D]">Recurring</h3>
                  <span
                    className={`rounded-[3px] px-1.5 py-0.5 text-[11px] font-semibold uppercase ${
                      taskRecurrence.status === 'active'
                        ? 'bg-[#E3FCEF] text-[#006644]'
                        : taskRecurrence.status === 'paused'
                          ? 'bg-[#FFFAE6] text-[#974F0C]'
                          : 'bg-[#EBECF0] text-[#42526E]'
                    }`}
                  >
                    {taskRecurrence.status}
                  </span>
                </div>
                <p className="text-[#172B4D]">{taskRecurrence.summary_text}</p>
                {taskRecurrence.next_run_date && (
                  <p className="mt-1 text-[12px] text-[#5E6C84]">
                    Next run: <span className="font-mono">{taskRecurrence.next_run_date}</span>
                  </p>
                )}
                {taskRecurrence.pause_reason && (
                  <p className="mt-1 text-[12px] text-[#974F0C]">{taskRecurrence.pause_reason}</p>
                )}
                {(isAdmin || canApprove || canManage) && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {taskRecurrence.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await updateTaskRecurrenceStatus(
                            task.task_id,
                            taskRecurrence.status === 'active' ? 'paused' : 'active',
                          );
                          await refetchRecurrence();
                        }}
                        className="cursor-pointer rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] px-2 py-1 text-[12px] font-medium text-[#172B4D] hover:bg-[#EBECF0]"
                      >
                        {taskRecurrence.status === 'active' ? 'Pause' : 'Resume'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setRepeatModalOpen(true)}
                      className="cursor-pointer rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] px-2 py-1 text-[12px] font-medium text-[#172B4D] hover:bg-[#EBECF0]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteTaskRecurrence(task.task_id);
                        await refetchRecurrence();
                      }}
                      className="cursor-pointer rounded-[3px] border border-[#FFBDAD] bg-[#FFEBE6] px-2 py-1 text-[12px] font-medium text-[#BF2600] hover:bg-[#FFBDAD]/40"
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="rounded-[3px] border border-[#DFE1E6]">
            <h3 className="flex items-center justify-between border-b border-[#DFE1E6] px-4 py-2.5 text-[14px] font-semibold text-[#172B4D]">
              Time tracking
              <span className="flex items-center gap-2">
                {anyRunning && <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase text-[#006644]"><span className="h-2 w-2 animate-pulse rounded-full bg-[#36B37E]" />Running</span>}
                {canLogWork && (
                  <button type="button" onClick={() => setLogWork(true)} className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[3px] px-2 text-[13px] font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]">
                    <Clock className="h-3.5 w-3.5" /> Log work
                  </button>
                )}
              </span>
            </h3>
            <div className="space-y-3 px-4 py-3.5 text-[14px]">
              <TimeTrackingBar
                loggedMinutes={Math.floor(spentSec / 60)}
                originalMinutes={barEstimates.originalMinutes}
                remainingEstimateMinutes={barEstimates.remainingMinutes}
                qaEstimateMinutes={task.qa_estimate_minutes ?? null}
                categories={
                  workLogEntries.length > 0
                    ? splitByCategory(workLogEntries, ownOnly ? task.task_id : undefined)
                    : {
                        development_minutes: (ownOnly ? task.own_category_totals : task.category_totals)?.development_minutes ?? 0,
                        qa_minutes: (ownOnly ? task.own_category_totals : task.category_totals)?.qa_minutes ?? 0,
                        bug_fix_minutes: (ownOnly ? task.own_category_totals : task.category_totals)?.bug_fix_minutes ?? 0,
                      }
                }
                hasSubTasks={hasKids}
                subTasksIncluded={!ownOnly}
                {...canEditTaskEstimatesUi({
                  currentEmpId,
                  isAdmin,
                  isProjectManager: Boolean(canApprove || canManage),
                  leadEmployeeId: task.lead_employee_id,
                  assigneeIds: task.assignees?.map((a) => a.employee_id),
                  qaAssigneeId: qa.qa_assignee_id,
                  isCompleted: stage === 'completed',
                })}
                isCompleted={stage === 'completed'}
                hoursPerDay={ttConfig.working_hours_per_day}
                daysPerWeek={ttConfig.working_days_per_week}
                onBarClick={canLogWork ? () => setLogWork(true) : undefined}
                onSaveEstimate={async (patch) => {
                  await updateTaskEstimates(task.task_id, patch);
                  onStoryPointsUpdated?.();
                  onLabelsUpdated?.();
                }}
              />
              {hasKids && (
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
              {logWork && (
                <LogWorkModal
                  taskId={task.task_id}
                  taskCode={task.task_code}
                  entry={logWork === true ? null : logWork}
                  defaultCategory={defaultLogCategory}
                  remainingMinutes={task.remaining_estimate_minutes ?? (estimateMin ? Math.max(0, estimateMin - Math.floor(spentSec / 60)) : null)}
                  isCompleted={stage === 'completed'}
                  onClose={() => setLogWork(null)}
                  onSaved={afterWorkLogChange}
                />
              )}
              {deletingLog && (
                <DeleteWorkLogModal
                  taskId={task.task_id}
                  entry={deletingLog}
                  isCompleted={stage === 'completed'}
                  onClose={() => setDeletingLog(null)}
                  onDeleted={afterWorkLogChange}
                />
              )}
              {rework.rounds > 0 && (
                <dl className="space-y-1.5 border-t border-[#DFE1E6] pt-3 text-[13px]" aria-label="Original work and rework">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="flex items-center gap-2 text-[#5E6C84]"><span className="h-2 w-2 rounded-full bg-[color:var(--ac-main,#0052CC)]" />Original work</dt>
                    <dd className="font-medium tabular-nums text-[#172B4D]">{dur(Math.max(0, spentSec - rework.sec), anyRunning) || '0m'}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2" title="Time logged after the issue was sent back">
                    <dt className="flex items-center gap-2 text-[#5E6C84]"><span className="h-2 w-2 rounded-full bg-[#DE350B]" />Rework <span className="rounded-[3px] bg-[#DFE1E6] px-1 text-[11px] font-semibold text-[#42526E]">{rework.rounds}×</span></dt>
                    <dd className="font-medium tabular-nums text-[#BF2600]">{dur(rework.sec, rework.running) || '0m'}</dd>
                  </div>
                </dl>
              )}
              {byPerson.length > 1 && (
                <ul className="space-y-1.5 border-t border-[#DFE1E6] pt-3">
                  {byPerson.slice(0, 4).map((p) => (
                    <li key={p.id} className="flex items-center gap-2 text-[13px]">
                      <JiraAvatar name={p.name} id={p.id} size={20} />
                      <span className="min-w-0 flex-1 truncate text-[#42526E]">{p.name}</span>
                      <span className="font-medium tabular-nums text-[#172B4D]">{dur(p.seconds, p.running) || '0m'}</span>
                    </li>
                  ))}
                  {byPerson.length > 4 && <li className="text-[12px] text-[#5E6C84]">+{byPerson.length - 4} more in the Work log tab</li>}
                </ul>
              )}
            </div>
          </div>

          <p className="space-y-0.5 px-1 text-[12px] leading-5 text-[#5E6C84]">
            <span className="block">Created {fmtDateTime(task.created_at)}</span>
            {task.started_at && <span className="block">Started {fmtDateTime(task.started_at)}</span>}
            {task.requested_at && <span className="block">Sent for review {fmtDateTime(task.requested_at)}</span>}
            {task.completed_at && <span className="block">Completed {fmtDateTime(task.completed_at)}</span>}
          </p>
        </aside>
      </div>

      <HoldReasonModal
        isOpen={holdOpen}
        taskTitle={(mine ?? task).title}
        blockerWarning={blockerWarning}
        onClose={() => setHoldOpen(false)}
        onConfirm={(reason) => {
          setHoldOpen(false);
          run('hold', () => onMoveStage((mine ?? task).task_id, 'hold', undefined, reason));
        }}
      />
      <StageDecisionDialog
        isOpen={qaPassNudge}
        title="No testing time logged"
        description="Nobody has logged QA time on this issue yet. You can close this, log the time you spent on testing and then pass it, or pass it without."
        blockerWarning={blockerWarning}
        confirmLabel="Pass without logging"
        onClose={() => setQaPassNudge(false)}
        onConfirm={() => {
          setQaPassNudge(false);
          run('qapass', () => onMoveStage(task.task_id, 'requested'));
        }}
      />
      <StageDecisionDialog
        isOpen={qaFailFor !== null}
        title="Fail QA"
        description={`The issue goes back to In Progress. Tell the developer what failed.${noQaTime ? ' No testing time is logged yet: remember to log it.' : ''}`}
        blockerWarning={blockerWarning}
        confirmLabel="Send back to developer"
        requiresNote
        onClose={() => setQaFailFor(null)}
        onConfirm={(note) => {
          const id = qaFailFor;
          setQaFailFor(null);
          if (id !== null) run('qafail', () => onMoveStage(id, 'in_progress', note));
        }}
      />
      <StageDecisionDialog
        isOpen={sendBackFor !== null}
        title="Send back for rework"
        description="The issue returns to In Progress. Tell the assignee what needs to change."
        blockerWarning={blockerWarning}
        confirmLabel="Send back"
        requiresNote
        onClose={() => setSendBackFor(null)}
        onConfirm={(note) => {
          const id = sendBackFor;
          setSendBackFor(null);
          if (id !== null) run('back', () => onMoveStage(id, 'in_progress', note));
        }}
      />
      <ReopenTaskModal
        isOpen={reopenOpen}
        taskCode={task.task_code}
        taskTitle={task.title}
        onClose={() => setReopenOpen(false)}
        onConfirm={async (reason) => {
          await reopenTaskApi(task.task_id, reason);
          onStoryPointsUpdated?.();
          onLabelsUpdated?.();
        }}
      />
      <ConvertQuickTaskModal
        isOpen={convertOpen}
        taskId={task.task_id}
        taskCode={task.task_code}
        taskTitle={task.title}
        defaultIssueTypeId={task.issue_type_id}
        loggedMinutes={task.actual_minutes || 0}
        onClose={() => setConvertOpen(false)}
        onConverted={() => {
          onStoryPointsUpdated?.();
          onLabelsUpdated?.();
        }}
      />
      <RepeatTaskModal
        taskId={task.task_id}
        taskCode={task.task_code}
        initial={taskRecurrence}
        isOpen={repeatModalOpen}
        onClose={() => setRepeatModalOpen(false)}
        onSaved={() => {
          setRepeatModalOpen(false);
          void refetchRecurrence();
        }}
      />
      {manualAutoOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-[3px] bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#DFE1E6] pb-2">
              <h4 className="text-[15px] font-semibold text-[#172B4D]">Run automation</h4>
              <button
                type="button"
                onClick={() => setManualAutoOpen(false)}
                className="text-[13px] text-[#5E6C84] hover:text-[#172B4D]"
              >
                Close
              </button>
            </div>
            <div className="mt-3 space-y-2">
              {manualLoading ? (
                <p className="text-[13px] text-[#5E6C84]"><LoadingText>Loading manual rules…</LoadingText></p>
              ) : manualRules.length === 0 ? (
                <p className="text-[13px] text-[#5E6C84]">
                  No enabled manual automation rules for this project.
                </p>
              ) : (
                manualRules.map((r) => (
                  <button
                    key={r.rule_id}
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await runManualAutomationOnTask(task.task_id, r.rule_id);
                        setManualAutoOpen(false);
                        window.dispatchEvent(
                          new CustomEvent('vernoxy:toast', {
                            detail: {
                              message: `Automation "${r.name}" ran (${res.status}).`,
                              tone: res.status === 'FAILED' ? 'error' : 'success',
                            },
                          }),
                        );
                        void loadComments();
                      } catch (err: any) {
                        window.dispatchEvent(
                          new CustomEvent('vernoxy:toast', {
                            detail: {
                              message: err?.message || 'Failed to run automation.',
                              tone: 'error',
                            },
                          }),
                        );
                      }
                    }}
                    className="flex w-full items-center justify-between rounded-[3px] border border-[#DFE1E6] px-3 py-2 text-left text-[13px] hover:bg-[#F4F5F7]"
                  >
                    <span className="font-semibold text-[#172B4D]">{r.name}</span>
                    <span className="text-[12px] font-medium text-[#0052CC]">Run</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      <CloneIssueModal
        task={task}
        isOpen={cloneModalOpen}
        onClose={() => setCloneModalOpen(false)}
        onCloned={(cloned) => {
          setCloneModalOpen(false);
          onLabelsUpdated?.();
          onOpenIssue?.(cloned.task_id);
        }}
      />
      <MoveIssueModal
        task={task}
        isAdmin={isAdmin}
        currentEmpId={currentEmpId}
        isOpen={moveModalOpen}
        onClose={() => setMoveModalOpen(false)}
        onMoved={(newTaskId, newProjectId) => {
          setMoveModalOpen(false);
          onLabelsUpdated?.();
          if (newProjectId === task.project_id) {
            onOpenIssue?.(newTaskId);
          } else {
            window.location.href = `/projects/${newProjectId}?task=${newTaskId}`;
          }
        }}
      />
      <ConvertIssueTypeModal
        task={task}
        isOpen={convertTypeModalOpen}
        onClose={() => setConvertTypeModalOpen(false)}
        onConverted={() => {
          setConvertTypeModalOpen(false);
          onStoryPointsUpdated?.();
          onLabelsUpdated?.();
        }}
      />
    </div>
  );
};

/** The due date in the Details panel. Admins change it in place, like clicking a field in Jira. */
const DueDateRow: React.FC<{
  /** What the date is called, for the screen reader and the tooltip. */
  label?: string;
  value?: string | null;
  overdue: boolean;
  /** Show the "Overdue" / "Due today" flag beside the date (the due date row, not the start date). */
  showStatus?: boolean;
  /** The issue is Done, so nothing is due any more. */
  closed?: boolean;
  canEdit: boolean;
  projectDeadline?: string | null;
  onSave?: (date: string | null) => Promise<void>;
}> = ({ label = 'due date', value, overdue, canEdit, projectDeadline, onSave, showStatus = false, closed = false }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const current = value ? value.slice(0, 10) : '';
  const end = projectDeadline ? projectDeadline.slice(0, 10) : '';
  const after = Boolean(current && end && current > end);

  const save = async (next: string | null) => {
    if (!onSave) return;
    setBusy(true);
    setErr(null);
    try {
      await onSave(next);
      setEditing(false);
    } catch (e) {
      const x = e as { detail?: string; message?: string } | null;
      setErr(x?.detail || x?.message || `Could not save the ${label}`);
    } finally {
      setBusy(false);
    }
  };

  if (editing) {
    return (
      <div className="space-y-2">
        <input
          type="date"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label={label}
          className="block h-8 w-full rounded-[3px] border-2 border-[color:var(--ac-400,#4C9AFF)] bg-white px-2 text-[14px] text-[#172B4D] focus:outline-none"
        />
        {err && <p role="alert" className="text-[12px] text-[#BF2600]">{err}</p>}
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" disabled={busy} onClick={() => save(draft || null)} className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[3px] bg-[color:var(--ac-main,#0052CC)] px-2.5 text-[13px] font-medium text-white hover:bg-[color:var(--ac-hover,#0065FF)] disabled:opacity-50">
            {busy && <Spinner className="h-3 w-3" />} Save
          </button>
          {current && (
            <button type="button" disabled={busy} onClick={() => save(null)} className="h-7 cursor-pointer rounded-[3px] px-2 text-[13px] font-medium text-[#BF2600] hover:bg-[#FFEBE6] disabled:opacity-50">Clear</button>
          )}
          <button type="button" disabled={busy} onClick={() => { setEditing(false); setErr(null); }} className="h-7 cursor-pointer rounded-[3px] px-2 text-[13px] font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]">Cancel</button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center gap-2">
        <span className={current ? (overdue ? 'font-medium text-[#BF2600]' : '') : 'text-[#7A869A]'}>
          {current ? fmtDate(current) : 'None'}
          {overdue && ` · ${dueLabel(current) ?? 'overdue'}`}
        </span>
        {showStatus && !overdue && dueStatus(current, closed)?.tone !== undefined && dueStatus(current, closed)!.tone !== 'later' && (
          <span className={`rounded-[3px] px-1.5 py-px text-[11px] font-bold uppercase ${DUE_TONE_CLASS[dueStatus(current, closed)!.tone]}`}>{dueStatus(current, closed)!.long}</span>
        )}
        {showStatus && overdue && <span className="rounded-[3px] bg-[#FFEBE6] px-1.5 py-px text-[11px] font-bold uppercase text-[#BF2600]">Overdue</span>}
        {canEdit && onSave && (
          <button
            type="button"
            onClick={() => { setDraft(current); setEditing(true); }}
            aria-label={`Change ${label}`}
            title={`Change ${label}`}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[3px] text-[#5E6C84] hover:bg-[rgba(9,30,66,0.08)]"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {after && <p className="mt-1 text-[12px] font-medium text-[#974F0C]">After the project deadline</p>}
    </div>
  );
};

/** A label on the left and a value on the right, like a row of Jira's Details panel. */
const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="grid grid-cols-[96px_minmax(0,1fr)] items-start gap-3">
    <dt className="pt-0.5 text-[12px] font-semibold text-[#5E6C84]">{label}</dt>
    <dd className="min-w-0 text-[#172B4D]">{children}</dd>
  </div>
);
