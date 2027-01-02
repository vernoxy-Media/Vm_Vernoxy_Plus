import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { announceTimerChange } from '@/features/tasks/hooks/use-my-timer';
import {
  X,
  MessageSquare,
  History,
  Edit3,
  AlertCircle,
  Bug,
  FileText,
  AlertTriangle,
  SlidersHorizontal,
  Repeat,
  Zap,
} from 'lucide-react';
import { BarChart2, CalendarRange, KanbanSquare, Layers, ListTodo, Package, Timer, Server } from 'lucide-react';
import { ProjectDateRange, ProjectTimelineView } from './ProjectTimelineView';
import { ProjectReleasesView } from './ProjectReleasesView';
import { ProjectComponentsView } from './ProjectComponentsView';
import { ProjectCustomFieldsView } from './ProjectCustomFieldsView';
import { ProjectRecurringWorkView } from './ProjectRecurringWorkView';
import { ProjectAutomationView } from './automation/ProjectAutomationView';
import { ProjectTile, ProjectWorkspaceNav, type WorkspaceNavGroup } from './ProjectWorkspaceNav';
import { Link, useSearchParams } from 'react-router-dom';
import { RowActionsMenu } from '@/shared/ui/RowActionsMenu';
import { useAuth } from '@/features/auth/context/AuthContext';
import { useSocket } from '@/shared/socket/SocketContext';
import {
  fetchProjectDetail,
  updateProject,
  updateProjectStatus,
  fetchProjectSprints,
  fetchProjectBacklogSummary,
  createSprint,
  fetchSprintTasks,
  startSprint,
  completeSprint,
  addSubTask,
  fetchDeliveryReadiness,
  moveTaskToSprint,
  rankProjectTask,
  createProjectTask,
  fetchProjectDiscussions,
  fetchProjectMentionable,
  createProjectDiscussion,
  uploadDiscussionFile,
  fetchProjectActivityLogs,
  fetchProjectBugs,
  createProjectBug,
  fetchAssignableEmployees,
  type RankProjectTaskPayload,
} from '../api/projects.api';
import { customFetch } from '@vernoxy-pulse/api-client';
import type {
  AssignableEmployee,
  CreateProjectBugPayload,
  CreateProjectTaskPayload,
  CreateSprintPayload,
  DeliveryReadiness,
  ProjectActivityLogItem,
  ProjectBacklogSummary,
  ProjectBugItem,
  ProjectDiscussionItem,
  ProjectItem,
  ProjectMember,
  ProjectStatus,
  ProjectTaskItem,
  SprintItem,
  StartSprintPayload,
} from '../types';
import type { TaskStage } from '../../tasks/types';
import { fetchProjectLabels, type TaskLabel } from '../../tasks/api/task-labels.api';
import { CreateSprintModal } from './CreateSprintModal';
import { ProjectSprintBoard } from './ProjectSprintBoard';
import { ProjectComments } from './ProjectComments';
import { ProjectIssueView } from './ProjectIssueView';
import { AddSubTaskModal } from './AddSubTaskModal';
import { EmployeeFilter } from './EmployeeFilter';
import { DeliverProjectDialog } from './DeliverProjectDialog';
import { ProjectTimeReport } from './ProjectTimeReport';
import { ProjectReportsView } from './ProjectReportsView';
import { ProjectBugsView } from './ProjectBugsView';
import { ProjectSummaryView } from './ProjectSummaryView';
import { ProjectTechDeploymentView } from './ProjectTechDeploymentView';
import { ProjectStatusMenu } from './ProjectStatusMenu';
import { TaskFormModal } from '@/features/tasks/components/TaskFormModal';
import { CreateProjectTaskModal } from './CreateProjectTaskModal';
import { isQaRoleName } from '@/shared/utils/qa-role';
import { CreateBugModal } from './CreateBugModal';
import { BugDetailsModal } from './BugDetailsModal';
import { CreateProjectModal } from './CreateProjectModal';
import type { TaskDetailDto } from '@vernoxy-pulse/api-client';
import { Spinner } from '@/shared/ui/Loader';

const STATUS_CONFIGS: Record<ProjectStatus, { label: string; bg: string; text: string; dot: string }> = {
  new: { label: 'New', bg: 'bg-blue-50 text-blue-700 border-blue-200', text: 'text-blue-700', dot: 'bg-blue-500' },
  planning: { label: 'Planning', bg: 'bg-indigo-50 text-indigo-700 border-indigo-200', text: 'text-indigo-700', dot: 'bg-indigo-500' },
  in_progress: { label: 'In Progress', bg: 'bg-amber-50 text-amber-700 border-amber-200', text: 'text-amber-700', dot: 'bg-amber-500' },
  pending: { label: 'Pending', bg: 'bg-slate-100 text-slate-700 border-slate-300', text: 'text-slate-700', dot: 'bg-slate-400' },
  review: { label: 'Review', bg: 'bg-purple-50 text-purple-700 border-purple-200', text: 'text-purple-700', dot: 'bg-purple-500' },
  delivered: { label: 'Delivered', bg: 'bg-emerald-50 text-emerald-700 border-emerald-200', text: 'text-emerald-700', dot: 'bg-emerald-500' },
  on_hold: { label: 'On Hold', bg: 'bg-rose-50 text-rose-700 border-rose-200', text: 'text-rose-700', dot: 'bg-rose-500' },
  cancelled: { label: 'Cancelled', bg: 'bg-red-50 text-red-700 border-red-200', text: 'text-red-700', dot: 'bg-red-500' },
};

const TASK_VIEWS: Record<string, true> = { board: true, backlog: true, bugs: true };
const OTHER_VIEWS = ['timeline', 'releases', 'components', 'custom-fields', 'recurring', 'automation', 'reports', 'timelog', 'discussion', 'overview', 'details', 'activity'] as const;
type WorkspaceTab = 'tasks' | (typeof OTHER_VIEWS)[number];
/** Managers only: anyone else who opens such a link lands on the board. */
const MANAGER_VIEWS: readonly string[] = ['timelog', 'components', 'custom-fields', 'recurring', 'automation'];

export interface ProjectWorkspaceProps {
  projectId: number;
  /** Open this task or bug as soon as the project opens (deep links). */
  initialTaskId?: number | null;
  initialBugId?: number | null;
  onClose: () => void;
}

export const ProjectWorkspace: React.FC<ProjectWorkspaceProps> = ({
  projectId,
  initialTaskId,
  initialBugId,
  onClose,
}) => {
  const { user } = useAuth();
  // Admin = role marked is_admin (same rule as the API).
  const isAdmin = Boolean(user?.access?.can_manage_organization);

  const { socket, joinProject, leaveProject } = useSocket();

  // Core Data
  const [project, setProject] = useState<ProjectItem | null>(null);
  const isProjectManager = Boolean(
    project?.project_manager_id && project.project_manager_id === user?.emp_id
  );
  const isManagerOrAdmin = isAdmin || isProjectManager;

  const [sprints, setSprints] = useState<SprintItem[]>([]);
  const [backlogSummary, setBacklogSummary] = useState<ProjectBacklogSummary | null>(null);
  const [tasks, setTasks] = useState<ProjectTaskItem[]>([]);
  const [bugs, setBugs] = useState<ProjectBugItem[]>([]);
  const [projectLabels, setProjectLabels] = useState<TaskLabel[]>([]);
  const [discussions, setDiscussions] = useState<ProjectDiscussionItem[]>([]);
  const [activityLogs, setActivityLogs] = useState<ProjectActivityLogItem[]>([]);
  const [employees, setEmployees] = useState<AssignableEmployee[]>([]);
  const queryClient = useQueryClient();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // The open view is kept in the address, so a reload or a shared link comes back to it
  const [searchParams, setSearchParams] = useSearchParams();
  const replaceNextAddress = useRef(true); // the first address is only tidied up, not a new step
  const writtenAddress = useRef<string | null>(null);
  const [startView] = useState(() => {
    const v = searchParams.get('view') ?? 'board';
    return v in TASK_VIEWS || (OTHER_VIEWS as readonly string[]).includes(v) ? v : 'board';
  });
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(startView in TASK_VIEWS ? 'tasks' : (startView as WorkspaceTab));
  const [tasksSubTab, setTasksSubTab] = useState<'board' | 'bugs'>(startView === 'bugs' ? 'bugs' : 'board');

  // Filters
  const [selectedEmpFilter, setSelectedEmpFilter] = useState('all');
  const [selectedSprintFilter, setSelectedSprintFilter] = useState<string>('all');

  // Dedicated Bug Tab Filters

  // Modals
  const [isSprintModalOpen, setIsSprintModalOpen] = useState(false);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [taskModalSprintId, setTaskModalSprintId] = useState<number | null>(null);
  const [taskModalInitialTitle, setTaskModalInitialTitle] = useState<string | undefined>(undefined);

  // Jira's C shortcut: create an issue in the project that is open
  useEffect(() => {
    if (!projectId) return;
    const onShortcutCreate = () => {
      if (isManagerOrAdmin) {
        setTaskModalSprintId(null);
        setIsTaskModalOpen(true);
      } else {
        window.dispatchEvent(
          new CustomEvent('vernoxy:toast', {
            detail: { message: 'Only Admin or the project manager can create issues in this project.', tone: 'error' },
          }),
        );
      }
    };
    window.addEventListener('vernoxy:shortcut-create', onShortcutCreate);
    return () => window.removeEventListener('vernoxy:shortcut-create', onShortcutCreate);
  }, [projectId, isManagerOrAdmin]);
  const [boardView, setBoardView] = useState<'board' | 'list'>(startView === 'backlog' ? 'list' : 'board');
  const [editTask, setEditTask] = useState<TaskDetailDto | null>(null);
  const [childOf, setChildOf] = useState<TaskDetailDto | null>(null);
  const [isBugModalOpen, setIsBugModalOpen] = useState(false);
  const [isEditProjectModalOpen, setIsEditProjectModalOpen] = useState(false);
  const [selectedBugId, setSelectedBugId] = useState<number | null>(initialBugId ?? null);
  const [selectedDrawerTaskId, setSelectedDrawerTaskId] = useState<number | null>(initialTaskId ?? null);
  const [drawerTaskDetail, setDrawerTaskDetail] = useState<TaskDetailDto | null>(null);

  // Status Change State
  const [targetStatusChange, setTargetStatusChange] = useState<ProjectStatus | null>(null);
  const [deliverOpen, setDeliverOpen] = useState(false);
  const [delivery, setDelivery] = useState<DeliveryReadiness | null>(null);
  const [mentionable, setMentionable] = useState<ProjectMember[]>([]);
  const [statusReason, setStatusReason] = useState('');
  const [isSubmittingStatus, setIsSubmittingStatus] = useState(false);




  // Load All Project Data
  const loadProjectData = useCallback(async () => {
    if (!projectId) return;
    try {
      setIsLoading(true);
      setError(null);
      // Both groups start at once. The drawer opens as soon as what the first screen shows has arrived
      // (project, sprints, tasks); chat, activity, bugs and pickers fill in behind it.
      const critical = Promise.all([
        fetchProjectDetail(projectId),
        fetchProjectSprints(projectId),
        fetchProjectBacklogSummary(projectId).catch(() => null),
        fetchSprintTasks(projectId),
      ]);
      const secondary = Promise.all([
        fetchProjectDiscussions(projectId).catch(() => null),
        fetchProjectActivityLogs(projectId).catch(() => null),
        fetchProjectBugs(projectId).catch(() => null),
        fetchAssignableEmployees(),
        fetchProjectMentionable(projectId).catch(() => null),
        fetchProjectLabels(projectId).catch(() => []),
      ]);

      const [pData, sData, bSumData, tData] = await critical;
      setProject(pData);
      setSprints(sData);
      setBacklogSummary(bSumData);
      setTasks(tData);
      setIsLoading(false);

      const [dData, aData, bData, empData, mentionData, labelsData] = await secondary;
      if (mentionData) {
        setMentionable(
          mentionData.map((p) => ({ member_id: p.employee_id, project_id: projectId, employee_id: p.employee_id, name: p.name, email: p.email, profile_picture: p.profile_picture, role_in_project: '' })),
        );
      }
      if (dData) setDiscussions(dData);
      if (aData) setActivityLogs(aData);
      if (bData) setBugs(bData);
      setEmployees(empData);
      setProjectLabels(labelsData);
    } catch (err: any) {
      console.error('Failed to load project details:', err);
      setError('Could not load project details. Please try again.');
    } finally {
      setIsLoading(false);
    }
  }, [projectId]);

  // React StrictMode (local dev) runs this effect twice on open; a second start for the same project
  // within a second would only double every request, so it is skipped.
  const lastOpenLoad = useRef<{ id: number; at: number } | null>(null);
  useEffect(() => {
    if (projectId) {
      const now = Date.now();
      if (lastOpenLoad.current?.id === projectId && now - lastOpenLoad.current.at < 1000) return;
      lastOpenLoad.current = { id: projectId, at: now };
      loadProjectData();
    }
  }, [projectId, loadProjectData]);

  // Real-time WebSocket Listeners
  useEffect(() => {
    if (!projectId || !socket) return;
    joinProject(projectId);

    const isForThisProject = (payload: any): boolean => {
      const pid = payload?.project_id ?? payload?.projectId ?? payload?.updated?.project_id;
      return pid != null && Number(pid) === projectId;
    };

    // One change on the server arrives as several events. They are answered with one request per list,
    // so a busy board does not ask for the same tasks again and again.
    const waiting = new Map<string, number>();
    const soon = (key: string, run: () => void) => {
      if (waiting.has(key)) return;
      waiting.set(
        key,
        window.setTimeout(() => {
          waiting.delete(key);
          run();
        }, 250),
      );
    };

    const handleTaskChange = (payload: any) => {
      if (!isForThisProject(payload)) return;
      soon('fetchSprintTasks', () => fetchSprintTasks(projectId).then(setTasks).catch(() => {}));
      soon('fetchProjectSprints', () => fetchProjectSprints(projectId).then(setSprints).catch(() => {}));
      soon('fetchProjectBacklogSummary', () => fetchProjectBacklogSummary(projectId).then(setBacklogSummary).catch(() => {}));
      soon('fetchProjectActivityLogs', () => fetchProjectActivityLogs(projectId).then(setActivityLogs).catch(() => {}));
      // Component issue counts and release progress are derived from tasks: refresh them too.
      queryClient.invalidateQueries({ queryKey: ['project-components', projectId] });
      queryClient.invalidateQueries({ queryKey: ['project-versions', projectId] });
    };
    const handleSprintChange = (payload: any) => {
      if (!isForThisProject(payload)) return;
      soon('fetchProjectSprints', () => fetchProjectSprints(projectId).then(setSprints).catch(() => {}));
      soon('fetchProjectBacklogSummary', () => fetchProjectBacklogSummary(projectId).then(setBacklogSummary).catch(() => {}));
      soon('fetchProjectActivityLogs', () => fetchProjectActivityLogs(projectId).then(setActivityLogs).catch(() => {}));
    };
    const handleDiscussionAdded = (payload: any) => {
      if (!isForThisProject(payload)) return;
      soon('fetchProjectDiscussions', () => fetchProjectDiscussions(projectId).then(setDiscussions).catch(() => {}));
    };
    const handleBugChange = (payload: any) => {
      if (!isForThisProject(payload)) return;
      soon('fetchProjectBugs', () => fetchProjectBugs(projectId).then(setBugs).catch(() => {}));
      soon('fetchProjectActivityLogs', () => fetchProjectActivityLogs(projectId).then(setActivityLogs).catch(() => {}));
    };
    const handleProjectStatusChanged = (payload: any) => {
      if (!isForThisProject(payload)) return;
      soon('fetchProjectDetail', () => fetchProjectDetail(projectId).then(setProject).catch(() => {}));
      soon('fetchProjectActivityLogs', () => fetchProjectActivityLogs(projectId).then(setActivityLogs).catch(() => {}));
    };
    const handleProjectLabelsChanged = (payload: any) => {
      if (!isForThisProject(payload)) return;
      soon('fetchProjectLabels', () => fetchProjectLabels(projectId).then(setProjectLabels).catch(() => {}));
      soon('fetchSprintTasks', () => fetchSprintTasks(projectId).then(setTasks).catch(() => {}));
    };
    const handleVersionsChanged = (payload: any) => {
      if (!isForThisProject(payload)) return;
      queryClient.invalidateQueries({ queryKey: ['project-versions', projectId] });
      soon('fetchSprintTasks', () => fetchSprintTasks(projectId).then(setTasks).catch(() => {}));
    };
    const handleComponentsChanged = (payload: any) => {
      if (!isForThisProject(payload)) return;
      queryClient.invalidateQueries({ queryKey: ['project-components', projectId] });
      soon('fetchSprintTasks', () => fetchSprintTasks(projectId).then(setTasks).catch(() => {}));
    };
    const handleBoardSettingsChanged = (payload: any) => {
      if (!isForThisProject(payload)) return;
      queryClient.invalidateQueries({ queryKey: ['project-board-settings', projectId] });
    };
    const handleCustomFieldsChanged = (payload: any) => {
      if (!isForThisProject(payload)) return;
      queryClient.invalidateQueries({ queryKey: ['project-custom-fields', projectId] });
    };
    const handleTaskLabelsUpdated = (payload: any) => {
      if (!isForThisProject(payload)) return;
      soon('fetchSprintTasks', () => fetchSprintTasks(projectId).then(setTasks).catch(() => {}));
      soon('fetchProjectActivityLogs', () => fetchProjectActivityLogs(projectId).then(setActivityLogs).catch(() => {}));
    };

    socket.on('task:created', handleTaskChange);
    socket.on('task:updated', handleTaskChange);
    socket.on('task:ranked', handleTaskChange);
    socket.on('task:stage_changed', handleTaskChange);
    socket.on('task:labels_updated', handleTaskLabelsUpdated);
    socket.on('task:links-changed', handleTaskLabelsUpdated);
    socket.on('project:labels_updated', handleProjectLabelsChanged);
    socket.on('project:versions_updated', handleVersionsChanged);
    socket.on('project:components_updated', handleComponentsChanged);
    socket.on('project:board_settings_updated', handleBoardSettingsChanged);
    socket.on('project:custom_fields_updated', handleCustomFieldsChanged);
    socket.on('sprint:created', handleSprintChange);
    socket.on('sprint:updated', handleSprintChange);
    socket.on('discussion:new_message', handleDiscussionAdded);
    socket.on('bug:created', handleBugChange);
    socket.on('bug:updated', handleBugChange);
    socket.on('bug:status_changed', handleBugChange);
    socket.on('bug:comment_added', handleBugChange);
    socket.on('project:status_changed', handleProjectStatusChanged);

    return () => {
      waiting.forEach((timer) => window.clearTimeout(timer));
      leaveProject(projectId);
      socket.off('task:created', handleTaskChange);
      socket.off('task:updated', handleTaskChange);
      socket.off('task:ranked', handleTaskChange);
      socket.off('task:stage_changed', handleTaskChange);
      socket.off('task:labels_updated', handleTaskLabelsUpdated);
      socket.off('task:links-changed', handleTaskLabelsUpdated);
      socket.off('project:labels_updated', handleProjectLabelsChanged);
      socket.off('project:versions_updated', handleVersionsChanged);
      socket.off('project:components_updated', handleComponentsChanged);
      socket.off('project:board_settings_updated', handleBoardSettingsChanged);
      socket.off('project:custom_fields_updated', handleCustomFieldsChanged);
      socket.off('sprint:created', handleSprintChange);
      socket.off('sprint:updated', handleSprintChange);
      socket.off('discussion:new_message', handleDiscussionAdded);
      socket.off('bug:created', handleBugChange);
      socket.off('bug:updated', handleBugChange);
      socket.off('bug:status_changed', handleBugChange);
      socket.off('bug:comment_added', handleBugChange);
      socket.off('project:status_changed', handleProjectStatusChanged);
    };
  }, [projectId, socket, joinProject, leaveProject]);

  // What is still open before delivery (admin and project manager), kept fresh as the work changes
  useEffect(() => {
    if (!projectId || !isManagerOrAdmin) return;
    let live = true;
    fetchDeliveryReadiness(projectId).then((d) => live && setDelivery(d)).catch(() => live && setDelivery(null));
    return () => {
      live = false;
    };
  }, [projectId, isManagerOrAdmin, tasks, bugs, sprints, project?.project_status]);

  // Load Task Drawer Details
  useEffect(() => {
    if (!selectedDrawerTaskId) {
      setDrawerTaskDetail(null);
      return;
    }
    const loadTask = async () => {
      try {
        const url = isAdmin
          ? `/api/v1/admin/tasks/${selectedDrawerTaskId}`
          : `/api/v1/my-tasks/${selectedDrawerTaskId}`;
        const res = await customFetch<any>(url);
        setDrawerTaskDetail(res?.data || res);
      } catch (err) {
        console.error('Failed to load task drawer details:', err);
      }
    };
    loadTask();
  }, [selectedDrawerTaskId, isAdmin, tasks]);

  // KPI Calculations
  // The employee filter (admin and project manager) narrows every view, not only the board
  const empId = selectedEmpFilter === 'all' ? null : Number(selectedEmpFilter);
  const empTasks = useMemo(() => (empId === null ? tasks : tasks.filter((t) => t.assignees?.some((a) => a.emp_id === empId))), [tasks, empId]);
  const empBugs = useMemo(() => (empId === null ? bugs : bugs.filter((b) => b.assigned_to === empId || b.reported_by === empId || b.qa_assignee_id === empId)), [bugs, empId]);

  const kpiData = useMemo(() => {
    if (!project) return { estHours: 0, actHours: 0, startDate: '', deadline: '', actualEndDate: null };

    const estHours = project.total_estimated_minutes
      ? Math.round(((project.total_estimated_minutes || 0) / 60) * 10) / 10
      : 0;
    const actSeconds = empTasks.reduce((acc, t) => acc + (t.logged_seconds ?? ((t as any).actual_minutes || 0) * 60), 0);
    const actHours = Math.round((actSeconds / 3600) * 10) / 10;

    return {
      estHours,
      actHours,
      startDate: project.start_date ? new Date(project.start_date).toLocaleDateString('en-GB') : '---',
      deadline: project.deadline ? new Date(project.deadline).toLocaleDateString('en-GB') : '---',
      actualEndDate: project.actual_end_date ? new Date(project.actual_end_date).toLocaleDateString('en-GB') : null,
    };
  }, [project, empTasks]);

  // Filtered Tasks
  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (selectedSprintFilter !== 'all' && String(t.sprint_id) !== selectedSprintFilter) {
        return false;
      }
      if (selectedEmpFilter !== 'all') {
        const hasAssignee = t.assignees?.some((a) => String(a.emp_id) === selectedEmpFilter);
        if (!hasAssignee) return false;
      }
      return true;
    });
  }, [tasks, selectedSprintFilter, selectedEmpFilter]);

  // Person-wise Workload Analytics
  const personWiseSummary = useMemo(() => {
    if (!project?.members) return [];
    return project.members
      .filter((m) => selectedEmpFilter === 'all' || String(m.employee_id) === selectedEmpFilter)
      .map((member) => {
        const memberTasks = tasks.filter((t) =>
          t.assignees?.some((a) => a.emp_id === member.employee_id)
        );

        const totalTasks = memberTasks.length;
        const completedTasks = memberTasks.filter((t) => t.stage === 'completed').length;
        const estMinutes = memberTasks.reduce((sum, t) => sum + (t.allocated_minutes || 0), 0);
        // What this person logged themselves; a task shared by two people is not counted twice
        const actSeconds = tasks.reduce((sum, t) => sum + (t.time_by_employee?.find((x) => x.employee_id === member.employee_id)?.seconds ?? 0), 0);

        return {
          emp_id: member.employee_id,
          name: member.name,
          email: member.email,
          role: member.role_in_project || 'Member',
          totalTasks,
          completedTasks,
          estHours: (estMinutes / 60).toFixed(1),
          actHours: (actSeconds / 3600).toFixed(1),
          completionRate: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
        };
      });
  }, [project, tasks, selectedEmpFilter]);

  // Status Update Handlers
  /** Delivery closes the project, so it goes through its own checklist first. */
  const deliverProject = async (reason: string | undefined, force: boolean) => {
    if (!projectId) return;
    await updateProjectStatus(projectId, 'delivered', reason, force);
    await loadProjectData();
  };

  const promptStatusChange = (newStatus: ProjectStatus) => {
    if (newStatus === 'delivered') {
      setDeliverOpen(true);
      return;
    }
    if (['on_hold', 'cancelled'].includes(newStatus)) {
      setTargetStatusChange(newStatus);
      setStatusReason('');
    } else {
      executeStatusUpdate(newStatus);
    }
  };

  const executeStatusUpdate = async (newStatus: ProjectStatus, reason?: string) => {
    if (!projectId) return;
    try {
      setIsSubmittingStatus(true);
      await updateProjectStatus(projectId, newStatus, reason);
      setTargetStatusChange(null);
      setStatusReason('');
      await loadProjectData();
    } catch (err: any) {
      console.error(err);
      alert(err?.detail || err?.message || 'Failed to update project status');
    } finally {
      setIsSubmittingStatus(false);
    }
  };

  // Drag-and-drop Move Stage
  const handleMoveStage = async (
    taskId: number,
    targetStage: TaskStage,
    note?: string,
    holdReason?: string
  ) => {
    setTasks((prev) =>
      prev.map((t) => (t.task_id === taskId ? { ...t, stage: targetStage } : t))
    );

    try {
      const url = isAdmin
        ? `/api/v1/admin/tasks/${taskId}/move`
        : `/api/v1/my-tasks/${taskId}/move`;

      await customFetch(url, {
        method: 'POST',
        body: JSON.stringify({ target_stage: targetStage, note, hold_reason: holdReason }),
        headers: { 'Content-Type': 'application/json' },
      });

      const updated = await fetchSprintTasks(projectId!);
      setTasks(updated);
    } catch (err) {
      console.error('Failed to move stage:', err);
      const reverted = await fetchSprintTasks(projectId!);
      setTasks(reverted);
    }
  };

  // Modals Submit Handlers
  const handleCreateSprint = async (payload: CreateSprintPayload) => {
    if (!projectId) return;
    await createSprint(projectId, payload);
    const updated = await fetchProjectSprints(projectId);
    setSprints(updated);
  };

  const handleCreateTask = async (payload: CreateProjectTaskPayload) => {
    if (!projectId) return;
    await createProjectTask(projectId, payload);
    const updated = await fetchSprintTasks(projectId);
    setTasks(updated);
  };

  const taskUrl = (id: number) => (isAdmin ? `/api/v1/admin/tasks/${id}` : `/api/v1/my-tasks/${id}`);

  const reloadTaskDetail = async (id: number) => {
    const res = await customFetch<any>(taskUrl(id));
    setDrawerTaskDetail(res?.data || res);
  };

  /** Stage change from the issue view. Unlike the board's version this reports failures. */
  const moveStageStrict = async (taskId: number, stage: TaskStage, note?: string, holdReason?: string) => {
    await customFetch(`${taskUrl(taskId)}/move`, {
      method: 'POST',
      body: JSON.stringify({ target_stage: stage, note, hold_reason: holdReason }),
      headers: { 'Content-Type': 'application/json' },
    });
    await refreshPlanning();
    if (selectedDrawerTaskId) await reloadTaskDetail(selectedDrawerTaskId);
  };

  /** Change or clear a start or due date straight from the issue view. */
  const changeDate = async (taskId: number, field: 'start_date' | 'due_date', date: string | null) => {
    await customFetch(taskUrl(taskId), {
      method: 'PATCH',
      body: JSON.stringify({ [field]: date }),
      headers: { 'Content-Type': 'application/json' },
    });
    await refreshPlanning();
    if (selectedDrawerTaskId) await reloadTaskDetail(selectedDrawerTaskId);
  };

  const trackSessionStrict = async (taskId: number, action: 'start' | 'pause' | 'finish', note?: string) => {
    const res = await customFetch(`${taskUrl(taskId)}/work-session`, {
      method: 'POST',
      body: JSON.stringify({ action, note }),
      headers: { 'Content-Type': 'application/json' },
    });
    announceTimerChange(res);
    await refreshPlanning();
    if (selectedDrawerTaskId) await reloadTaskDetail(selectedDrawerTaskId);
  };

  const refreshPlanning = async () => {
    if (!projectId) return;
    const [freshSprints, freshBacklog, freshTasks] = await Promise.all([
      fetchProjectSprints(projectId),
      fetchProjectBacklogSummary(projectId).catch(() => null),
      fetchSprintTasks(projectId),
    ]);
    setSprints(freshSprints);
    if (freshBacklog) setBacklogSummary(freshBacklog);
    setTasks(freshTasks);
  };

  const handleStartSprint = async (sprintId: number, overrides?: StartSprintPayload) => {
    if (!projectId) return;
    await startSprint(projectId, sprintId, overrides ?? {});
    await refreshPlanning();
  };

  const handleCompleteSprint = async (sprintId: number, moveToSprintId: number | null) => {
    if (!projectId) return;
    await completeSprint(projectId, sprintId, moveToSprintId);
    // The finished sprint is no longer the one to look at; show where the unfinished work went.
    setSelectedSprintFilter(moveToSprintId ? String(moveToSprintId) : 'all');
    await refreshPlanning();
  };

  const handleMoveTaskToSprint = async (taskId: number, sprintId: number | null) => {
    if (!projectId) return;
    await moveTaskToSprint(projectId, taskId, sprintId);
    await refreshPlanning();
  };

  const handleRankTask = async (payload: RankProjectTaskPayload) => {
    if (!projectId) return;
    await rankProjectTask(projectId, payload);
    await refreshPlanning();
  };

  const handleCreateBug = async (payload: CreateProjectBugPayload) => {
    if (!projectId) return;
    await createProjectBug(projectId, payload);
    const updated = await fetchProjectBugs(projectId);
    setBugs(updated);
    setTasksSubTab('bugs');
  };

  const issueSprintId = drawerTaskDetail ? tasks.find((t) => t.task_id === drawerTaskDetail.task_id)?.sprint_id : null;
  const issueSprintName = sprints.find((x) => x.sprint_id === issueSprintId)?.sprint_name ?? null;

  // Jira-style navigation: Board and Backlog are two views of the same work
  const navId =
    activeTab === 'tasks' ? (tasksSubTab === 'bugs' ? 'bugs' : boardView === 'list' ? 'backlog' : 'board') : activeTab;

  useEffect(() => {
    if (project && !isManagerOrAdmin && MANAGER_VIEWS.includes(activeTab)) {
      replaceNextAddress.current = true; // this page is not theirs, so Back must not land on it again
      setActiveTab('tasks');
    }
  }, [project, isManagerOrAdmin, activeTab]);

  // The open view, task and bug live in the address. Every change is a step in the browser history, so Back goes to
  // the previous tab (or closes the issue) instead of leaving the project.
  const addressKey = `${searchParams.get('view') ?? 'board'}|${searchParams.get('task') ?? ''}|${searchParams.get('bug') ?? ''}`;
  const screenKey = `${navId}|${selectedDrawerTaskId ?? ''}|${selectedBugId ?? ''}`;
  useEffect(() => {
    const replace = replaceNextAddress.current;
    replaceNextAddress.current = false;
    if (screenKey === addressKey) return;
    writtenAddress.current = screenKey;
    const next = new URLSearchParams(searchParams);
    const put = (key: string, value: string | null) => (value ? next.set(key, value) : next.delete(key));
    put('view', navId === 'board' ? null : navId);
    put('task', selectedDrawerTaskId ? String(selectedDrawerTaskId) : null);
    put('bug', selectedBugId ? String(selectedBugId) : null);
    setSearchParams(next, { replace });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screenKey]);

  // Back, Forward or a link changed the address: show what it says
  useEffect(() => {
    if (addressKey === writtenAddress.current) return;
    writtenAddress.current = addressKey;
    const [view = 'board', task, bug] = addressKey.split('|');
    setSelectedDrawerTaskId(task ? Number(task) : null);
    setSelectedBugId(bug ? Number(bug) : null);
    showView(view in TASK_VIEWS || (OTHER_VIEWS as readonly string[]).includes(view) ? view : 'board');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addressKey]);

  const goNav = (id: string) => {
    setSelectedDrawerTaskId(null);
    showView(id);
  };

  function showView(id: string) {
    if (id === 'board' || id === 'backlog' || id === 'bugs') {
      setActiveTab('tasks');
      setTasksSubTab(id === 'bugs' ? 'bugs' : 'board');
      if (id !== 'bugs') setBoardView(id === 'backlog' ? 'list' : 'board');
    } else {
      setActiveTab(id as typeof activeTab);
    }
  }

  const navGroups: WorkspaceNavGroup[] = [
    {
      title: 'Planning',
      items: [
        { id: 'board', label: 'Board', icon: KanbanSquare },
        { id: 'backlog', label: 'Backlog', icon: ListTodo, badge: filteredTasks.length },
        { id: 'timeline', label: 'Timeline', icon: CalendarRange },
        { id: 'releases', label: 'Releases', icon: Package },
        { id: 'reports', label: 'Reports', icon: BarChart2 },
      ],
    },
    {
      title: 'Work',
      items: [
        { id: 'bugs', label: 'Bugs', icon: Bug, badge: bugs.length },
        { id: 'discussion', label: 'Discussion', icon: MessageSquare, badge: discussions.length },
      ],
    },
    {
      title: 'Project',
      items: [
        { id: 'overview', label: 'Summary', icon: FileText },
        { id: 'details', label: 'Tech & Deployment', icon: Server },
        ...(isManagerOrAdmin ? [{ id: 'timelog', label: 'Time log', icon: Timer }] : []),
        { id: 'activity', label: 'Activity', icon: History, badge: activityLogs.length },
      ],
    },
    ...(isManagerOrAdmin
      ? [
          {
            title: 'Settings',
            items: [
              { id: 'components', label: 'Components', icon: Layers },
              { id: 'custom-fields', label: 'Fields', icon: SlidersHorizontal },
              { id: 'recurring', label: 'Recurring work', icon: Repeat },
              { id: 'automation', label: 'Automation', icon: Zap },
            ],
          },
        ]
      : []),
  ];

  /** Activity grouped by day, newest first, like Jira's activity stream. */
  const activityByDay = (() => {
    const dayLabel = (iso: string) => {
      const d = new Date(iso);
      const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
      const diff = Math.round((startOf(new Date()) - startOf(d)) / 86_400_000);
      if (diff === 0) return 'Today';
      if (diff === 1) return 'Yesterday';
      return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    };
    const groups: Array<{ label: string; items: typeof activityLogs }> = [];
    [...activityLogs]
      .sort((x, y) => +new Date(y.created_at) - +new Date(x.created_at))
      .forEach((log) => {
        const label = dayLabel(log.created_at);
        const last = groups[groups.length - 1];
        if (last && last.label === label) last.items.push(log);
        else groups.push({ label, items: [log] });
      });
    return groups;
  })();

  const openIssue = selectedDrawerTaskId !== null && activeTab === 'tasks';
  const boardTitle = navId === 'board' ? 'Board' : navId === 'backlog' ? 'Backlog' : null;

  return (
    <div className="h-full">
        <div className="flex h-full flex-col overflow-hidden bg-white">
          {isLoading && !project ? (
            <div className="flex-1 flex flex-col items-center justify-center p-12">
              <Spinner className="w-8 h-8 mb-3 text-blue-600" />
              <p className="text-xs text-slate-500 font-medium">Loading project view...</p>
            </div>
          ) : error || !project ? (
            <div className="flex-1 flex flex-col items-center justify-center p-12 text-center">
              <AlertCircle className="w-10 h-10 text-rose-500 mb-3" />
              <h3 className="text-sm font-bold text-slate-900 mb-1">{error || 'Project not found'}</h3>
              <button
                onClick={onClose}
                className="mt-4 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl"
              >
                Close
              </button>
            </div>
          ) : (
            <>
              {/* Jira layout: project sidebar on large screens, tabs on small ones */}
              <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
              <ProjectWorkspaceNav
                projectName={project.project_name}
                projectKey={project.project_key ?? project.project_no}
                subtitle={project.project_type ? `${String(project.project_type).replace(/_/g, ' ')} project` : undefined}
                groups={navGroups}
                activeId={navId}
                onSelect={goNav}
              />

              {/* Page content */}
              <div className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto px-4 pb-6 pt-4 sm:px-6 lg:px-8">
                <header className="flex items-start justify-between gap-x-3">
                  <div className="min-w-0">
                    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-[14px] text-[#5E6C84]">
                      <Link to="/projects" className="hover:text-[#172B4D] hover:underline">Projects</Link>
                      <span aria-hidden>/</span>
                      <span className="flex min-w-0 items-center gap-1.5 lg:hidden">
                        <ProjectTile name={project.project_name} className="h-5 w-5 text-[11px]" />
                        <h2 className="truncate font-medium text-[#42526E]">{project.project_name}</h2>
                      </span>
                      <button type="button" onClick={() => goNav('board')} className="hidden min-w-0 cursor-pointer truncate hover:text-[#172B4D] hover:underline lg:block">
                        {project.project_name}
                      </button>
                    </nav>
                    {boardTitle && !openIssue && <h1 className="mt-1 text-[24px] font-medium leading-8 text-[#172B4D]">{boardTitle}</h1>}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <div className="hidden xl:block [&>*]:!mt-0"><ProjectDateRange project={project} /></div>
                    <ProjectStatusMenu status={project.project_status} canChange={isManagerOrAdmin} onSelect={(st) => promptStatusChange(st)} />
                    <RowActionsMenu
                      id="project-actions-menu"
                      label="Project actions"
                      actions={[
                        { label: 'Project summary', icon: FileText, onClick: () => goNav('overview') },
                        ...(isManagerOrAdmin ? [{ label: 'Edit project', icon: Edit3, onClick: () => setIsEditProjectModalOpen(true) }] : []),
                        { label: 'All projects', icon: X, onClick: onClose },
                      ]}
                    />
                  </div>
                </header>
                {!isManagerOrAdmin && (
                  <p className="flex flex-wrap items-center gap-2 text-[13px] text-[#42526E]">
                    <span className="rounded-[3px] bg-[color:var(--ac-50,#DEEBFF)] px-1.5 py-px text-[12px] font-semibold text-[color:var(--ac-dark,#0747A6)]">Your view</span>
                    {activeTab === 'reports' ? 'Reports cover the work of the whole project team, not only yours.' : 'You see only the work assigned to you in this project.'}
                  </p>
                )}
                {isManagerOrAdmin && (project.members?.length ?? 0) > 1 && (activeTab === 'timeline' || activeTab === 'timelog' || activeTab === 'overview' || (activeTab === 'tasks' && tasksSubTab === 'bugs' && selectedDrawerTaskId === null)) && (
                  <EmployeeFilter
                    people={Array.from(new Map((project.members ?? []).map((m) => [m.employee_id, m])).values()).map((m) => ({ id: m.employee_id, name: m.name, avatar: m.profile_picture }))}
                    value={selectedEmpFilter}
                    onChange={setSelectedEmpFilter}
                  />
                )}
                {/* 1. TAB: TASKS (Image 2 & 3) */}
                {activeTab === 'tasks' && (
                  <div className="space-y-4">
                    {/* If a task is selected, show embedded Task Details view (Image 2) */}
                    {selectedDrawerTaskId !== null && drawerTaskDetail ? (
                      <ProjectIssueView
                        key={drawerTaskDetail.task_id}
                        task={drawerTaskDetail}
                        projectName={project.project_name}
                        sprintName={issueSprintName}
                        isAdmin={isAdmin}
                        canApprove={isManagerOrAdmin}
                        currentEmpId={user?.emp_id}
                        canManage={isManagerOrAdmin}
                        members={mentionable.length ? mentionable : project.members || []}
                        currentUserName={user?.name}
                        currentUserAvatar={(user as { profile_picture?: string | null } | null)?.profile_picture ?? null}
                        onClose={() => setSelectedDrawerTaskId(null)}
                        onEdit={isAdmin ? setEditTask : undefined}
                        onAddChild={setChildOf}
                        onOpenIssue={setSelectedDrawerTaskId}
                        linkedBugs={bugs.filter((b) => b.task_id === drawerTaskDetail.task_id)}
                        onOpenBug={setSelectedBugId}
                        projectDeadline={project.deadline}
                        canEditDates={isAdmin}
                        onChangeDate={changeDate}
                        onMoveStage={moveStageStrict}
                        onTrackWorkSession={trackSessionStrict}
                        onStoryPointsUpdated={() => {
                          void refreshPlanning();
                          if (selectedDrawerTaskId) void reloadTaskDetail(selectedDrawerTaskId);
                        }}
                        onLabelsUpdated={() => {
                          if (!projectId) return;
                          fetchProjectLabels(projectId).then(setProjectLabels).catch(() => {});
                          fetchSprintTasks(projectId).then(setTasks).catch(() => {});
                        }}
                      />
                    ) : (
                      /* Otherwise, show INDIVIDUAL LOGS list view (Image 3) */
                      <div className="space-y-4">
                        {tasksSubTab === 'bugs' && (
                          <div className="flex items-center justify-between gap-3">
                            <h3 className="text-[20px] font-medium text-[#172B4D]">Bugs</h3>
                            <button
                              type="button"
                              onClick={() => setIsBugModalOpen(true)}
                              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[3px] bg-[color:var(--ac-main,#0052CC)] px-3 text-[14px] font-medium text-white transition hover:bg-[color:var(--ac-hover,#0065FF)]"
                            >
                              <Bug className="h-4 w-4" />
                              <span>Report bug</span>
                            </button>
                          </div>
                        )}

                        {/* SUB-VIEW 1: Jira-style sprint board / backlog */}
                        {tasksSubTab === 'board' && (
                          <ProjectSprintBoard
                            projectId={project.project_id}
                            tasks={tasks}
                            sprints={sprints}
                            backlogSummary={backlogSummary}
                            members={project.members ?? []}
                            projectLabels={projectLabels}
                            canManageLabels={isManagerOrAdmin}
                            onLabelsChanged={() => {
                              if (!projectId) return;
                              fetchProjectLabels(projectId).then(setProjectLabels).catch(() => {});
                              fetchSprintTasks(projectId).then(setTasks).catch(() => {});
                            }}
                            canManage={isManagerOrAdmin}
                            isAdmin={isAdmin}
                            canApprove={isManagerOrAdmin}
                            currentEmpId={user?.emp_id}
                            view={boardView}
                            sprintFilter={selectedSprintFilter}
                            onSprintFilter={setSelectedSprintFilter}
                            assigneeFilter={selectedEmpFilter}
                            onAssigneeFilter={setSelectedEmpFilter}
                            onOpenReports={() => goNav('reports')}
                            onOpenTask={setSelectedDrawerTaskId}
                            onAddTask={(sprintId, initialTitle) => {
                              setTaskModalSprintId(sprintId ?? null);
                              setTaskModalInitialTitle(initialTitle);
                              setIsTaskModalOpen(true);
                            }}
                            onAddSprint={() => setIsSprintModalOpen(true)}
                            onMoveStage={handleMoveStage}
                            onStartSprint={handleStartSprint}
                            onCompleteSprint={handleCompleteSprint}
                            onMoveToSprint={handleMoveTaskToSprint}
                            onRankTask={handleRankTask}
                          />
                        )}

                        {/* SUB-VIEW 2: Bugs */}
                        {tasksSubTab === 'bugs' && <ProjectBugsView bugs={empBugs} onOpenBug={setSelectedBugId} scopeNote={isManagerOrAdmin || isQaRoleName(user?.role?.role_name) ? undefined : 'Showing the bugs assigned to you, tested by you or reported by you.'} />}
                      </div>
                    )}
                  </div>
                )}

                {/* 2. TAB: DISCUSSION (WhatsApp Chat Format with Emojis & Tag Notifications) */}
                {activeTab === 'discussion' && (
                  <ProjectComments
                    comments={discussions}
                    members={mentionable.length ? mentionable : project.members || []}
                    onOpenIssue={(key) => {
                      const hit = tasks.find((x) => x.task_code === key);
                      if (!hit) return;
                      setActiveTab('tasks');
                      setTasksSubTab('board');
                      setSelectedDrawerTaskId(hit.task_id);
                    }}
                    currentUserId={user?.emp_id}
                    currentUserName={user?.name}
                    currentUserAvatar={(user as { profile_picture?: string | null } | null)?.profile_picture ?? null}
                    onUploadFile={(file) => uploadDiscussionFile(projectId, file)}
                    onSend={async (message, taggedIds, files) => {
                      await createProjectDiscussion(projectId, message, files, taggedIds);
                      const updated = await fetchProjectDiscussions(projectId);
                      setDiscussions(updated);
                    }}
                  />
                )}

                {/* TAB: TIMELINE */}
                {activeTab === 'timeline' && (
                  <ProjectTimelineView project={project} sprints={sprints} tasks={empTasks} bugs={empBugs} onOpenBug={setSelectedBugId} onOpenIssue={(id) => { setActiveTab('tasks'); setTasksSubTab('board'); setSelectedDrawerTaskId(id); }} canEdit={isManagerOrAdmin} onDatesChanged={() => { if (projectId) void fetchSprintTasks(projectId).then(setTasks).catch(() => undefined); }} />
                )}

                {/* TAB: RELEASES */}
                {activeTab === 'releases' && (
                  <ProjectReleasesView
                    projectId={project.project_id}
                    projectDeadline={project.deadline}
                    projectName={project.project_name}
                    canManage={isManagerOrAdmin}
                    onOpenIssue={(id) => {
                      setActiveTab('tasks');
                      setTasksSubTab('board');
                      setSelectedDrawerTaskId(id);
                    }}
                  />
                )}

                {/* TAB: COMPONENTS */}
                {activeTab === 'components' && (
                  <ProjectComponentsView
                    projectId={project.project_id}
                    canManage={isManagerOrAdmin}
                    members={mentionable.length ? mentionable : project.members || []}
                    onChanged={() => {
                      if (projectId) fetchSprintTasks(projectId).then(setTasks).catch(() => {});
                    }}
                  />
                )}

                {/* TAB: CUSTOM FIELDS */}
                {activeTab === 'custom-fields' && (
                  <ProjectCustomFieldsView
                    projectId={project.project_id}
                    canManage={isManagerOrAdmin}
                  />
                )}

                {/* TAB: RECURRING WORK */}
                {activeTab === 'recurring' && (
                  <ProjectRecurringWorkView
                    projectId={project.project_id}
                    canManage={isManagerOrAdmin}
                    onOpenTask={(id) => {
                      setActiveTab('tasks');
                      setTasksSubTab('board');
                      setSelectedDrawerTaskId(id);
                    }}
                  />
                )}

                {/* TAB: AUTOMATION */}
                {activeTab === 'automation' && (
                  <ProjectAutomationView
                    projectId={project.project_id}
                    members={(project.members ?? []).map((m) => ({
                      emp_id: m.employee_id,
                      name: m.name,
                    }))}
                    canManage={isManagerOrAdmin}
                  />
                )}

                {/* TAB: REPORTS (Burndown, Sprint Report & Velocity — read-only for all project members) */}
                {activeTab === 'reports' && (
                  <ProjectReportsView
                    projectId={project.project_id}
                    sprints={sprints}
                    onOpenBug={setSelectedBugId}
                    onOpenTask={(id) => {
                      setActiveTab('tasks');
                      setTasksSubTab('board');
                      setSelectedDrawerTaskId(id);
                    }}
                  />
                )}

                {/* TAB: TIME LOG (admin and project manager) */}
                {activeTab === 'timelog' && isManagerOrAdmin && (
                  <ProjectTimeReport
                    projectName={project.project_name}
                    sprints={sprints}
                    tasks={empTasks}
                    bugs={empBugs}
                    onOpenIssue={(id) => { setActiveTab('tasks'); setTasksSubTab('board'); setSelectedDrawerTaskId(id); }}
                  />
                )}

                {/* 3. TAB: SUMMARY */}
                {activeTab === 'overview' && (
                  <ProjectSummaryView
                    project={project}
                    tasks={empTasks}
                    kpi={kpiData}
                    workload={personWiseSummary}
                    canEdit={isManagerOrAdmin}
                    canManageTeam={isManagerOrAdmin}
                    onEdit={() => setIsEditProjectModalOpen(true)}
                    delivery={isManagerOrAdmin ? delivery : null}
                    onDeliver={isManagerOrAdmin ? () => setDeliverOpen(true) : undefined}
                  />
                )}

                {/* TAB: TECH STACK & DEPLOYMENT (everyone on the project views; Admin and Project Manager edit) */}
                {activeTab === 'details' && (
                  <ProjectTechDeploymentView
                    project={project}
                    employees={employees}
                    canEdit={isManagerOrAdmin}
                    onSaved={setProject}
                  />
                )}

                {/* 4. TAB: ACTIVITY */}
                {activeTab === 'activity' && (
                  <div className="mx-auto max-w-3xl">
                    <h3 className="mb-4 text-[20px] font-medium text-[#172B4D]">Activity</h3>
                    {activityLogs.length === 0 ? (
                      <div className="rounded-[3px] bg-[#F4F5F7] py-12 text-center text-[14px] text-[#5E6C84]">No activity recorded yet</div>
                    ) : (
                      activityByDay.map((day) => (
                        <section key={day.label} className="mb-6">
                          <h4 className="mb-1 text-[12px] font-bold uppercase tracking-[0.04em] text-[#5E6C84]">{day.label}</h4>
                          <ul className="divide-y divide-[#DFE1E6] border-y border-[#DFE1E6]">
                            {day.items.map((log) => (
                              <li key={log.log_id} className="flex items-start gap-3 py-3">
                                {log.actor_avatar ? (
                                  <img src={log.actor_avatar} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
                                ) : (
                                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[color:var(--ac-main,#0052CC)] text-[12px] font-semibold text-white">
                                    {log.actor_name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?'}
                                  </span>
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="text-[14px] leading-5 text-[#172B4D]">
                                    <b className="font-semibold">{log.actor_name}</b> <span className="text-[#42526E]">{log.description}</span>
                                  </p>
                                  <p className="mt-0.5 text-[12px] text-[#5E6C84]">
                                    {new Date(log.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                                  </p>
                                </div>
                              </li>
                            ))}
                          </ul>
                        </section>
                      ))
                    )}
                  </div>
                )}
              </div>
              </div>
            </>
          )}
        </div>

      {/* Modals */}
      <CreateSprintModal
        projectId={projectId}
        projectStartDate={project?.start_date || ''}
        projectDeadline={project?.deadline || ''}
        isOpen={isSprintModalOpen}
        onClose={() => setIsSprintModalOpen(false)}
        onSubmit={handleCreateSprint}
      />

      <CreateProjectTaskModal
        projectId={projectId}
        projectManagerId={project?.project_manager_id}
        projectMembers={project?.members || []}
        sprints={sprints}
        defaultSprintId={taskModalSprintId}
        projectDeadline={project?.deadline}
        initialTitle={taskModalInitialTitle}
        isOpen={isTaskModalOpen}
        onClose={() => {
          setIsTaskModalOpen(false);
          setTaskModalInitialTitle(undefined);
        }}
        onSubmit={handleCreateTask}
      />

      {deliverOpen && project && (
        <DeliverProjectDialog
          projectId={project.project_id}
          projectName={project.project_name}
          isAdmin={isAdmin}
          onClose={() => setDeliverOpen(false)}
          onConfirm={deliverProject}
        />
      )}

      <AddSubTaskModal
        parent={childOf}
        members={project?.members || []}
        projectDeadline={project?.deadline}
        onClose={() => setChildOf(null)}
        onSubmit={async (payload) => {
          if (!childOf || !projectId) return;
          await addSubTask(projectId, childOf.task_id, payload);
          await refreshPlanning();
          await reloadTaskDetail(childOf.task_id);
        }}
      />

      <TaskFormModal
        isOpen={editTask !== null}
        initialData={editTask}
        title="Edit issue"
        projectDeadline={project?.deadline}
        mode="project"
        taskTypeOptions={[]}
        employees={Array.from(new Map((project?.members || []).map((m) => [m.employee_id, m])).values()).map((m) => ({
          emp_id: m.employee_id,
          name: m.name,
          email: m.email,
          avatar_url: m.profile_picture ?? null,
          role_name: m.role_in_project,
        }))}
        sprintOptions={sprints.map((x) => ({ id: x.sprint_id, label: x.sprint_name }))}
        onClose={() => setEditTask(null)}
        onSubmit={async (data) => {
          if (!editTask) return;
          // The sprint is changed from the backlog; the task update endpoint does not take it
          const { sprint_id: _sprint, ...rest } = data as unknown as Record<string, unknown>;
          await customFetch(taskUrl(editTask.task_id), {
            method: 'PATCH',
            body: JSON.stringify(rest),
            headers: { 'Content-Type': 'application/json' },
          });
          await refreshPlanning();
          if (selectedDrawerTaskId) await reloadTaskDetail(selectedDrawerTaskId);
        }}
      />

      <CreateBugModal
        projectId={projectId}
        projectMembers={project?.members || []}
        tasks={tasks}
        isOpen={isBugModalOpen}
        onClose={() => setIsBugModalOpen(false)}
        onSubmit={handleCreateBug}
      />

      <BugDetailsModal
        projectId={projectId}
        bugId={selectedBugId}
        isOpen={selectedBugId !== null}
        onClose={() => setSelectedBugId(null)}
        onBugUpdated={loadProjectData}
        canEditDates={isManagerOrAdmin}
        members={project?.members ?? []}
        onOpenTask={(id) => {
          setSelectedBugId(null);
          setActiveTab('tasks');
          setTasksSubTab('board');
          setSelectedDrawerTaskId(id);
        }}
      />

      {/* Reason Modal for On-Hold or Cancelled Status */}
      {targetStatusChange && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl p-5 max-w-md w-full shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center gap-2.5 text-amber-600">
              <AlertTriangle className="w-5 h-5" />
              <h4 className="text-sm font-bold text-slate-900">
                Reason Required ({STATUS_CONFIGS[targetStatusChange]?.label})
              </h4>
            </div>
            <textarea
              rows={3}
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
              placeholder="Provide a mandatory reason..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTargetStatusChange(null)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!statusReason.trim() || isSubmittingStatus}
                onClick={() => executeStatusUpdate(targetStatusChange, statusReason.trim())}
                className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl disabled:opacity-50"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Project Modal (Full project form with all fields & member management) */}
      <CreateProjectModal
        isOpen={isEditProjectModalOpen}
        mode="edit"
        canChangeLead={isAdmin}
        initialData={project}
        employees={employees}
        onClose={() => setIsEditProjectModalOpen(false)}
        onSubmit={async (payload) => {
          if (!projectId) return;
          // An error goes back to the form, which shows it and keeps what was typed
          await updateProject(projectId, payload);
          await loadProjectData();
        }}
      />
    </div>
  );
};
