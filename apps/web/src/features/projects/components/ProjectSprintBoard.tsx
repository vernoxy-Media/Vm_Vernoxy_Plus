import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { roomFor, u } from '@/shared/utils/ui-scale';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@vernoxy-pulse/api-client';
import { fetchProjectCustomFields } from '../api/custom-fields.api';
import { CustomFieldMoreFilters } from './CustomFieldMoreFilters';
import {
  decodeCustomFieldFiltersFromUrl,
  encodeCustomFieldFiltersToUrl,
  type CustomFieldFilterValue,
} from '../utils/custom-fields';
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  closestCorners,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsUp,
  Clock,
  Equal,
  ExternalLink,
  GitBranch,
  GripVertical,
  Inbox,
  Layers,
  Paperclip,
  Plus,
  Search,
  Settings,
  Tag,
  X,
  Zap,
  Package,
  ChartLine,
  SlidersHorizontal,
} from 'lucide-react';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { BoardInsights } from './BoardInsights';
import { fetchProjectVersions } from '../api/versions.api';
import { fetchProjectComponents } from '../api/components.api';
import {
  DEFAULT_BOARD_CARD_FIELDS,
  fetchBoardSettings,
  type BoardCardField,
  type BoardSwimlane,
} from '../api/board-settings.api';
import {
  countByStage,
  groupTasksIntoSwimlanes,
  isWipExceeded,
  matchesQuickFilter,
  parseDroppableColumnId,
  type SwimlaneGroup,
} from '../utils/board-settings';
import { BoardSettingsModal } from './BoardSettingsModal';
import { AssigneeFilter } from './AssigneeFilter';
import { buildAssigneeOptions } from '../utils/assignee-filter';
import { JiraAvatar } from '@/shared/ui/JiraAvatar';
import { FilterButton } from '@/shared/ui/FilterButton';
import { RowActionsMenu } from '@/shared/ui/RowActionsMenu';
import { IssueTypeIcon } from '@/features/tasks/components/IssueTypeIcon';
import { EpicChip } from '@/features/tasks/components/EpicChip';
import { ISSUE_TYPE_FILTER_OPTIONS } from '@/features/tasks/utils/issue-type';
import { filterTasksByEpicId } from '@/features/tasks/utils/epic';
import {
  deleteProjectEpic,
  fetchProjectEpics,
  type ProjectEpicItem,
} from '@/features/tasks/api/project-epics.api';
import { EpicsPanel } from './EpicsPanel';
import { CreateEpicModal } from './CreateEpicModal';
import { EpicDetailDrawer } from './EpicDetailDrawer';
import { StartSprintModal } from './StartSprintModal';
import { HoldReasonModal } from '@/features/tasks/components/HoldReasonModal';
import { StageDecisionDialog } from '@/features/tasks/components/StageDecisionDialog';
import { BlockedBadge } from '@/features/tasks/components/BlockedBadge';
import { BulkActionBar } from '@/features/tasks/components/BulkActionBar';
import { BulkEditModal } from '@/features/tasks/components/BulkEditModal';
import { QuickCreateInline } from '@/features/tasks/components/QuickCreateInline';
import { StoryPointsBadge } from '@/features/tasks/components/StoryPointsBadge';
import { ManageProjectLabelsModal, TaskLabelChips } from '@/features/tasks/components/TaskLabels';
import {
  applyRangeSelection,
  MAX_BULK_SELECTION,
  toggleGroupSelection,
} from '@/features/tasks/utils/bulk-selection';
import { computeStoryPointsSummary, formatStoryPoints } from '@/features/tasks/utils/story-points';
import { filterTasksByLabelId } from '@/features/tasks/utils/task-labels';
import { filterBlockedTasks, formatBlockerWarning } from '@/features/tasks/utils/task-links';
import type { TaskLabel } from '@/features/tasks/api/task-labels.api';
import type { TaskStage } from '@/features/tasks/types';
import { DUE_TONE_CLASS, dueStatus } from '@/shared/utils/schedule.utils';
import { rankProjectTask, type RankProjectTaskPayload } from '../api/projects.api';
import {
  applyOptimisticGroupOrder,
  computeNudgeNeighbors,
  computeRankDropNeighbors,
  sortTasksByRank,
} from '../utils/backlog-rank';
import type { ProjectBacklogSummary, ProjectTaskItem, SprintItem, StartSprintPayload } from '../types';
import { Spinner } from '@/shared/ui/Loader';

/* ──────────────── Jira (Atlassian) palette, kept in one place ──────────────── */
const JIRA = {
  text: 'text-[#172B4D]',
  subtle: 'text-[#5E6C84]',
  blue: 'text-[color:var(--ac-main,#0052CC)]',
  border: 'border-[#DFE1E6]',
  column: 'bg-[#F7F8F9]',
  card: 'shadow-[0_1px_1px_rgba(9,30,66,0.25),0_0_1px_rgba(9,30,66,0.31)]',
};

const BTN_PRIMARY = 'inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[3px] bg-[color:var(--ac-main,#0052CC)] px-3 text-[14px] font-medium text-white transition hover:bg-[color:var(--ac-hover,#0065FF)] active:bg-[color:var(--ac-dark,#0747A6)] disabled:cursor-not-allowed disabled:opacity-50';
const BTN_SUBTLE = 'inline-flex h-8 cursor-pointer whitespace-nowrap items-center justify-center gap-1.5 rounded-[3px] bg-[rgba(9,30,66,0.04)] px-3 text-[14px] font-medium text-[#42526E] transition hover:bg-[rgba(9,30,66,0.08)] disabled:cursor-not-allowed disabled:opacity-50';
/** Jira quick filter toggle ("Only my issues", "Blocked", "Epics"): same look as the FilterButton dropdowns. */
const quickFilterClass = (on: boolean) =>
  `h-8 shrink-0 cursor-pointer rounded-[3px] border px-3 text-[14px] font-medium transition-colors ${
    on ? 'border-[#4C9AFF] bg-[#DEEBFF] text-[#0747A6] hover:bg-[#B3D4FF]' : 'border-[#DFE1E6] bg-white text-[#42526E] hover:bg-[#F4F5F7]'
  }`;

/** The task stages, named the way a Jira board names them. */
const COLUMNS = [
  { stage: 'assigned', label: 'To Do' },
  { stage: 'in_progress', label: 'In Progress' },
  { stage: 'in_qa', label: 'In QA' },
  { stage: 'hold', label: 'On Hold' },
  { stage: 'requested', label: 'In Review' },
  { stage: 'completed', label: 'Done' },
] as const;

/** Status lozenges: uppercase, bold, small, exactly like Jira's. */
const LOZENGE: Record<string, string> = {
  assigned: 'bg-[#DFE1E6] text-[#42526E]',
  in_progress: 'bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-dark,#0747A6)]',
  in_qa: 'bg-[#FFE2BD] text-[#974F0C]',
  hold: 'bg-[#FFF0B3] text-[#172B4D]',
  requested: 'bg-[#EAE6FF] text-[#403294]',
  completed: 'bg-[#E3FCEF] text-[#006644]',
};

const PRIORITY: Record<string, { label: string; icon: React.ElementType; color: string }> = {
  critical: { label: 'Highest', icon: ChevronsUp, color: 'text-[#CD1317]' },
  high: { label: 'High', icon: ChevronUp, color: 'text-[#E9494A]' },
  medium: { label: 'Medium', icon: Equal, color: 'text-[#E97F33]' },
  low: { label: 'Low', icon: ChevronDown, color: 'text-[#2D8738]' },
};

const GROUP_OPTIONS = [
  { value: 'none', label: 'None' },
  { value: 'assignee', label: 'Assignee' },
  { value: 'epic', label: 'Epic' },
  { value: 'priority', label: 'Priority' },
];

const SPRINT_STATUS: Record<string, string> = { planned: 'Planned', active: 'Active', completed: 'Completed' };

/* ───────────────────────── Small building blocks ───────────────────────── */


const PriorityIcon: React.FC<{ priority?: string }> = ({ priority }) => {
  const p = PRIORITY[priority || 'medium'] ?? PRIORITY.medium;
  const Icon = p.icon;
  return (
    <span title={`Priority: ${p.label}`} className="inline-flex shrink-0">
      <Icon aria-label={`Priority ${p.label}`} className={`h-4 w-4 ${p.color}`} strokeWidth={3} />
    </span>
  );
};

type Assignee = ProjectTaskItem['assignees'][number];

const Avatar: React.FC<{ person: Assignee; size?: number; ring?: boolean }> = ({ person, size = 24, ring = true }) => (
  <JiraAvatar name={person.name} id={person.emp_id} src={person.profile_picture} size={size} ring={ring} />
);

const Avatars: React.FC<{ people: Assignee[]; max?: number }> = ({ people, max = 2 }) => {
  if (!people.length) {
    return <span title="Unassigned" className="flex h-6 w-6 items-center justify-center rounded-full bg-[#DFE1E6] text-[10px] text-[#5E6C84]">?</span>;
  }
  return (
    <div className="flex -space-x-1.5" title={people.map((p) => p.name).join(', ')}>
      {people.slice(0, max).map((p) => <Avatar key={p.emp_id} person={p} />)}
      {people.length > max && <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#DFE1E6] text-[10px] font-semibold text-[#42526E] ring-2 ring-white">+{people.length - max}</span>}
    </div>
  );
};

const DueChip: React.FC<{ task: ProjectTaskItem }> = ({ task }) => {
  if (!task.due_date) return null;
  const status = dueStatus(task.due_date, task.stage === 'completed');
  const label = new Date(`${task.due_date.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return (
    <span title={status ? status.long : 'Due date'} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-px text-[12px] font-medium ${status ? DUE_TONE_CLASS[status.tone] : 'bg-[rgba(9,30,66,0.08)] text-[#42526E]'}`}>
      <Clock className="h-3 w-3" />
      {label}
      {status && status.tone !== 'later' && <span className="font-semibold">· {status.short}</span>}
    </span>
  );
};

const SubtaskCount: React.FC<{ subs: ProjectTaskItem[] }> = ({ subs }) => {
  if (!subs.length) return null;
  const done = subs.filter((s) => s.stage === 'completed').length;
  return (
    <span title={`${done} of ${subs.length} sub-tasks done`} className="inline-flex items-center gap-1 text-[12px] font-medium text-[#5E6C84]">
      <GitBranch className="h-3.5 w-3.5" />
      {done}/{subs.length}
    </span>
  );
};

const STAGE_DOT: Record<string, string> = {
  assigned: 'bg-[#97A0AF]',
  in_progress: 'bg-[color:var(--ac-main,#0052CC)]',
  in_qa: 'bg-[#FF8B00]',
  hold: 'bg-[#FF991F]',
  requested: 'bg-[#6554C0]',
  completed: 'bg-[#36B37E]',
};

/**
 * A Jira card: summary on top, then issue type, key, priority and the assignee.
 * Sub-tasks sit under the card in a collapsible list that scrolls when there are many.
 */
const BoardCard: React.FC<{
  task: ProjectTaskItem;
  subs: ProjectTaskItem[];
  draggable: boolean;
  /** Why this user cannot move the card; shown when they try to drag it. */
  lockedReason?: string;
  overlay?: boolean;
  selected?: boolean;
  cardFields?: BoardCardField[];
  onOpen: (id: number) => void;
  onOpenEpic?: (epicId: number) => void;
  onBlocked?: (message: string) => void;
}> = ({ task, subs, draggable, lockedReason, overlay = false, selected = false, cardFields = DEFAULT_BOARD_CARD_FIELDS, onOpen, onOpenEpic, onBlocked }) => {
  const fieldSet = new Set(cardFields);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.task_id, disabled: !draggable || overlay });
  const [showSubs, setShowSubs] = useState(false);
  const press = useRef<{ x: number; y: number } | null>(null);
  const done = task.stage === 'completed';
  const doneSubs = subs.filter((s) => s.stage === 'completed').length;

  // A card the user may not move: if they try to drag it, say why instead of doing nothing
  const blocked =
    !draggable && !overlay && lockedReason
      ? {
          onPointerDown: (e: React.PointerEvent) => { press.current = { x: e.clientX, y: e.clientY }; },
          onPointerMove: (e: React.PointerEvent) => {
            if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 8) {
              press.current = null;
              onBlocked?.(lockedReason);
            }
          },
          onPointerUp: () => { press.current = null; },
          onPointerLeave: () => { press.current = null; },
        }
      : {};

  // Said on hover; a locked card looks like any other, as in Jira
  const blockedHint = !draggable && !overlay && !done ? lockedReason : undefined;

  return (
    <div
      ref={setNodeRef}
      {...(draggable && !overlay ? { ...attributes, ...listeners } : {})}
      {...blocked}
      data-shortcut-task-id={overlay ? undefined : task.task_id}
      aria-selected={overlay ? undefined : selected}
      title={blockedHint}
      role="button"
      tabIndex={0}
      onClick={() => !overlay && onOpen(task.task_id)}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen(task.task_id); }}
      className={`rounded-[3px] bg-white p-3 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[color:var(--ac-400,#4C9AFF)] ${JIRA.card} ${
        selected ? 'ring-2 ring-[#0052CC] !bg-[#F0F6FF]' : ''
      } ${draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'} ${
        overlay ? 'rotate-2 shadow-xl' : isDragging ? 'opacity-40' : 'hover:bg-[#F4F5F7]'
      }`}
    >
      <p className={`text-[14px] leading-5 ${JIRA.text}`}>{task.title}</p>
      {( (fieldSet.has('epic') && task.epic_name) || (fieldSet.has('fix_version') && task.fix_version_name) || (fieldSet.has('components') && task.components && task.components.length > 0) || (fieldSet.has('labels') && task.labels && task.labels.length > 0) ) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {fieldSet.has('epic') && task.epic_name && (
            <EpicChip
              epicKey={task.epic_key}
              name={task.epic_name}
              color={task.epic_color}
              compact
              solid
              onClick={task.epic_id != null && onOpenEpic ? () => onOpenEpic(task.epic_id!) : undefined}
            />
          )}
          {fieldSet.has('fix_version') && task.fix_version_name && (
            <span className="inline-flex items-center gap-1 rounded-[3px] bg-[color:var(--ac-50,#DEEBFF)] px-1.5 py-0.5 text-[10px] font-semibold text-[color:var(--ac-dark,#0747A6)]">
              <Package className="h-2.5 w-2.5" />
              {task.fix_version_name}
            </span>
          )}
          {fieldSet.has('components') && task.components && task.components.length > 0 && task.components.slice(0, 2).map((c) => (
            <span
              key={c.component_id}
              className="inline-flex items-center gap-1 rounded-[3px] bg-[#EAE6FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#403294]"
            >
              <Layers className="h-2.5 w-2.5" />
              {c.name}
            </span>
          ))}
          {fieldSet.has('labels') && task.labels && task.labels.length > 0 && (
            <TaskLabelChips labels={task.labels} max={2} />
          )}
        </div>
      )}
      {((fieldSet.has('due_date') && task.due_date) || task.qa_assignee_name || task.review_note) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          {fieldSet.has('due_date') && <DueChip task={task} />}
          {task.review_note && (task.stage === 'assigned' || task.stage === 'in_progress') && (
            <span title={`Returned for rework: ${task.review_note}`} className="inline-flex items-center gap-1 rounded-md bg-[#FFEBE6] px-1.5 py-px text-[12px] font-semibold text-[#BF2600]">
              Rework
            </span>
          )}
          {task.qa_assignee_name && (
            <span title={`QA: ${task.qa_assignee_name}`} className={`inline-flex max-w-[140px] items-center gap-1 truncate rounded-md px-1.5 py-px text-[12px] font-medium ${task.stage === 'in_qa' ? 'bg-[#FFE2BD] text-[#974F0C]' : 'bg-slate-100 text-slate-600'}`}>
              QA · {task.qa_assignee_name.split(' ')[0]}
            </span>
          )}
        </div>
      )}

      {subs.length > 0 && (
        <div className="mt-2" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            aria-expanded={showSubs}
            onClick={() => setShowSubs((v) => !v)}
            className="flex w-full cursor-pointer items-center gap-1.5 rounded-[3px] px-1 py-1 text-[12px] font-medium text-[#5E6C84] transition hover:bg-[rgba(9,30,66,0.06)]"
          >
            {showSubs ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            <GitBranch className="h-3.5 w-3.5" />
            {doneSubs}/{subs.length} sub-tasks
            <span className="ml-auto h-1 w-12 overflow-hidden rounded-full bg-[#DFE1E6]">
              <span className="block h-full rounded-full bg-[#36B37E]" style={{ width: `${(doneSubs / subs.length) * 100}%` }} />
            </span>
          </button>
          {showSubs && (
            <ul className="mt-1 max-h-44 space-y-0.5 overflow-y-auto border-t border-[#DFE1E6] pt-1.5">
              {subs.map((s) => (
                <li key={s.task_id}>
                  <button
                    type="button"
                    onClick={() => onOpen(s.task_id)}
                    title={`${s.task_code} · ${COLUMNS.find((c) => c.stage === s.stage)?.label ?? s.stage}`}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-[3px] px-1 py-1 text-left transition hover:bg-[rgba(9,30,66,0.06)]"
                  >
                    <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${STAGE_DOT[s.stage ?? 'assigned'] ?? STAGE_DOT.assigned}`} />
                    <span className="shrink-0 text-[11px] text-[#5E6C84]">{s.task_code}</span>
                    <span className={`min-w-0 flex-1 truncate text-[12px] ${s.stage === 'completed' ? 'text-[#5E6C84] line-through' : 'text-[#172B4D]'}`}>{s.title}</span>
                    {s.assignees?.[0] && <Avatar person={s.assignees[0]} size={16} ring={false} />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <IssueTypeIcon
            code={task.issue_type_code}
            label={task.issue_type_label}
            parentTaskId={task.parent_task_id}
          />
          <span className={`truncate text-[12px] font-semibold ${done ? 'text-[#5E6C84] line-through' : 'text-[#5E6C84]'}`}>{task.task_code}</span>
          {done && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#36B37E]" />}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {fieldSet.has('story_points') && <StoryPointsBadge points={task.story_points} />}
          {(task.attachment_count ?? 0) > 0 && (
            <span
              title={`${task.attachment_count} attachment(s)`}
              className="inline-flex items-center gap-0.5 rounded bg-[#F4F5F7] px-1.5 py-0.5 text-[11px] font-medium text-[#5E6C84]"
            >
              <Paperclip className="h-3 w-3" />
              {task.attachment_count}
            </span>
          )}
          <BlockedBadge isBlocked={task.is_blocked} blockedByCodes={task.blocked_by_codes} />
          {fieldSet.has('priority') && <PriorityIcon priority={task.priority} />}
          {fieldSet.has('assignee') && <Avatars people={task.assignees ?? []} max={1} />}
        </div>
      </div>
    </div>
  );
};

/**
 * One board column, the way Jira draws it. A column with nothing in it folds into a slim strip (click to open),
 * so the columns that hold work get the room; while a card is being dragged every column opens as a drop target.
 */
const BoardColumn: React.FC<{
  col: (typeof COLUMNS)[number];
  droppableId?: string;
  count: number;
  wipLimit?: number | null;
  collapsed: boolean;
  onToggle: () => void;
  /** Shows "Create issue" at the foot of the column, for whoever may create one. */
  onCreate?: () => void;
  children: React.ReactNode;
}> = ({ col, droppableId, count, wipLimit, collapsed, onToggle, onCreate, children }) => {
  const { setNodeRef, isOver } = useDroppable({ id: droppableId ?? `col:${col.stage}` });
  const dot = STAGE_DOT[col.stage] ?? STAGE_DOT.assigned;
  const wipExceeded = isWipExceeded(count, wipLimit);

  if (collapsed) {
    return (
      <section
        ref={setNodeRef}
        aria-label={`${col.label} (collapsed)`}
        className={`flex w-10 shrink-0 snap-start self-stretch flex-col rounded-[6px] transition-colors ${isOver ? 'bg-[color:var(--ac-50,#DEEBFF)] ring-2 ring-inset ring-[color:var(--ac-400,#4C9AFF)]' : 'bg-[#F7F8F9] hover:bg-[#EBECF0]'}`}
      >
        <button type="button" onClick={onToggle} aria-label={`Expand ${col.label}`} className="flex h-full min-h-[240px] w-full cursor-pointer flex-col items-center gap-2 rounded-[6px] px-1 py-3 text-[#5E6C84] hover:text-[#172B4D]">
          <ChevronRight className="h-4 w-4" />
          <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${dot}`} />
          <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-white px-1 text-[11px] font-semibold text-slate-600 shadow-[inset_0_0_0_1px_rgb(226,232,240)]">{count}</span>
          <span className="mt-1 whitespace-nowrap text-[12px] font-bold uppercase tracking-wide [text-orientation:mixed] [writing-mode:vertical-rl]">{col.label}</span>
        </button>
      </section>
    );
  }

  return (
    <section
      ref={setNodeRef}
      aria-label={col.label}
      className={`group/col flex h-[calc(100dvh-15rem)] min-h-[320px] w-[78vw] max-w-[380px] shrink-0 snap-start flex-col rounded-[6px] transition-colors sm:w-auto sm:min-w-[232px] sm:flex-1 sm:basis-0 ${isOver ? 'bg-[color:var(--ac-50,#DEEBFF)] ring-2 ring-inset ring-[color:var(--ac-400,#4C9AFF)]' : JIRA.column}`}
    >
      <header
        data-testid={`board-col-header-${col.stage}`}
        className={`flex h-11 shrink-0 items-center gap-2 rounded-t-[6px] px-3 transition-colors ${wipExceeded ? 'bg-[#FFEBE6]' : ''}`}
      >
        <h4 className={`min-w-0 truncate text-[12px] font-semibold uppercase tracking-[0.02em] ${wipExceeded ? 'text-[#BF2600]' : 'text-[#5E6C84]'}`}>{col.label}</h4>
        {col.stage === 'completed' && <Check aria-hidden className="h-4 w-4 shrink-0 text-[#00875A]" strokeWidth={2.5} />}
        <span
          data-testid={`board-col-count-${col.stage}`}
          className={`shrink-0 text-[12px] font-semibold ${wipExceeded ? 'rounded-full border border-[#FF8F73] bg-white px-1.5 text-[#BF2600]' : 'text-[#5E6C84]'}`}
        >
          {wipLimit != null && wipLimit > 0 ? `${count} / ${wipLimit}` : count}
        </span>
        <button type="button" onClick={onToggle} title={`Collapse ${col.label}`} aria-label={`Collapse ${col.label}`} className="ml-auto flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[3px] text-[#5E6C84] transition-opacity hover:bg-[rgba(9,30,66,0.08)] focus-visible:opacity-100 group-hover/col:opacity-100 [@media(pointer:fine)]:opacity-0">
          <ChevronLeft className="h-4 w-4" />
        </button>
      </header>
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-2 pb-2 pt-px [scrollbar-width:thin]">
        {children}
        {count === 0 && <p className="py-6 text-center text-[12px] text-[#5E6C84]">{isOver ? 'Drop here' : 'No issues'}</p>}
        {onCreate && (
          <button type="button" onClick={onCreate} className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-[3px] px-2 text-[14px] font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.06)]">
            <Plus className="h-4 w-4" /> Create issue
          </button>
        )}
      </div>
    </section>
  );
};

/* ───────────────────────── Swimlanes (Jira board layout) ───────────────────────── */

const SWIMLANE_COL_MIN = 240;
const SWIMLANE_GAP = 8;
/** Every swimlane row and the header row share this grid, so the columns always line up. */
const SWIMLANE_GRID: React.CSSProperties = {
  gridTemplateColumns: `repeat(${COLUMNS.length}, minmax(${u(SWIMLANE_COL_MIN)}, 1fr))`,
  columnGap: u(SWIMLANE_GAP),
};
const SWIMLANE_MIN_WIDTH = COLUMNS.length * SWIMLANE_COL_MIN + (COLUMNS.length - 1) * SWIMLANE_GAP;

/** One lane × column cell: a drop target with no header of its own (the column header lives once, at the top). */
const SwimlaneCell: React.FC<{ droppableId: string; label: string; empty: boolean; children: React.ReactNode }> = ({
  droppableId,
  label,
  empty,
  children,
}) => {
  const { setNodeRef, isOver } = useDroppable({ id: droppableId });
  return (
    <div
      ref={setNodeRef}
      aria-label={label}
      data-testid={`swimlane-cell-${droppableId}`}
      className={`min-h-[88px] space-y-2 rounded-[3px] p-1.5 transition-colors ${
        isOver ? 'bg-[color:var(--ac-50,#DEEBFF)] ring-2 ring-inset ring-[color:var(--ac-400,#4C9AFF)]' : 'bg-[#F7F8F9]'
      }`}
    >
      {children}
      {empty && isOver && (
        <div className="flex h-16 items-center justify-center text-[12px] text-[#5E6C84]">Drop here</div>
      )}
    </div>
  );
};

/** Lane header: chevron, the lane's avatar / epic colour / priority icon, its name and its issue count. */
const SwimlaneHeader: React.FC<{
  lane: SwimlaneGroup;
  collapsed: boolean;
  onToggle: () => void;
  className?: string;
}> = ({ lane, collapsed, onToggle, className = '' }) => {
  const n = lane.tasks.length;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!collapsed}
      data-testid={`swimlane-toggle-${lane.key}`}
      className={`flex cursor-pointer items-center gap-2 rounded-[3px] px-1.5 py-1.5 text-left text-[14px] font-semibold text-[#172B4D] hover:bg-[rgba(9,30,66,0.08)] ${className}`}
    >
      {collapsed ? <ChevronRight className="h-4 w-4 shrink-0 text-[#5E6C84]" /> : <ChevronDown className="h-4 w-4 shrink-0 text-[#5E6C84]" />}
      {lane.person ? (
        <JiraAvatar name={lane.person.name} id={lane.person.emp_id} src={lane.person.profile_picture} size={20} />
      ) : lane.key === 'unassigned' ? (
        <span aria-hidden className="flex h-5 w-5 items-center justify-center rounded-full bg-[#DFE1E6] text-[10px] text-[#5E6C84]">?</span>
      ) : lane.priority ? (
        <PriorityIcon priority={lane.priority} />
      ) : lane.color ? (
        <span aria-hidden className="h-3 w-3 shrink-0 rounded-[2px]" style={{ backgroundColor: lane.color }} />
      ) : null}
      <span className="truncate">{lane.label}</span>
      <span className="shrink-0 text-[12px] font-normal text-[#5E6C84]">
        ({n} {n === 1 ? 'issue' : 'issues'})
      </span>
    </button>
  );
};

/** Sortable row wrapper for top-level Backlog/Sprint items: supports both vertical rank reorder and cross-sprint drops. */
const SortableBacklogRow: React.FC<{
  id: number;
  disabled?: boolean;
  children: (opts: {
    dragAttributes: React.HTMLAttributes<HTMLButtonElement>;
    dragListeners: Record<string, any> | undefined;
    isDragging: boolean;
  }) => React.ReactNode;
}> = ({ id, disabled, children }) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
    isOver,
  } = useSortable({ id, disabled });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group/row border-b border-[#DFE1E6] last:border-b-0 ${
        isDragging ? 'relative z-10 bg-[#DEEBFF]/50 opacity-50' : ''
      } ${isOver && !isDragging ? 'border-t-2 border-t-[color:var(--ac-main,#0052CC)]' : ''}`}
    >
      {children({
        dragAttributes: attributes as unknown as React.HTMLAttributes<HTMLButtonElement>,
        dragListeners: listeners,
        isDragging,
      })}
    </div>
  );
};

/** A sprint or backlog panel that issues can be dropped on. */
const DropGroup: React.FC<{ id: string; disabled?: boolean; children: React.ReactNode }> = ({ id, disabled, children }) => {
  const { setNodeRef, isOver } = useDroppable({ id: `sprint:${id}`, disabled });
  return (
    <section ref={setNodeRef} className={`rounded-[3px] p-1.5 transition-colors ${isOver && !disabled ? 'bg-[color:var(--ac-50,#DEEBFF)] outline outline-2 outline-[color:var(--ac-400,#4C9AFF)]' : 'bg-[#F4F5F7]'}`}>
      {children}
    </section>
  );
};

/** Asks where the unfinished tasks of a sprint should go before it is closed. */
const CompleteSprintModal: React.FC<{
  sprint: SprintItem;
  unfinished: number;
  done: number;
  targets: SprintItem[];
  onClose: () => void;
  onConfirm: (moveTo: number | null) => Promise<void>;
}> = ({ sprint, unfinished, done, targets, onClose, onConfirm }) => {
  const [moveTo, setMoveTo] = useState<string>('backlog');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm(moveTo === 'backlog' ? null : Number(moveTo));
      onClose();
    } catch (err) {
      const e = err as { detail?: string; message?: string } | null;
      setError(e?.detail || e?.message || 'Failed to complete the sprint');
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-[rgba(9,30,66,0.54)] sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Complete sprint">
      <div className="w-full max-w-[480px] rounded-t-[3px] bg-white shadow-[0_8px_16px_-4px_rgba(9,30,66,0.25),0_0_1px_rgba(9,30,66,0.31)] sm:rounded-[3px]">
        <div className="flex items-start justify-between gap-3 px-6 pb-2 pt-5">
          <h3 className={`text-[20px] font-medium ${JIRA.text}`}>Complete {sprint.sprint_name}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="cursor-pointer rounded-[3px] p-1 text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3 px-6 pb-4 text-[14px] text-[#172B4D]">
          {error && <p role="alert" className="rounded-[3px] bg-[#FFEBE6] px-3 py-2 text-[13px] text-[#BF2600]">{error}</p>}
          <p>
            This sprint contains <b>{done} completed</b> issue{done === 1 ? '' : 's'} and <b>{unfinished} open</b> issue{unfinished === 1 ? '' : 's'}.
          </p>
          {unfinished > 0 ? (
            <div>
              <p className="mb-1.5 text-[12px] font-semibold uppercase text-[#5E6C84]">Move open issues to</p>
              <div className="space-y-1">
                {[{ id: 'backlog', name: 'Backlog' }, ...targets.map((t) => ({ id: String(t.sprint_id), name: t.sprint_name }))].map((o) => (
                  <label key={o.id} className={`flex cursor-pointer items-center gap-2.5 rounded-[3px] border-2 px-3 py-2 text-[14px] transition ${moveTo === o.id ? 'border-[color:var(--ac-400,#4C9AFF)] bg-[color:var(--ac-50,#DEEBFF)]' : 'border-[#DFE1E6] hover:bg-[#F4F5F7]'}`}>
                    <input type="radio" name="move-to" value={o.id} checked={moveTo === o.id} onChange={() => setMoveTo(o.id)} className="accent-[color:var(--ac-main,#0052CC)]" />
                    {o.name}
                  </label>
                ))}
              </div>
            </div>
          ) : (
            <p className="flex items-center gap-2 text-[#006644]"><CheckCircle2 className="h-4 w-4" /> Every issue in this sprint is done.</p>
          )}
        </div>
        <div className="flex justify-end gap-2 px-6 pb-5">
          <button type="button" onClick={onClose} className="h-8 cursor-pointer rounded-[3px] px-3 text-[14px] font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]">Cancel</button>
          <button type="button" disabled={busy} onClick={submit} className={BTN_PRIMARY}>
            {busy && <Spinner className="h-3.5 w-3.5" />} Complete sprint
          </button>
        </div>
      </div>
    </div>
  );
};

/* ─────────────────────────────── Component ─────────────────────────────── */

export interface ProjectSprintBoardProps {
  projectId?: number;
  tasks: ProjectTaskItem[];
  sprints: SprintItem[];
  backlogSummary?: ProjectBacklogSummary | null;
  members: Array<{ employee_id: number; name: string; profile_picture?: string | null }>;
  projectLabels?: TaskLabel[];
  canManageLabels?: boolean;
  onLabelsChanged?: () => void;
  canManage: boolean;
  isAdmin: boolean;
  /** Approvers (the admin, or the project manager) approve or send back work that is In Review, and may pass QA. Defaults to isAdmin. */
  canApprove?: boolean;
  currentEmpId?: number;
  /** Board or Backlog, picked in the project menu. */
  view: 'board' | 'list';
  /** 'all' or a sprint id as text. */
  sprintFilter: string;
  onSprintFilter: (value: string) => void;
  /** 'all' or an employee id as text. */
  assigneeFilter: string;
  onAssigneeFilter: (value: string) => void;
  /** Opens the project's reports from the Insights panel. */
  onOpenReports?: () => void;
  onOpenTask: (taskId: number) => void;
  /** Opens Create Task; a sprint id pre-selects that sprint, null means the backlog. */
  onAddTask: (sprintId?: number | null, initialTitle?: string) => void;
  onAddSprint: () => void;
  onMoveStage: (taskId: number, stage: TaskStage, note?: string, holdReason?: string) => void | Promise<void>;
  onStartSprint: (sprintId: number, overrides?: StartSprintPayload) => Promise<void>;
  onCompleteSprint: (sprintId: number, moveToSprintId: number | null) => Promise<void>;
  onMoveToSprint: (taskId: number, sprintId: number | null) => Promise<void>;
  onRankTask?: (payload: RankProjectTaskPayload) => Promise<void>;
}

export const ProjectSprintBoard: React.FC<ProjectSprintBoardProps> = ({
  projectId,
  tasks,
  sprints,
  backlogSummary,
  members = [],
  projectLabels = [],
  canManageLabels,
  onLabelsChanged,
  canManage,
  isAdmin,
  canApprove: canApproveProp,
  currentEmpId,
  view,
  sprintFilter,
  onSprintFilter,
  assigneeFilter,
  onAssigneeFilter,
  onOpenReports,
  onOpenTask,
  onAddTask,
  onAddSprint,
  onMoveStage,
  onStartSprint,
  onCompleteSprint,
  onMoveToSprint,
  onRankTask,
}) => {
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [labelFilter, setLabelFilter] = useState<string>('all');
  const [issueTypeFilter, setIssueTypeFilter] = useState<string>('all');
  const [epicFilter, setEpicFilter] = useState<string>('all');
  const [versionFilter, setVersionFilter] = useState<string>('all');
  const [componentFilter, setComponentFilter] = useState<string>('all');
  const [epicsPanelOpen, setEpicsPanelOpen] = useState(true);
  const [mobileEpicsOpen, setMobileEpicsOpen] = useState(false);
  const [createEpicOpen, setCreateEpicOpen] = useState(false);
  const [editingEpic, setEditingEpic] = useState<ProjectEpicItem | null>(null);
  const [detailEpicId, setDetailEpicId] = useState<number | null>(null);
  const [blockedOnly, setBlockedOnly] = useState(false);
  const [labelsModalOpen, setLabelsModalOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const cfFilters = useMemo(
    () => decodeCustomFieldFiltersFromUrl(searchParams.get('cf')),
    [searchParams],
  );
  const setCfFilters = (next: CustomFieldFilterValue[]) => {
    const sp = new URLSearchParams(searchParams);
    const encoded = encodeCustomFieldFiltersToUrl(next);
    if (encoded) sp.set('cf', encoded);
    else sp.delete('cf');
    setSearchParams(sp, { replace: true });
  };

  const { data: projectCustomFields = [] } = useQuery({
    queryKey: ['project-custom-fields', projectId, 'active'],
    queryFn: () => fetchProjectCustomFields(projectId!, false),
    enabled: projectId != null,
    staleTime: 30_000,
  });
  const hasRequiredCustomFields = projectCustomFields.some((f) => f.is_required);

  const cfQueryKey = encodeCustomFieldFiltersToUrl(cfFilters);
  const { data: cfMatchedIds } = useQuery({
    queryKey: ['project-cf-filter-ids', projectId, cfQueryKey],
    queryFn: async () => {
      // The search API pages at 100 rows, so walk every page or matches past
      // the first page would vanish from the board.
      const ids = new Set<number>();
      for (let page = 1; page <= 20; page += 1) {
        const qs = new URLSearchParams({
          project_id: String(projectId!),
          page_size: '100',
          page: String(page),
          cf: cfQueryKey!,
        });
        const res = await customFetch<{ items?: Array<{ task_id: number }>; total_pages?: number }>(
          `/api/v1/issues?${qs.toString()}`,
        );
        const body = (res as any)?.items ? res : (res as any)?.data ?? {};
        const items: Array<{ task_id: number }> = body.items ?? [];
        items.forEach((x) => ids.add(x.task_id));
        if (items.length === 0 || page >= Number(body.total_pages ?? 1)) break;
      }
      return ids;
    },
    enabled: projectId != null && Boolean(cfQueryKey),
  });

  useEffect(() => {
    const onNav = (e: Event) => {
      const dir = (e as CustomEvent<{ direction?: 1 | -1 }>).detail?.direction ?? 1;
      // Only cards and rows on screen: a hidden view (another tab, a collapsed sprint) must not take the selection
      const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-shortcut-task-id]')).filter((n) => n.getClientRects().length > 0);
      if (nodes.length === 0) return;
      const ids = nodes
        .map((n) => Number(n.getAttribute('data-shortcut-task-id')))
        .filter((n) => Number.isFinite(n));
      if (ids.length === 0) return;
      const idx = ids.indexOf(selectedTaskId ?? -1);
      const nextIdx =
        idx === -1
          ? dir > 0
            ? 0
            : ids.length - 1
          : Math.max(0, Math.min(ids.length - 1, idx + dir));
      const nextId = ids[nextIdx] ?? null;
      setSelectedTaskId(nextId);
      if (nextId != null) {
        requestAnimationFrame(() => {
          document
            .querySelector<HTMLElement>(`[data-shortcut-task-id="${nextId}"]`)
            ?.scrollIntoView({ block: 'nearest' });
        });
      }
    };
    const onOpen = () => {
      if (selectedTaskId != null) onOpenTask(selectedTaskId);
    };
    const onAssignMe = async () => {
      if (document.querySelector('[data-issue-view="true"]')) return;
      if (selectedTaskId == null) return;
      if (!(isAdmin || canManage)) {
        window.dispatchEvent(
          new CustomEvent('vernoxy:toast', {
            detail: { message: 'Only Admin or the project manager can assign this issue.', tone: 'error' },
          }),
        );
        return;
      }
      if (!currentEmpId) return;
      try {
        await customFetch(`/api/v1/admin/tasks/${selectedTaskId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assignee_ids: [currentEmpId] }),
        });
        window.dispatchEvent(
          new CustomEvent('vernoxy:toast', {
            detail: { message: 'Assigned selected issue to you.', tone: 'info' },
          }),
        );
        void queryClient.invalidateQueries({ queryKey: ['project-tasks', projectId] });
      } catch {
        window.dispatchEvent(
          new CustomEvent('vernoxy:toast', {
            detail: { message: 'Could not assign this issue to you.', tone: 'error' },
          }),
        );
      }
    };
    window.addEventListener('vernoxy:shortcut-nav', onNav);
    window.addEventListener('vernoxy:shortcut-open', onOpen);
    window.addEventListener('vernoxy:shortcut-assign-me', onAssignMe);
    return () => {
      window.removeEventListener('vernoxy:shortcut-nav', onNav);
      window.removeEventListener('vernoxy:shortcut-open', onOpen);
      window.removeEventListener('vernoxy:shortcut-assign-me', onAssignMe);
    };
  }, [selectedTaskId, isAdmin, canManage, currentEmpId, onOpenTask, projectId, queryClient]);
  const [boardSettingsOpen, setBoardSettingsOpen] = useState(false);
  const [activeQuickFilterIds, setActiveQuickFilterIds] = useState<string[]>([]);
  const [collapsedSwimlanes, setCollapsedSwimlanes] = useState<Record<string, boolean>>({});

  const { data: boardSettings } = useQuery({
    queryKey: ['project-board-settings', projectId],
    queryFn: () => fetchBoardSettings(projectId!),
    enabled: projectId != null,
  });
  /** "Group by" picked here is for this visit only; the board's own setting is what everyone starts with. */
  const [groupBy, setGroupBy] = useState<BoardSwimlane | null>(null);
  const activeSwimlane = groupBy ?? boardSettings?.swimlane ?? 'none';
  const [insightsOpen, setInsightsOpen] = useState(false);
  const closeInsights = useCallback(() => setInsightsOpen(false), []);
  useEffect(() => setGroupBy(null), [boardSettings?.swimlane]);
  const [moreOpen, setMoreOpen] = useState(false);
  const [phoneFilters, setPhoneFilters] = useState(false);
  /** A picked quick filter keeps its row open, so nothing narrows the board unseen. */
  const rowTwoActive =
    blockedOnly || labelFilter !== 'all' || versionFilter !== 'all' || componentFilter !== 'all' || activeQuickFilterIds.length > 0 || Boolean(currentEmpId && assigneeFilter === String(currentEmpId));
  const showMore = moreOpen || rowTwoActive;
  const activeCardFields = boardSettings?.card_fields?.length
    ? boardSettings.card_fields
    : DEFAULT_BOARD_CARD_FIELDS;
  const activeWipLimits = boardSettings?.wip_limits ?? {};
  const customQuickFilters = boardSettings?.quick_filters ?? [];

  const { data: projectEpics = [] } = useQuery({
    queryKey: ['project-epics', projectId],
    queryFn: () => fetchProjectEpics(projectId!),
    enabled: projectId != null,
    staleTime: 30_000,
  });
  const { data: projectVersions = [] } = useQuery({
    queryKey: ['project-versions', projectId],
    queryFn: () => fetchProjectVersions(projectId!),
    enabled: projectId != null,
    staleTime: 30_000,
  });
  const { data: projectComponents = [] } = useQuery({
    queryKey: ['project-components', projectId],
    queryFn: () => fetchProjectComponents(projectId!),
    enabled: projectId != null,
    staleTime: 30_000,
  });

  const invalidateEpicCaches = () => {
    if (projectId == null) return;
    queryClient.invalidateQueries({ queryKey: ['project-epics', projectId] });
    queryClient.invalidateQueries({ queryKey: ['project', projectId] });
    queryClient.invalidateQueries({ queryKey: ['tasks'] });
    onLabelsChanged?.();
  };
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [allSubs, setAllSubs] = useState<Set<number>>(new Set());
  const [dragId, setDragId] = useState<number | null>(null);
  /** Columns the user folded by hand; every column starts open, like Jira. */
  const [colOpen, setColOpen] = useState<Record<string, boolean>>({});
  const [holdTaskId, setHoldTaskId] = useState<number | null>(null);
  const [sendBackTaskId, setSendBackTaskId] = useState<number | null>(null);
  const [startingSprintId, setStartingSprintId] = useState<number | null>(null);
  const [completing, setCompleting] = useState(false);
  const [sprintBusy, setSprintBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [lastAnchorId, setLastAnchorId] = useState<number | null>(null);
  const [bulkModalMode, setBulkModalMode] = useState<'update' | 'delete' | null>(null);
  const [bulkModalTaskIds, setBulkModalTaskIds] = useState<number[]>([]);
  const [optimisticOrder, setOptimisticOrder] = useState<Record<string, number[]> | null>(null);
  const [optimisticSprints, setOptimisticSprints] = useState<Record<number, number | null> | null>(null);

  useEffect(() => {
    setOptimisticOrder(null);
    setOptimisticSprints(null);
  }, [tasks]);

  const effectiveTasks = useMemo(() => {
    if (!optimisticSprints) return tasks;
    return tasks.map((t) => {
      if (t.task_id in optimisticSprints) {
        return { ...t, sprint_id: optimisticSprints[t.task_id] };
      }
      if (t.parent_task_id != null && t.parent_task_id in optimisticSprints) {
        return { ...t, sprint_id: optimisticSprints[t.parent_task_id] };
      }
      return t;
    });
  }, [tasks, optimisticSprints]);

  const sprint = sprints.find((s) => String(s.sprint_id) === sprintFilter) ?? null;
  const activeSprint = sprints.find((s) => s.status === 'active') ?? null;

  const assigneeOptions = useMemo(() => buildAssigneeOptions(effectiveTasks, members), [effectiveTasks, members]);

  /** Everyone who has work in this project. */
  const people = useMemo(() => {
    const map = new Map<number, Assignee>();
    effectiveTasks.forEach((t) => t.assignees?.forEach((a) => map.set(a.emp_id, a)));
    return [...map.values()];
  }, [effectiveTasks]);

  /** Tasks after the sprint / assignee / label / issue type / search filters. */
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const byCore = effectiveTasks.filter((t) => {
      if (sprintFilter !== 'all' && String(t.sprint_id) !== sprintFilter) return false;
      if (assigneeFilter !== 'all' && !t.assignees?.some((a) => String(a.emp_id) === assigneeFilter)) return false;
      if (issueTypeFilter !== 'all') {
        const effectiveCode = t.parent_task_id != null ? 'subtask' : (t.issue_type_code || 'task');
        if (effectiveCode !== issueTypeFilter) return false;
      }
      if (versionFilter !== 'all' && String(t.fix_version_id ?? '') !== versionFilter) return false;
      if (componentFilter !== 'all' && !t.components?.some((c) => String(c.component_id) === componentFilter)) return false;
      if (q && !`${t.task_code ?? ''} ${t.title}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const byLabel = filterTasksByLabelId(byCore, labelFilter);
    const byEpic = filterTasksByEpicId(byLabel, epicFilter);
    const byBlocked = filterBlockedTasks(byEpic, blockedOnly);
    const byCf =
      cfFilters.length > 0 && cfMatchedIds
        ? byBlocked.filter((t) => cfMatchedIds.has(t.task_id))
        : byBlocked;
    if (activeQuickFilterIds.length === 0) return byCf;
    const selectedFilters = customQuickFilters.filter((qf) => activeQuickFilterIds.includes(qf.id));
    if (selectedFilters.length === 0) return byCf;
    return byCf.filter((t) => selectedFilters.every((qf) => matchesQuickFilter(t, qf.criteria)));
  }, [effectiveTasks, sprintFilter, assigneeFilter, issueTypeFilter, labelFilter, epicFilter, versionFilter, componentFilter, blockedOnly, search, activeQuickFilterIds, customQuickFilters, cfFilters, cfMatchedIds]);

  /** Sub-tasks grouped under their parent; a sub-task whose parent is hidden is shown as a normal task. */
  const { topLevel, subsOf } = useMemo(() => {
    const ids = new Set(visible.map((t) => t.task_id));
    const subs = new Map<number, ProjectTaskItem[]>();
    const top: ProjectTaskItem[] = [];
    visible.forEach((t) => {
      if (t.parent_task_id && ids.has(t.parent_task_id)) {
        subs.set(t.parent_task_id, [...(subs.get(t.parent_task_id) ?? []), t]);
      } else top.push(t);
    });
    return { topLevel: sortTasksByRank(top), subsOf: subs };
  }, [visible]);

  const hasFilters = sprintFilter !== 'all' || assigneeFilter !== 'all' || issueTypeFilter !== 'all' || epicFilter !== 'all' || versionFilter !== 'all' || componentFilter !== 'all' || labelFilter !== 'all' || blockedOnly || search !== '' || activeQuickFilterIds.length > 0 || cfFilters.length > 0;
  const hasContentFilters = assigneeFilter !== 'all' || issueTypeFilter !== 'all' || epicFilter !== 'all' || versionFilter !== 'all' || componentFilter !== 'all' || labelFilter !== 'all' || blockedOnly || search !== '' || activeQuickFilterIds.length > 0 || cfFilters.length > 0;

  const sprintPointsSummary = useMemo(() => {
    if (!sprint) return null;
    if (!hasContentFilters && sprint.points_total !== undefined) {
      return {
        todo: sprint.points_todo ?? 0,
        in_progress: sprint.points_in_progress ?? 0,
        done: sprint.points_done ?? 0,
        total: sprint.points_total ?? 0,
      };
    }
    return computeStoryPointsSummary(visible.filter((t) => t.sprint_id === sprint.sprint_id));
  }, [sprint, hasContentFilters, visible]);

  const sprintInfo = useMemo(() => {
    if (!sprint) return null;
    const inSprint = tasks.filter((t) => t.sprint_id === sprint.sprint_id);
    const done = inSprint.filter((t) => t.stage === 'completed').length;
    const total = inSprint.length;
    const end = new Date(`${sprint.end_date.slice(0, 10)}T23:59:59`);
    const daysLeft = Math.ceil((end.getTime() - Date.now()) / 86_400_000);
    return { done, total, unfinished: total - done, pct: total ? Math.round((done / total) * 100) : 0, daysLeft };
  }, [sprint, tasks]);

  const fmt = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

  /* ───── Drag and drop, with the same rules as the Task board ───── */

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
  );

  const collision: CollisionDetection = (args) => {
    const hits = pointerWithin(args);
    return hits.length ? hits : closestCorners(args);
  };

  const approver = canApproveProp ?? isAdmin;

  /**
   * Who may drag a card, by the stage it is in:
   * To Do / In Progress / On Hold: its assignees. In QA: the QA tester, or an approver.
   * In Review: only an approver (admin or project manager). Done: nobody.
   */
  const canDrag = (t: ProjectTaskItem) => {
    if (t.stage === 'completed') return false;
    if (t.stage === 'requested') return approver;
    if (t.stage === 'in_qa') return approver || Boolean(currentEmpId && t.qa_assignee_id === currentEmpId);
    return Boolean(currentEmpId && t.assignees?.some((a) => a.emp_id === currentEmpId));
  };

  /** Why the current user cannot move a card, in words. */
  const lockReason = (t: ProjectTaskItem): string | undefined => {
    if (t.stage === 'completed') return 'Done issues cannot be moved';
    if (canDrag(t)) return undefined;
    if (t.stage === 'requested') return 'Only the admin or the project manager can approve or send back this issue';
    if (t.stage === 'in_qa') return t.qa_assignee_name ? `Only ${t.qa_assignee_name} (QA) can move this issue` : 'Only the QA assignee can move this issue';
    const names = (t.assignees ?? []).map((a) => a.name).join(', ');
    return names ? `Only ${names} can move this issue` : 'Only the assignee can move this issue';
  };

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 3500);
  };

  const executeRank = async (
    task: ProjectTaskItem,
    targetGroupKey: string,
    targetSprintId: number | null,
    afterTaskId: number | null,
    beforeTaskId: number | null,
  ) => {
    const currentSprintId = task.sprint_id ?? null;
    const movedSprint = currentSprintId !== targetSprintId;
    if (movedSprint && task.stage === 'completed') {
      flash('Completed issues cannot be moved between sprints or backlog.');
      return;
    }
    const targetGroup = groups.find((g) => g.key === targetGroupKey);
    if (movedSprint && targetGroup?.sprint?.status === 'completed') {
      flash('Issues cannot be moved into a completed sprint.');
      return;
    }

    const nextOrder: Record<string, number[]> = {};
    groups.forEach((g) => {
      if (g.key === targetGroupKey) {
        nextOrder[g.key] = applyOptimisticGroupOrder(
          g.tasks,
          task,
          afterTaskId,
          beforeTaskId,
        ).map((t) => t.task_id);
      } else if (movedSprint) {
        nextOrder[g.key] = g.tasks.filter((t) => t.task_id !== task.task_id).map((t) => t.task_id);
      } else {
        nextOrder[g.key] = g.tasks.map((t) => t.task_id);
      }
    });
    setOptimisticOrder(nextOrder);
    if (movedSprint) {
      setOptimisticSprints({ [task.task_id]: targetSprintId });
    }

    const payload: RankProjectTaskPayload = {
      task_id: task.task_id,
      sprint_id: targetSprintId,
      after_task_id: afterTaskId,
      before_task_id: beforeTaskId,
    };

    try {
      if (onRankTask) {
        await onRankTask(payload);
      } else if (projectId != null) {
        await rankProjectTask(projectId, payload);
        queryClient.invalidateQueries({ queryKey: ['project', projectId] });
      } else if (movedSprint) {
        await onMoveToSprint(task.task_id, targetSprintId);
      }
    } catch (err) {
      setOptimisticOrder(null);
      setOptimisticSprints(null);
      const e = err as { detail?: string; message?: string } | null;
      flash(e?.detail || e?.message || 'Could not reorder issue');
    }
  };

  /** Backlog: drop an issue on another issue (reorder / insert) or on a sprint/backlog container. */
  const handleBacklogDrop = (e: DragEndEvent) => {
    setDragId(null);
    if (!e.over || !canManage) return;
    const activeId = Number(e.active.id);
    const task = effectiveTasks.find((t) => t.task_id === activeId);
    if (!task) return;

    const overRaw = String(e.over.id);
    if (overRaw.startsWith('sprint:')) {
      const target = overRaw.slice('sprint:'.length);
      const targetKey = target === 'backlog' ? 'backlog' : target;
      const targetId = target === 'backlog' ? null : Number(target);
      const targetGroup = groups.find((g) => g.key === targetKey);
      if (!targetGroup) return;
      const { after_task_id, before_task_id } = computeRankDropNeighbors(
        targetGroup.tasks.map((t) => t.task_id),
        activeId,
        targetGroup.tasks.length,
      );
      if ((task.sprint_id ?? null) === targetId && after_task_id === null && before_task_id === null) return;
      if ((task.sprint_id ?? null) === targetId && targetGroup.tasks[targetGroup.tasks.length - 1]?.task_id === activeId) {
        return;
      }
      void executeRank(task, targetKey, targetId, after_task_id, before_task_id);
      return;
    }

    const overId = Number(overRaw);
    if (!Number.isFinite(overId) || overId === activeId) return;
    const targetGroup = groups.find((g) => g.tasks.some((t) => t.task_id === overId));
    if (!targetGroup) return;
    const targetSprintId = targetGroup.sprint ? targetGroup.sprint.sprint_id : null;
    const targetIds = targetGroup.tasks.map((t) => t.task_id);
    const overIdx = targetIds.indexOf(overId);
    if (overIdx === -1) return;

    const { after_task_id, before_task_id } = computeRankDropNeighbors(targetIds, activeId, overIdx);
    void executeRank(task, targetGroup.key, targetSprintId, after_task_id, before_task_id);
  };

  const handleNudgeRank = (
    task: ProjectTaskItem,
    groupKey: string,
    groupTasks: ProjectTaskItem[],
    direction: 'up' | 'down',
  ) => {
    const neighbor = computeNudgeNeighbors(
      groupTasks.map((t) => t.task_id),
      task.task_id,
      direction,
    );
    if (!neighbor) return;
    const targetGroup = groups.find((g) => g.key === groupKey);
    const targetSprintId = targetGroup?.sprint ? targetGroup.sprint.sprint_id : null;
    void executeRank(task, groupKey, targetSprintId, neighbor.after_task_id, neighbor.before_task_id);
  };

  const handleDragEnd = (e: DragEndEvent) => {
    setDragId(null);
    const target = parseDroppableColumnId(
      e.over?.id,
      COLUMNS.map((c) => c.stage),
    );
    const task = tasks.find((t) => t.task_id === Number(e.active.id));
    if (!target || !task || task.stage === target) return;
    if (!COLUMNS.some((c) => c.stage === target)) return;

    if (task.stage === 'completed') return flash('Done issues cannot be moved.');
    if (target === 'hold') return setHoldTaskId(task.task_id);
    if (target === 'in_qa' && !task.qa_assignee_id) return flash('This issue has no QA assignee, so it cannot be sent to QA.');
    if (task.stage === 'in_qa' && target === 'in_progress' && canDrag(task)) return setSendBackTaskId(task.task_id);
    if (task.stage === 'requested' && target === 'in_progress' && approver) return setSendBackTaskId(task.task_id);
    if (target === 'completed' && !approver) return flash('Only the admin or the project manager can approve an issue as Done.');
    if (target === 'completed' && task.stage !== 'requested') return flash('An issue must be In Review before it can be approved as Done.');
    const approverMove = (approver && task.stage === 'requested' && (target === 'completed' || target === 'in_progress')) || (task.stage === 'in_qa' && canDrag(task) && target === 'requested');
    if (!approverMove && !canDrag(task)) return flash('Only the assignee can move this issue.');
    onMoveStage(task.task_id, target as TaskStage);
  };

  const dragged = dragId !== null ? tasks.find((t) => t.task_id === dragId) ?? null : null;
  const holdTask = holdTaskId !== null ? tasks.find((t) => t.task_id === holdTaskId) : null;
  const sendBackTask = sendBackTaskId !== null ? tasks.find((t) => t.task_id === sendBackTaskId) : null;

  /* ───── Sprint actions ───── */

  const runSprintAction = async (fn: () => Promise<void>) => {
    setSprintBusy(true);
    try {
      await fn();
    } catch (err) {
      const e = err as { detail?: string; message?: string } | null;
      flash(e?.detail || e?.message || 'Could not update the sprint');
    } finally {
      setSprintBusy(false);
    }
  };

  const moveTargets = (currentId: number | null | undefined) => sprints.filter((s) => s.status !== 'completed' && s.sprint_id !== currentId);

  /* ───── Backlog rows ───── */

  const renderRow = (
    task: ProjectTaskItem,
    depth = 0,
    groupMeta?: { key: string; tasks: ProjectTaskItem[]; index: number },
  ): React.ReactNode => {
    const subs = subsOf.get(task.task_id) ?? [];
    const open = expanded.has(task.task_id);
    const targets = moveTargets(task.sprint_id);
    const done = task.stage === 'completed';
    const isTopInGroup = depth === 0 && groupMeta != null;

    const renderInnerRow = (dragProps?: {
      dragAttributes: React.HTMLAttributes<HTMLButtonElement>;
      dragListeners: Record<string, any> | undefined;
      isDragging: boolean;
    }) => (
      <div
        data-shortcut-task-id={task.task_id}
        aria-selected={selectedTaskId === task.task_id}
        className={`flex min-h-10 items-center gap-2 px-2 py-1.5 transition-colors hover:bg-[#F4F5F7] sm:gap-2.5 ${
          selectedTaskId === task.task_id
            ? 'bg-[#DEEBFF]/55 ring-2 ring-inset ring-[#0052CC]'
            : selectedIds.has(task.task_id)
              ? 'bg-[#DEEBFF]/40'
              : 'bg-white'
        } ${depth > 0 ? 'border-b border-[#DFE1E6] last:border-b-0' : ''}`}
        style={{ paddingLeft: depth ? u(40) : undefined }}
      >
        {depth === 0 && (
          <input
            type="checkbox"
            aria-label={`Select ${task.task_code ?? task.title}`}
            checked={selectedIds.has(task.task_id)}
            onClick={(e) => {
              e.stopPropagation();
              const ordered = groups.flatMap((g) => g.tasks.map((t) => t.task_id));
              const res = applyRangeSelection(
                ordered,
                selectedIds,
                lastAnchorId,
                task.task_id,
                e.shiftKey,
                MAX_BULK_SELECTION,
              );
              setSelectedIds(res.next);
              setLastAnchorId(res.anchor);
              if (res.truncatedToLimit) flash(`Selection capped at ${MAX_BULK_SELECTION} tasks per batch.`);
            }}
            onChange={() => {}}
            className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded-[2px] border-[#DFE1E6] accent-[#0052CC]"
          />
        )}
        {depth === 0 && canManage && dragProps && (
          <button
            type="button"
            {...dragProps.dragAttributes}
            {...dragProps.dragListeners}
            aria-label={`Drag ${task.task_code ?? task.title} to reorder or move sprint`}
            title="Drag to reorder, or move to another sprint/backlog"
            className={`flex h-5 w-4 shrink-0 cursor-grab touch-none items-center justify-center rounded-[3px] text-[#97A0AF] hover:bg-[rgba(9,30,66,0.08)] hover:text-[#42526E] active:cursor-grabbing ${dragProps.isDragging ? 'opacity-40' : ''}`}
          >
            <GripVertical className="h-4 w-4" />
          </button>
        )}
        {depth === 0 &&
          (subs.length ? (
            <button
              type="button"
              aria-label={open ? 'Hide sub-tasks' : 'Show sub-tasks'}
              onClick={() => setExpanded((cur) => { const n = new Set(cur); if (n.has(task.task_id)) n.delete(task.task_id); else n.add(task.task_id); return n; })}
              className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[3px] text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]"
            >
              {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
          ) : (
            <span className="hidden w-5 shrink-0 sm:block" />
          ))}
        <IssueTypeIcon
          code={task.issue_type_code}
          label={task.issue_type_label}
          parentTaskId={depth > 0 ? (task.parent_task_id ?? -1) : task.parent_task_id}
        />
        <button
          type="button"
          onClick={() => onOpenTask(task.task_id)}
          title={`Open ${task.task_code}`}
          className={`hidden max-w-[120px] shrink-0 cursor-pointer truncate whitespace-nowrap text-left text-[14px] hover:text-[color:var(--ac-main,#0052CC)] hover:underline ${done ? 'text-[#5E6C84] line-through' : 'text-[#5E6C84]'} sm:block`}
        >
          {task.task_code}
        </button>
        <button type="button" onClick={() => onOpenTask(task.task_id)} className="min-w-0 flex-1 cursor-pointer text-left">
          <span className={`block truncate text-[14px] hover:text-[color:var(--ac-main,#0052CC)] hover:underline ${JIRA.text}`}>{task.title}</span>
          <span className="block truncate text-[12px] text-[#5E6C84] sm:hidden">{task.task_code}{task.epic_name ? ` · ${task.epic_name}` : ''}</span>
        </button>
        {task.epic_name && (
          <EpicChip
            className="max-sm:hidden"
            epicKey={task.epic_key}
            name={task.epic_name}
            color={task.epic_color}
            compact
            solid
            onClick={task.epic_id != null ? () => setDetailEpicId(task.epic_id!) : undefined}
          />
        )}
        {task.fix_version_name && (
          <span className="inline-flex items-center gap-1 rounded-[3px] bg-[color:var(--ac-50,#DEEBFF)] px-1.5 py-0.5 text-[10px] font-semibold text-[color:var(--ac-dark,#0747A6)]">
            <Package className="h-2.5 w-2.5" />
            {task.fix_version_name}
          </span>
        )}
        {task.components && task.components.length > 0 && task.components.slice(0, 2).map((c) => (
          <span
            key={c.component_id}
            className="hidden lg:inline-flex items-center gap-1 rounded-[3px] bg-[#EAE6FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#403294]"
          >
            <Layers className="h-2.5 w-2.5" />
            {c.name}
          </span>
        ))}
        {task.labels && task.labels.length > 0 && (
          <div className="hidden lg:block">
            <TaskLabelChips labels={task.labels} max={2} />
          </div>
        )}
        <StoryPointsBadge points={task.story_points} />
        <BlockedBadge isBlocked={task.is_blocked} blockedByCodes={task.blocked_by_codes} />
        {depth === 0 && <span className="hidden md:block"><SubtaskCount subs={subs} /></span>}
        <span className="hidden md:block"><DueChip task={task} /></span>
        <span className={`hidden shrink-0 rounded-[3px] px-1 py-px text-[11px] font-bold uppercase tracking-[0.01em] sm:inline-block ${LOZENGE[task.stage ?? 'assigned'] ?? LOZENGE.assigned}`}>
          {COLUMNS.find((c) => c.stage === task.stage)?.label ?? task.stage}
        </span>
        <PriorityIcon priority={task.priority} />
        <Avatars people={task.assignees ?? []} max={2} />
        {canManage && depth === 0 && (
          <span className="shrink-0 [&>button]:p-1">
            <RowActionsMenu
              label={`More actions for ${task.task_code}`}
              actions={[
                { label: 'Open issue', icon: ExternalLink, onClick: () => onOpenTask(task.task_id) },
                ...(isTopInGroup && groupMeta.tasks.length > 1
                  ? [
                      {
                        label: 'Move up',
                        icon: ArrowUp,
                        disabled: groupMeta.index === 0,
                        hint: 'Already at the top',
                        onClick: () => handleNudgeRank(task, groupMeta.key, groupMeta.tasks, 'up'),
                      },
                      {
                        label: 'Move down',
                        icon: ArrowDown,
                        disabled: groupMeta.index === groupMeta.tasks.length - 1,
                        hint: 'Already at the bottom',
                        onClick: () => handleNudgeRank(task, groupMeta.key, groupMeta.tasks, 'down'),
                      },
                    ]
                  : []),
                ...(task.sprint_id
                  ? [{ label: 'Move to Backlog', icon: Inbox, onClick: () => runSprintAction(() => onMoveToSprint(task.task_id, null)) }]
                  : []),
                ...targets.map((s) => ({
                  label: `Move to ${s.sprint_name}`,
                  icon: ArrowRight,
                  onClick: () => runSprintAction(() => onMoveToSprint(task.task_id, s.sprint_id)),
                })),
              ]}
            />
          </span>
        )}
      </div>
    );

    return (
      <React.Fragment key={task.task_id}>
        {depth === 0 ? (
          <SortableBacklogRow id={task.task_id} disabled={!canManage}>
            {(dragProps) => renderInnerRow(dragProps)}
          </SortableBacklogRow>
        ) : (
          renderInnerRow()
        )}
        {open && (allSubs.has(task.task_id) ? subs : subs.slice(0, 8)).map((s) => renderRow(s, 1))}
        {open && subs.length > 8 && (
          <button
            type="button"
            onClick={() => setAllSubs((cur) => { const n = new Set(cur); if (n.has(task.task_id)) n.delete(task.task_id); else n.add(task.task_id); return n; })}
            className="flex h-8 w-full cursor-pointer items-center border-b border-[#DFE1E6] bg-[#FAFBFC] pl-10 text-left text-[13px] font-medium text-[color:var(--ac-main,#0052CC)] hover:bg-[#F4F5F7]"
          >
            {allSubs.has(task.task_id) ? 'Show fewer' : `Show all ${subs.length} sub-tasks`}
          </button>
        )}
      </React.Fragment>
    );
  };

  const groups = useMemo(() => {
    const orderList = (key: string, list: ProjectTaskItem[]): ProjectTaskItem[] => {
      const override = optimisticOrder?.[key];
      if (!override) return list;
      const byId = new Map(list.map((t) => [t.task_id, t]));
      const ordered: ProjectTaskItem[] = [];
      override.forEach((id) => {
        const hit = byId.get(id);
        if (hit) {
          ordered.push(hit);
          byId.delete(id);
        }
      });
      byId.forEach((rest) => ordered.push(rest));
      return ordered;
    };

    const out: Array<{ key: string; name: string; sprint?: SprintItem; tasks: ProjectTaskItem[] }> = [];
    sprints.forEach((s) => {
      const list = orderList(
        String(s.sprint_id),
        topLevel.filter((t) => t.sprint_id === s.sprint_id),
      );
      if (sprintFilter === 'all' ? list.length > 0 || s.status !== 'completed' : true) out.push({ key: String(s.sprint_id), name: s.sprint_name, sprint: s, tasks: list });
    });
    const backlog = orderList(
      'backlog',
      topLevel.filter((t) => !t.sprint_id || !sprints.some((s) => s.sprint_id === t.sprint_id)),
    );
    if (backlog.length || sprintFilter === 'all') out.push({ key: 'backlog', name: 'Backlog', tasks: backlog });
    return out;
  }, [sprints, topLevel, sprintFilter, optimisticOrder]);

  /** Jira's grey/blue/green Story Point pills (parent issues only). */
  const StoryPointPills: React.FC<{
    summary: { todo: number; in_progress: number; done: number; total: number };
  }> = ({ summary }) => {
    const pill =
      'inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums';
    const todoText = formatStoryPoints(summary.todo) || '0';
    const doingText = formatStoryPoints(summary.in_progress) || '0';
    const doneText = formatStoryPoints(summary.done) || '0';
    const totalText = formatStoryPoints(summary.total) || '0';
    // Jira: three lozenges, no caption; the tooltip says "To Do: 5 of 13 story points"
    return (
      <span
        data-testid="story-points-summary"
        className="flex shrink-0 items-center gap-1"
        aria-label={`Story points: ${todoText} to do, ${doingText} in progress, ${doneText} done, of ${totalText}`}
      >
        <span title={`To Do: ${todoText} of ${totalText} story points`} className={`${pill} bg-[#DFE1E6] text-[#42526E]`}>
          {todoText}
        </span>
        <span
          title={`In Progress: ${doingText} of ${totalText} story points`}
          className={`${pill} bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-dark,#0747A6)]`}
        >
          {doingText}
        </span>
        <span title={`Done: ${doneText} of ${totalText} story points`} className={`${pill} bg-[#E3FCEF] text-[#006644]`}>
          {doneText}
        </span>
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {notice && <div role="status" className="rounded-[3px] bg-[#FFFAE6] px-3 py-2 text-[13px] text-[#172B4D] shadow-[inset_3px_0_0_#FF991F]">{notice}</div>}

      {/* Toolbar: find and narrow on the left, how the board is shown on the right */}
      <div className="relative flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="relative min-w-32 flex-1 sm:w-44 sm:flex-none">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5E6C84]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search this board"
              aria-label="Search this board"
              className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-white pl-8 pr-2 text-[14px] text-[#172B4D] placeholder:text-[#7A869A] hover:bg-[#EBECF0] focus:border-[color:var(--ac-400,#4C9AFF)] focus:bg-white focus:outline-none"
            />
          </div>


          {/* Jira's avatar quick filter */}
          {canManage && assigneeOptions.length > 0 && (
            <AssigneeFilter people={assigneeOptions} value={assigneeFilter} onChange={onAssigneeFilter} />
          )}
          <div className={`flex-wrap items-center gap-2 max-sm:order-last max-sm:w-full sm:flex ${phoneFilters ? 'flex' : 'hidden'}`}>
          {(projectEpics.length > 0 || epicFilter !== 'all') && (
            <FilterButton
              label="Epic"
              value={epicFilter === 'all' ? '' : epicFilter}
              onChange={(v) => setEpicFilter(v || 'all')}
              options={[...projectEpics.map((e) => ({ value: String(e.epic_id), label: e.name })), { value: 'none', label: 'Issues without epic' }]}
            />
          )}
          {(sprints.length > 0 || sprintFilter !== 'all') && (
            <FilterButton
              label="Sprint"
              value={sprintFilter === 'all' ? '' : sprintFilter}
              onChange={(v) => onSprintFilter(v || 'all')}
              options={sprints.map((s) => ({ value: String(s.sprint_id), label: s.sprint_name }))}
            />
          )}
          <FilterButton
            label="Type"
            value={issueTypeFilter === 'all' ? '' : issueTypeFilter}
            onChange={(v) => setIssueTypeFilter(v || 'all')}
            options={ISSUE_TYPE_FILTER_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          />
          {projectCustomFields.length > 0 && (
            <CustomFieldMoreFilters
              fields={projectCustomFields}
              members={members.map((m) => ({ emp_id: m.employee_id, name: m.name }))}
              value={cfFilters}
              onChange={setCfFilters}
            />
          )}
          <button type="button" aria-expanded={showMore} onClick={() => setMoreOpen(!showMore)} disabled={rowTwoActive} className={`inline-flex items-center gap-1.5 ${quickFilterClass(rowTwoActive)}`}>
            <SlidersHorizontal className="h-3.5 w-3.5" /> Quick filters
          </button>
          {projectId != null && view === 'list' && (
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && !roomFor(1280)) {
                  setMobileEpicsOpen(true);
                } else {
                  setEpicsPanelOpen((o) => !o);
                }
              }}
              aria-pressed={epicsPanelOpen || mobileEpicsOpen}
              className={`inline-flex items-center gap-1.5 ${quickFilterClass(epicFilter !== 'all' || (view === 'list' && epicsPanelOpen))}`}
            >
              <Zap className="h-3.5 w-3.5 text-[#6554C0]" />
              Epics
              {projectEpics.length > 0 && (
                <span className="rounded-full bg-[#DFE1E6] px-1.5 py-px text-[11px] font-semibold text-[#172B4D]">
                  {projectEpics.length}
                </span>
              )}
            </button>
          )}
          {hasFilters && (
            <button type="button" onClick={() => { onSprintFilter('all'); onAssigneeFilter('all'); setIssueTypeFilter('all'); setEpicFilter('all'); setVersionFilter('all'); setComponentFilter('all'); setLabelFilter('all'); setBlockedOnly(false); setSearch(''); setActiveQuickFilterIds([]); }} className="h-8 cursor-pointer rounded-[3px] px-2 text-[14px] font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]">
              Clear filters
            </button>
          )}
          </div>

        <div className="flex items-center gap-2 max-sm:w-full max-sm:flex-wrap sm:ml-auto">
          {/* A phone keeps the filters behind one button, so the cards stay in view */}
          <button type="button" aria-expanded={phoneFilters} onClick={() => setPhoneFilters((v) => !v)} className={`${BTN_SUBTLE} sm:hidden`}>
            <SlidersHorizontal className="h-4 w-4" /> Filters
            {hasFilters && <span aria-label="Filters are on" className="h-2 w-2 rounded-full bg-[color:var(--ac-main,#0052CC)]" />}
          </button>
          {canManage && view === 'list' && (
            <button type="button" onClick={onAddSprint} className={BTN_SUBTLE}>
              <Plus className="h-3.5 w-3.5" /> Create sprint
            </button>
          )}
          {view === 'board' && (
            <>
              <span className="hidden text-[11px] font-bold uppercase tracking-[0.04em] text-[#5E6C84] sm:inline">Group by</span>
              <SearchSelect
                aria-label="Group by"
                value={activeSwimlane}
                onChange={(v) => setGroupBy((v || 'none') as BoardSwimlane)}
                options={GROUP_OPTIONS}
                placeholder="None"
                clearable={false}
                renderTrigger={(sel) => (
                  <>
                    <span className="sm:hidden">Group: </span>
                    {sel?.label ?? 'None'}
                  </>
                )}
                className="inline-block"
                buttonClassName="h-8 rounded-[3px] bg-[rgba(9,30,66,0.04)] px-3 text-[14px] font-medium text-[#42526E] transition hover:bg-[rgba(9,30,66,0.08)] focus:outline-none"
              />
            </>
          )}
          <button type="button" aria-label="Insights" title="Insights" aria-pressed={insightsOpen} onClick={() => setInsightsOpen((v) => !v)} className={insightsOpen ? BTN_SUBTLE.replace('bg-[rgba(9,30,66,0.04)]', 'bg-[color:var(--ac-50,#DEEBFF)]').replace('text-[#42526E]', 'text-[color:var(--ac-main,#0052CC)]') : BTN_SUBTLE}>
            <ChartLine className="h-4 w-4" /> <span className="max-sm:hidden">Insights</span>
          </button>
          {/* Jira keeps board configuration in the board's ⋯ menu (PM/Admin only) */}
          {canManage && projectId != null && view === 'board' && (
            <RowActionsMenu
              id="board-actions-menu"
              label="Board actions"
              actions={[
                { label: 'Configure board', icon: Settings, onClick: () => setBoardSettingsOpen(true) },
                { label: 'Create sprint', icon: Plus, onClick: onAddSprint },
              ]}
            />
          )}
        </div>
      </div>

      {showMore && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Quick filters">
          {canManage && currentEmpId && (
            <button
              type="button"
              aria-pressed={assigneeFilter === String(currentEmpId)}
              onClick={() => onAssigneeFilter(assigneeFilter === String(currentEmpId) ? 'all' : String(currentEmpId))}
              className={quickFilterClass(assigneeFilter === String(currentEmpId))}
            >
              Only my issues
            </button>
          )}
          <button
            type="button"
            aria-pressed={blockedOnly}
            onClick={() => setBlockedOnly((v) => !v)}
            className={quickFilterClass(blockedOnly)}
          >
            Blocked
          </button>
          {customQuickFilters.map((qf) => {
            const on = activeQuickFilterIds.includes(qf.id);
            return (
              <button
                key={qf.id}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  setActiveQuickFilterIds((cur) =>
                    cur.includes(qf.id) ? cur.filter((id) => id !== qf.id) : [...cur, qf.id],
                  )
                }
                className={quickFilterClass(on)}
              >
                {qf.name}
              </button>
            );
          })}
          {(projectLabels.length > 0 || labelFilter !== 'all') && (
            <FilterButton
              label="Label"
              value={labelFilter === 'all' ? '' : labelFilter}
              onChange={(v) => setLabelFilter(v || 'all')}
              options={projectLabels.map((l) => ({ value: String(l.label_id), label: l.name }))}
            />
          )}
          {(projectVersions.length > 0 || versionFilter !== 'all') && (
            <FilterButton
              label="Version"
              value={versionFilter === 'all' ? '' : versionFilter}
              onChange={(v) => setVersionFilter(v || 'all')}
              options={projectVersions.map((v) => ({ value: String(v.version_id), label: v.name }))}
            />
          )}
          {(projectComponents.length > 0 || componentFilter !== 'all') && (
            <FilterButton
              label="Component"
              value={componentFilter === 'all' ? '' : componentFilter}
              onChange={(v) => setComponentFilter(v || 'all')}
              options={projectComponents.map((c) => ({ value: String(c.component_id), label: c.name }))}
            />
          )}
          {(canManageLabels ?? canManage) && projectId != null && (
            <button
              type="button"
              onClick={() => setLabelsModalOpen(true)}
              className={BTN_SUBTLE}
            >
              <Tag className="h-3.5 w-3.5" /> Labels
            </button>
          )}
        </div>
      )}

      {/* Sprint header, the way Jira shows it above the board */}
      {sprint && (
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 rounded-[3px] bg-[#F7F8F9] px-4 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h3 className={`text-[16px] font-semibold leading-6 ${JIRA.text}`}>{sprint.sprint_name}</h3>
            {sprint && <span className={`rounded-[3px] px-1 py-px text-[11px] font-bold uppercase ${sprint.status === 'active' ? 'bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-dark,#0747A6)]' : sprint.status === 'completed' ? 'bg-[#E3FCEF] text-[#006644]' : 'bg-[#DFE1E6] text-[#42526E]'}`}>{SPRINT_STATUS[sprint.status]}</span>}
            {sprint && sprintPointsSummary && <StoryPointPills summary={sprintPointsSummary} />}
            {sprint && sprintInfo && sprint.status !== 'completed' && (
              <span className={`inline-flex items-center gap-1 rounded-[3px] bg-[rgba(9,30,66,0.08)] px-1.5 py-0.5 text-[12px] font-medium ${sprintInfo.daysLeft < 0 ? 'text-[#BF2600]' : 'text-[#42526E]'}`}>
                <Clock className="h-3 w-3" />
                {sprintInfo.daysLeft < 0 ? `${-sprintInfo.daysLeft} day${sprintInfo.daysLeft === -1 ? '' : 's'} overdue` : sprintInfo.daysLeft === 0 ? 'Ends today' : `${sprintInfo.daysLeft} day${sprintInfo.daysLeft === 1 ? '' : 's'} remaining`}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[12px] text-[#5E6C84]">
            {fmt(sprint.start_date)} – {fmt(sprint.end_date)}
            {sprintInfo && <> · {sprintInfo.done} of {sprintInfo.total} issues done ({sprintInfo.pct}%)</>}
            {sprint.sprint_goal && <> · <span className="text-[#42526E]">Goal: {sprint.sprint_goal}</span></>}
          </p>
          {sprint && sprintInfo && (
            <div className="mt-2 h-1 w-full max-w-xs overflow-hidden rounded-full bg-[#DFE1E6]">
              <div className="h-full rounded-full bg-[#36B37E] transition-all" style={{ width: `${sprintInfo.pct}%` }} />
            </div>
          )}
        </div>
        {canManage && sprint && sprint.status === 'planned' && (
          <button type="button" disabled={sprintBusy || Boolean(activeSprint)} title={activeSprint ? `Complete "${activeSprint.sprint_name}" before starting another sprint` : 'Start this sprint'} onClick={() => setStartingSprintId(sprint.sprint_id)} className={BTN_PRIMARY}>
            {sprintBusy && <Spinner className="h-3.5 w-3.5" />} Start sprint
          </button>
        )}
        {canManage && sprint && sprint.status === 'active' && (
          <button type="button" disabled={sprintBusy} onClick={() => setCompleting(true)} className={BTN_SUBTLE}>Complete sprint</button>
        )}
      </div>
      )}

      {insightsOpen && <BoardInsights tasks={topLevel} columns={COLUMNS} dots={STAGE_DOT} onClose={closeInsights} onOpenReports={onOpenReports} />}

      {/* Content */}
      {topLevel.length === 0 && view === 'board' ? (
        <div className="rounded-[3px] bg-[#F4F5F7] px-4 py-14 text-center">
          <Inbox className="mx-auto mb-3 h-10 w-10 text-[#97A0AF]" />
          <h4 className={`text-[16px] font-medium ${JIRA.text}`}>{hasFilters ? 'No issues match your filters' : 'No issues yet'}</h4>
          <p className="mx-auto mt-1 max-w-sm text-[14px] text-[#5E6C84]">
            {hasFilters ? 'Try a different sprint or clear the filters.' : 'Create an issue to start planning this project.'}
          </p>
          {canManage && !hasFilters && <button type="button" onClick={() => onAddTask()} className={`${BTN_PRIMARY} mt-4`}>Create issue</button>}
        </div>
      ) : view === 'board' ? (
        <DndContext sensors={sensors} collisionDetection={collision} onDragStart={(e: DragStartEvent) => setDragId(Number(e.active.id))} onDragCancel={() => setDragId(null)} onDragEnd={handleDragEnd}>
          {activeSwimlane === 'none' ? (
            <div className="-mx-1 flex items-stretch gap-2 overflow-x-auto overscroll-x-contain px-1 pb-4 max-sm:snap-x max-sm:snap-proximity max-sm:scroll-px-1 [scrollbar-width:thin] sm:gap-3">
              {COLUMNS.map((col) => {
                const cards = topLevel.filter((t) => (t.stage ?? 'assigned') === col.stage);
                return (
                  <BoardColumn
                    key={col.stage}
                    col={col}
                    count={cards.length}
                    wipLimit={activeWipLimits[col.stage]}
                    collapsed={dragId === null && !(colOpen[col.stage] ?? true)}
                    onToggle={() => setColOpen((cur) => ({ ...cur, [col.stage]: !(cur[col.stage] ?? true) }))}
                    onCreate={canManage && col.stage === 'assigned' ? () => onAddTask(sprint && sprint.status !== 'completed' ? sprint.sprint_id : undefined) : undefined}
                  >
                    {cards.map((t) => <BoardCard key={t.task_id} task={t} subs={subsOf.get(t.task_id) ?? []} draggable={canDrag(t)} lockedReason={lockReason(t)} selected={selectedTaskId === t.task_id} cardFields={activeCardFields} onBlocked={flash} onOpen={onOpenTask} onOpenEpic={(epId) => setDetailEpicId(epId)} />)}
                  </BoardColumn>
                );
              })}
            </div>
          ) : (
            (() => {
              const lanes = groupTasksIntoSwimlanes(topLevel, activeSwimlane);
              // WIP limits apply to the whole column, so totals are counted across every lane.
              const totalByStage = countByStage(topLevel, COLUMNS.map((c) => c.stage));
              const toggleLane = (key: string) =>
                setCollapsedSwimlanes((cur) => ({ ...cur, [key]: !cur[key] }));
              return (
                <div className="pb-4">
                  {/* Desktop: one scroll area, column headers once at the top, lanes share the same grid */}
                  <div
                    data-testid="swimlane-board"
                    className="hidden max-h-[calc(100dvh-15rem)] overflow-auto overscroll-contain [scrollbar-width:thin] sm:block"
                  >
                    <div style={{ minWidth: u(SWIMLANE_MIN_WIDTH) }}>
                      <div className="sticky top-0 z-10 grid bg-white pb-2" style={SWIMLANE_GRID}>
                        {COLUMNS.map((col) => {
                          const cnt = totalByStage[col.stage] ?? 0;
                          const wip = activeWipLimits[col.stage];
                          const over = isWipExceeded(cnt, wip);
                          return (
                            <div
                              key={`hdr-${col.stage}`}
                              data-testid={`board-col-header-${col.stage}`}
                              title={wip != null && wip > 0 ? `Maximum ${wip} issue(s) in ${col.label}` : undefined}
                              className={`flex items-center gap-2 rounded-[6px] border px-3 py-2 ${
                                over ? 'border-[#FF8F73] bg-[#FFEBE6]' : 'border-transparent bg-[#F7F8F9]'
                              }`}
                            >
                              <span className={`min-w-0 truncate text-[12px] font-semibold uppercase tracking-[0.02em] ${over ? 'text-[#BF2600]' : 'text-[#5E6C84]'}`}>
                                {col.label}
                              </span>
                              <span
                                data-testid={`board-col-count-${col.stage}`}
                                className={`shrink-0 text-[12px] font-semibold ${
                                  over ? 'rounded-full border border-[#FF8F73] bg-white px-1.5 text-[#BF2600]' : 'text-[#5E6C84]'
                                }`}
                              >
                                {wip != null && wip > 0 ? `${cnt} / ${wip}` : cnt}
                              </span>
                              {col.stage === 'completed' && <Check className="h-3.5 w-3.5 text-[#36B37E]" strokeWidth={3} />}
                            </div>
                          );
                        })}
                      </div>

                      {lanes.map((lane) => {
                        const isCollapsed = Boolean(collapsedSwimlanes[lane.key]);
                        return (
                          <div key={lane.key} data-testid={`swimlane-${lane.key}`} className="border-t border-[#DFE1E6] pb-2 pt-1">
                            {/* Sticky on the left so the lane name stays visible while the board scrolls sideways */}
                            <div className="sticky left-0 z-[5] w-fit max-w-[min(100%,480px)] bg-white">
                              <SwimlaneHeader lane={lane} collapsed={isCollapsed} onToggle={() => toggleLane(lane.key)} className="max-w-full" />
                            </div>
                            {!isCollapsed && (
                              <div className="mt-1 grid" style={SWIMLANE_GRID}>
                                {COLUMNS.map((col) => {
                                  const cards = lane.tasks.filter((t) => (t.stage ?? 'assigned') === col.stage);
                                  return (
                                    <SwimlaneCell
                                      key={`${lane.key}:${col.stage}`}
                                      droppableId={`col:${lane.key}:${col.stage}`}
                                      label={`${lane.label} · ${col.label}`}
                                      empty={cards.length === 0}
                                    >
                                      {cards.map((t) => (
                                        <BoardCard
                                          key={t.task_id}
                                          task={t}
                                          subs={subsOf.get(t.task_id) ?? []}
                                          draggable={canDrag(t)}
                                          lockedReason={lockReason(t)}
                                          cardFields={activeCardFields}
                                          onBlocked={flash}
                                          onOpen={onOpenTask}
                                          onOpenEpic={(epId) => setDetailEpicId(epId)}
                                        />
                                      ))}
                                    </SwimlaneCell>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Mobile: each lane is an accordion; inside it, cards are grouped by status (no horizontal scroll) */}
                  <div className="space-y-2 sm:hidden">
                    {lanes.map((lane) => {
                      const isCollapsed = Boolean(collapsedSwimlanes[lane.key]);
                      return (
                        <div key={`m-${lane.key}`} data-testid={`swimlane-mobile-${lane.key}`} className="rounded-[3px] border border-[#DFE1E6] bg-white">
                          <SwimlaneHeader lane={lane} collapsed={isCollapsed} onToggle={() => toggleLane(lane.key)} className="w-full px-2.5 py-2.5" />
                          {!isCollapsed && (
                            <div className="space-y-3 border-t border-[#EBECF0] p-2">
                              {COLUMNS.map((col) => {
                                const cards = lane.tasks.filter((t) => (t.stage ?? 'assigned') === col.stage);
                                if (cards.length === 0) return null;
                                return (
                                  <div key={`m-${lane.key}:${col.stage}`} className="space-y-2">
                                    <span className={`inline-flex rounded-[3px] px-1.5 py-0.5 text-[11px] font-bold uppercase ${LOZENGE[col.stage] ?? LOZENGE.assigned}`}>
                                      {col.label} · {cards.length}
                                    </span>
                                    {cards.map((t) => (
                                      <BoardCard
                                        key={t.task_id}
                                        task={t}
                                        subs={subsOf.get(t.task_id) ?? []}
                                        draggable={false}
                                        cardFields={activeCardFields}
                                        onOpen={onOpenTask}
                                        onOpenEpic={(epId) => setDetailEpicId(epId)}
                                      />
                                    ))}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()
          )}
          <DragOverlay dropAnimation={null}>
            {dragged ? <BoardCard task={dragged} subs={subsOf.get(dragged.task_id) ?? []} draggable={false} cardFields={activeCardFields} overlay onOpen={() => undefined} /> : null}
          </DragOverlay>
        </DndContext>
      ) : (
        <div className="flex items-start gap-4">
          {projectId != null && epicsPanelOpen && (
            <div className="hidden w-64 shrink-0 xl:block">
              <EpicsPanel
                epics={projectEpics}
                selectedEpicFilter={epicFilter}
                onSelectEpicFilter={setEpicFilter}
                canManage={canManage}
                onCreateEpic={() => {
                  setEditingEpic(null);
                  setCreateEpicOpen(true);
                }}
                onEditEpic={(ep) => {
                  setEditingEpic(ep);
                  setCreateEpicOpen(true);
                }}
                onDeleteEpic={async (ep) => {
                  try {
                    await deleteProjectEpic(projectId, ep.epic_id);
                    if (epicFilter === String(ep.epic_id)) setEpicFilter('all');
                    invalidateEpicCaches();
                  } catch (err: any) {
                    flash(err?.detail || err?.message || 'Could not delete epic.');
                  }
                }}
                onOpenEpicDetail={(id) => setDetailEpicId(id)}
              />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <DndContext sensors={sensors} collisionDetection={collision} onDragStart={(e: DragStartEvent) => setDragId(Number(e.active.id))} onDragCancel={() => setDragId(null)} onDragEnd={handleBacklogDrop}>
              <div className="space-y-3">
                {groups.map((g) => {
                  const shut = collapsed.has(g.key);
                  return (
                    <DropGroup key={g.key} id={g.sprint ? String(g.sprint.sprint_id) : 'backlog'} disabled={!canManage || g.sprint?.status === 'completed'}>
                      <div className="flex items-center gap-1.5 px-1 py-1.5">
                        {g.tasks.length > 0 && (
                          <input
                            type="checkbox"
                            aria-label={`Select all in ${g.name}`}
                            checked={g.tasks.slice(0, MAX_BULK_SELECTION).every((t) => selectedIds.has(t.task_id))}
                            onChange={() => {
                              const res = toggleGroupSelection(
                                g.tasks.map((t) => t.task_id),
                                selectedIds,
                                MAX_BULK_SELECTION,
                              );
                              setSelectedIds(res.next);
                              if (res.truncatedToLimit) flash(`Selection capped at ${MAX_BULK_SELECTION} tasks per batch.`);
                            }}
                            className="ml-1 h-3.5 w-3.5 shrink-0 cursor-pointer rounded-[2px] border-[#DFE1E6] accent-[#0052CC]"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => setCollapsed((cur) => { const n = new Set(cur); if (n.has(g.key)) n.delete(g.key); else n.add(g.key); return n; })}
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
                          aria-expanded={!shut}
                        >
                          {shut ? <ChevronRight className="h-4 w-4 shrink-0 text-[#42526E]" /> : <ChevronDown className="h-4 w-4 shrink-0 text-[#42526E]" />}
                          <span className={`truncate text-[14px] font-semibold ${JIRA.text}`}>{g.name}</span>
                          {g.sprint && <span className="hidden shrink-0 text-[12px] text-[#5E6C84] sm:inline">{fmt(g.sprint.start_date)} – {fmt(g.sprint.end_date)}</span>}
                          <span className="shrink-0 text-[12px] text-[#5E6C84]">({g.tasks.length} issue{g.tasks.length === 1 ? '' : 's'})</span>
                          {g.sprint && g.sprint.status !== 'planned' && (
                            <span className={`ml-1 shrink-0 rounded-[3px] px-1 py-px text-[11px] font-bold uppercase ${g.sprint.status === 'active' ? 'bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-dark,#0747A6)]' : 'bg-[#E3FCEF] text-[#006644]'}`}>{SPRINT_STATUS[g.sprint.status]}</span>
                          )}
                        </button>
                        <span className="hidden shrink-0 sm:flex">
                        <StoryPointPills
                          summary={
                            !hasContentFilters && g.sprint && g.sprint.points_total !== undefined
                              ? {
                                  todo: g.sprint.points_todo ?? 0,
                                  in_progress: g.sprint.points_in_progress ?? 0,
                                  done: g.sprint.points_done ?? 0,
                                  total: g.sprint.points_total ?? 0,
                                }
                              : !hasContentFilters && !g.sprint && backlogSummary
                                ? {
                                    todo: backlogSummary.points_todo,
                                    in_progress: backlogSummary.points_in_progress,
                                    done: backlogSummary.points_done,
                                    total: backlogSummary.points_total,
                                  }
                                : computeStoryPointsSummary(g.tasks)
                          }
                        />
                        </span>
                        {canManage && g.sprint && g.sprint.status === 'planned' && (
                          <button
                            type="button"
                            disabled={sprintBusy || Boolean(activeSprint)}
                            title={activeSprint ? `Complete "${activeSprint.sprint_name}" before starting another sprint` : 'Start this sprint'}
                            onClick={() => setStartingSprintId(g.sprint!.sprint_id)}
                            className="ml-1 hidden h-7 shrink-0 cursor-pointer items-center rounded-[3px] bg-[rgba(9,30,66,0.06)] px-2.5 text-[12px] font-medium text-[#172B4D] hover:bg-[rgba(9,30,66,0.12)] disabled:cursor-not-allowed disabled:opacity-40 sm:inline-flex"
                          >
                            Start sprint
                          </button>
                        )}
                        {canManage && (!g.sprint || g.sprint.status !== 'completed') && (
                          <button type="button" onClick={() => onAddTask(g.sprint ? g.sprint.sprint_id : null)} aria-label={`Create issue in ${g.name}`} title={`Create issue in ${g.name}`} className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[3px] text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]">
                            <Plus className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                      {!shut && (
                        <SortableContext
                          items={g.tasks.map((t) => t.task_id)}
                          strategy={verticalListSortingStrategy}
                        >
                          <div className="overflow-hidden rounded-[3px] border border-[#DFE1E6] bg-white">
                            {g.tasks.length === 0 ? (
                              <p className="border-dashed px-4 py-5 text-center text-[13px] text-[#5E6C84]">{g.sprint ? 'Plan a sprint by dragging issues here, or use ⋯ › Move to on a backlog issue.' : 'Your backlog is empty.'}</p>
                            ) : g.tasks.map((t, idx) => renderRow(t, 0, { key: g.key, tasks: g.tasks, index: idx }))}
                            {projectId != null && (!g.sprint || g.sprint.status !== 'completed') && (
                              <div className="border-t border-[#DFE1E6] bg-[#FAFBFC] px-2 py-1.5">
                                <QuickCreateInline
                                  fixedProjectId={projectId}
                                  fixedSprintId={g.sprint ? g.sprint.sprint_id : null}
                                  projectMembers={members}
                                  useProjectEndpoint={canManage}
                                  buttonLabel="Create"
                                  hasRequiredCustomFields={hasRequiredCustomFields}
                                  onRequireFullModal={(typedTitle) =>
                                    onAddTask(g.sprint ? g.sprint.sprint_id : null, typedTitle)
                                  }
                                  onCreated={() => onLabelsChanged?.()}
                                />
                              </div>
                            )}
                          </div>
                        </SortableContext>
                      )}
                    </DropGroup>
                  );
                })}
              </div>
              <DragOverlay dropAnimation={null}>
                {dragged ? (
                  <div className="flex items-center gap-2 rounded-[3px] border border-[color:var(--ac-400,#4C9AFF)] bg-white px-3 py-2 text-[14px] text-[#172B4D] shadow-[0_8px_16px_-4px_rgba(9,30,66,0.25),0_0_1px_rgba(9,30,66,0.31)]">
                    <IssueTypeIcon
                      code={dragged.issue_type_code}
                      label={dragged.issue_type_label}
                      parentTaskId={dragged.parent_task_id}
                    />
                    <span className="text-[#5E6C84]">{dragged.task_code}</span>
                    <span className="max-w-[260px] truncate">{dragged.title}</span>
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          </div>
        </div>
      )}

      {projectId != null && mobileEpicsOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-start bg-[rgba(9,30,66,0.54)] xl:hidden"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileEpicsOpen(false);
          }}
        >
          <div className="h-full w-72 bg-white shadow-xl">
            <EpicsPanel
              epics={projectEpics}
              selectedEpicFilter={epicFilter}
              onSelectEpicFilter={(f) => {
                setEpicFilter(f);
                setMobileEpicsOpen(false);
              }}
              canManage={canManage}
              onCreateEpic={() => {
                setEditingEpic(null);
                setCreateEpicOpen(true);
              }}
              onEditEpic={(ep) => {
                setEditingEpic(ep);
                setCreateEpicOpen(true);
              }}
              onDeleteEpic={async (ep) => {
                try {
                  await deleteProjectEpic(projectId, ep.epic_id);
                  if (epicFilter === String(ep.epic_id)) setEpicFilter('all');
                  invalidateEpicCaches();
                } catch (err: any) {
                  flash(err?.detail || err?.message || 'Could not delete epic.');
                }
              }}
              onOpenEpicDetail={(id) => {
                setMobileEpicsOpen(false);
                setDetailEpicId(id);
              }}
              onCloseMobile={() => setMobileEpicsOpen(false)}
            />
          </div>
        </div>
      )}

      <HoldReasonModal
        isOpen={holdTask != null}
        taskTitle={holdTask?.title ?? ''}
        blockerWarning={formatBlockerWarning(holdTask?.blocked_by_codes)}
        onClose={() => setHoldTaskId(null)}
        onConfirm={(reason) => {
          if (holdTaskId !== null) onMoveStage(holdTaskId, 'hold', undefined, reason);
          setHoldTaskId(null);
        }}
      />
      <StageDecisionDialog
        isOpen={sendBackTask != null}
        title="Send back for rework"
        description={`"${sendBackTask?.title ?? ''}" returns to In Progress. Tell the assignee what needs to change.`}
        blockerWarning={formatBlockerWarning(sendBackTask?.blocked_by_codes)}
        confirmLabel="Send back"
        requiresNote
        onClose={() => setSendBackTaskId(null)}
        onConfirm={(note) => {
          if (sendBackTaskId !== null) onMoveStage(sendBackTaskId, 'in_progress', note);
          setSendBackTaskId(null);
        }}
      />
      {completing && sprint && sprintInfo && (
        <CompleteSprintModal
          sprint={sprint}
          done={sprintInfo.done}
          unfinished={sprintInfo.unfinished}
          targets={moveTargets(sprint.sprint_id)}
          onClose={() => setCompleting(false)}
          onConfirm={(moveTo) => onCompleteSprint(sprint.sprint_id, moveTo)}
        />
      )}
      {(() => {
        const sp = startingSprintId != null ? sprints.find((s) => s.sprint_id === startingSprintId) ?? null : null;
        if (!sp) return null;
        const parentIssues = tasks.filter((t) => t.sprint_id === sp.sprint_id && t.parent_task_id == null);
        const pts = computeStoryPointsSummary(parentIssues).total;
        return (
          <StartSprintModal
            open
            sprint={sp}
            issueCount={parentIssues.length}
            pointsTotal={pts}
            onClose={() => setStartingSprintId(null)}
            onConfirm={(id, payload) => onStartSprint(id, payload)}
          />
        );
      })()}
      {projectId != null && (
        <ManageProjectLabelsModal
          projectId={projectId}
          labels={projectLabels}
          isOpen={labelsModalOpen}
          onClose={() => setLabelsModalOpen(false)}
          onChanged={() => onLabelsChanged?.()}
        />
      )}
      {projectId != null && (
        <>
          <CreateEpicModal
            isOpen={createEpicOpen}
            projectId={projectId}
            initialEpic={editingEpic}
            members={people.map((p) => ({ emp_id: p.emp_id, name: p.name }))}
            onClose={() => {
              setCreateEpicOpen(false);
              setEditingEpic(null);
            }}
            onSaved={() => invalidateEpicCaches()}
          />
          <EpicDetailDrawer
            projectId={projectId}
            epicId={detailEpicId}
            canManage={canManage}
            onClose={() => setDetailEpicId(null)}
            onOpenIssue={onOpenTask}
            onEditEpic={(ep) => {
              setEditingEpic(ep);
              setCreateEpicOpen(true);
            }}
            onDeleted={() => invalidateEpicCaches()}
          />
        </>
      )}

      {(() => {
        const ordered = groups.flatMap((g) => g.tasks.map((t) => t.task_id));
        const activeSelectedIds = ordered.filter((id) => selectedIds.has(id));
        return (
          <>
            {view === 'list' && (
              <BulkActionBar
                selectedCount={activeSelectedIds.length}
                canDelete={canManage}
                onEdit={() => {
                  setBulkModalTaskIds(activeSelectedIds);
                  setBulkModalMode('update');
                }}
                onDelete={() => {
                  setBulkModalTaskIds(activeSelectedIds);
                  setBulkModalMode('delete');
                }}
                onClear={() => {
                  setSelectedIds(new Set());
                  setLastAnchorId(null);
                }}
              />
            )}
            {bulkModalMode !== null && bulkModalTaskIds.length > 0 && (
              <BulkEditModal
                taskIds={bulkModalTaskIds}
                initialAction={bulkModalMode}
                canDelete={canManage}
                sprints={sprints}
                epics={projectEpics}
                versions={projectVersions}
                components={projectComponents}
                labels={projectLabels}
                employees={
                  members.length > 0
                    ? members.map((m) => ({ emp_id: m.employee_id, name: m.name }))
                    : people.map((p) => ({ emp_id: p.emp_id, name: p.name }))
                }
                onClose={() => {
                  setBulkModalMode(null);
                  setBulkModalTaskIds([]);
                }}
                onCompleted={() => {
                  setSelectedIds(new Set());
                  setLastAnchorId(null);
                  invalidateEpicCaches();
                }}
              />
            )}
          </>
        );
      })()}

      {projectId != null && boardSettings && (
        <BoardSettingsModal
          projectId={projectId}
          settings={boardSettings}
          columns={COLUMNS}
          epics={projectEpics}
          members={members}
          isOpen={boardSettingsOpen}
          onClose={() => setBoardSettingsOpen(false)}
        />
      )}
    </div>
  );
};
