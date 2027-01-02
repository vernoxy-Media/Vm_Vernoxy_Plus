import React, { useEffect, useState } from 'react';
import { LoadingText } from '@/shared/ui/Loader';
import { announceTimerChange } from '@/features/tasks/hooks/use-my-timer';
import { keepPreviousData, useQueryClient } from '@tanstack/react-query';
import { Bug, CheckSquare, LayoutGrid, Zap } from 'lucide-react';
import {
  useMyTasksControllerGetBoard,
  useMyTasksControllerGetSummary,
  useMyTasksControllerGetTaskDetail,
  useTasksControllerGetAssignableEmployees,
  useMyTasksControllerMoveStage,
  useMyTasksControllerTrackWorkSession,
  customFetch,
  type CreateTaskDto,
} from '@vernoxy-pulse/api-client';
import type {
  TaskBoardQueryDto,
  TaskStage,
  TaskBoardResultDto,
  TaskSummaryDto,
  TaskDetailDto,
} from '../types';
import { useLookupsQuery } from '@/features/organization/hooks/use-master-data';
import { TaskFiltersBar } from '../components/TaskFiltersBar';
import { TaskBoard } from '../components/TaskBoard';
import { TaskListView } from '../components/TaskListView';
import { TaskIssuePanel } from '../components/TaskIssuePanel';
import { PRIMARY_BUTTON, TaskPageHeader, TaskStatStrip, UnderlineTabs, ViewSwitch } from '../components/TaskPageChrome';
import { QuickTaskModal } from '../components/QuickTaskModal';
import { QuickCreateInline } from '../components/QuickCreateInline';
import { MyBugsView } from '../components/MyBugsView';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '@/features/auth/context/AuthContext';
import { useSocket } from '@/shared/socket/SocketContext';
import { useDebouncedSearch } from '../hooks/use-debounced-search';
import { TaskManagementPage } from './TaskManagementPage';
import { useManagedProjects } from '../hooks/use-managed-projects';

export const MyTasksView: React.FC<{ initialTaskId?: number | null; onTaskClosed?: () => void }> = ({
  initialTaskId = null,
  onTaskClosed,
}) => {
  const [filters, setFilters] = useState<TaskBoardQueryDto>({});
  const [scopeTab, setScopeTab] = useState<'assigned' | 'watching'>('assigned');
  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(initialTaskId);

  // A link such as /my-tasks?task=12 (from a notification) opens that task, also when the page is already open
  React.useEffect(() => {
    if (initialTaskId !== null) setSelectedTaskId(initialTaskId);
  }, [initialTaskId]);
  const [isQuickTaskOpen, setIsQuickTaskOpen] = useState(false);
  // "Create" in the top bar comes here with ?create=1
  const [createParams, setCreateParams] = useSearchParams();
  useEffect(() => {
    if (createParams.get('create') !== '1') return;
    setIsQuickTaskOpen(true);
    const next = new URLSearchParams(createParams);
    next.delete('create');
    setCreateParams(next, { replace: true });
  }, [createParams, setCreateParams]);
  const { socket } = useSocket();
  const queryClient = useQueryClient();


  // A typed search waits for a pause, and the board that is already on screen stays (dimmed) while the new one loads
  const queryFilters = useDebouncedSearch(filters);
  const boardParams = React.useMemo(
    () => ({
      ...queryFilters,
      ...(scopeTab === 'watching' ? { watching: true } : {}),
    }),
    [queryFilters, scopeTab],
  );
  const { data: rawBoard, refetch: refetchBoard, isError: isBoardError, isFetching: isBoardFetching } = useMyTasksControllerGetBoard(
    boardParams as TaskBoardQueryDto,
    {
      query: { placeholderData: keepPreviousData },
    },
  );
  const board: TaskBoardResultDto | undefined =
    (rawBoard?.data as TaskBoardResultDto | undefined) ?? (rawBoard as unknown as TaskBoardResultDto | undefined);

  const { data: rawSummary, refetch: refetchSummary } = useMyTasksControllerGetSummary();
  const summary: TaskSummaryDto | undefined =
    (rawSummary?.data as TaskSummaryDto | undefined) ?? (rawSummary as unknown as TaskSummaryDto | undefined);

  const { data: taskTypeLookups = [] } = useLookupsQuery('task_type');

  const { data: rawDetail, refetch: refetchDetail } = useMyTasksControllerGetTaskDetail(
    selectedTaskId!,
    { query: { enabled: selectedTaskId !== null } },
  );
  const detailData: TaskDetailDto | null =
    (rawDetail?.data as TaskDetailDto | undefined) ?? (rawDetail as unknown as TaskDetailDto | undefined) ?? null;

  const moveMutation = useMyTasksControllerMoveStage();
  const trackSessionMutation = useMyTasksControllerTrackWorkSession();

  const handleRefresh = () => {
    refetchBoard();
    refetchSummary();
    queryClient.invalidateQueries({ queryKey: ['task-label-options'] });
    if (selectedTaskId !== null) refetchDetail();
  };

  React.useEffect(() => {
    if (!socket) return;
    const handleTaskEvent = () => {
      refetchBoard();
      refetchSummary();
      if (selectedTaskId !== null) refetchDetail();
    };
    const handleLabelEvent = () => {
      handleTaskEvent();
      queryClient.invalidateQueries({ queryKey: ['task-label-options'] });
    };

    socket.on('task:created', handleTaskEvent);
    socket.on('task:stage_changed', handleTaskEvent);
    socket.on('task:updated', handleTaskEvent);
    socket.on('task:assigned', handleTaskEvent);
    socket.on('task:labels_updated', handleLabelEvent);
    socket.on('project:labels_updated', handleLabelEvent);
    socket.on('task:watchers-changed', handleTaskEvent);
    socket.on('task:links-changed', handleTaskEvent);

    return () => {
      socket.off('task:created', handleTaskEvent);
      socket.off('task:stage_changed', handleTaskEvent);
      socket.off('task:updated', handleTaskEvent);
      socket.off('task:assigned', handleTaskEvent);
      socket.off('task:labels_updated', handleLabelEvent);
      socket.off('project:labels_updated', handleLabelEvent);
      socket.off('task:watchers-changed', handleTaskEvent);
      socket.off('task:links-changed', handleTaskEvent);
    };
  }, [socket, selectedTaskId, refetchBoard, refetchSummary, refetchDetail, queryClient]);

  const handleMoveStage = async (taskId: number, targetStage: TaskStage, note?: string, holdReason?: string) => {
    try {
      await moveMutation.mutateAsync({
        id: taskId,
        data: {
          target_stage: targetStage,
          note,
          hold_reason: holdReason,
        },
      });
      handleRefresh();
    } catch (err: unknown) {
      const e = err as { detail?: string; message?: string };
      alert(e.detail || e.message || 'Failed to move task stage');
    }
  };

  const handleTrackWorkSession = async (
    taskId: number,
    action: 'start' | 'pause' | 'finish',
    note?: string,
  ) => {
    try {
      const res = await trackSessionMutation.mutateAsync({
        id: taskId,
        data: {
          action,
          note,
        },
      });
      announceTimerChange(res);
      handleRefresh();
    } catch (err: unknown) {
      const e = err as { detail?: string; message?: string };
      alert(e.detail || e.message || `Failed to ${action} work session`);
    }
  };

  const handleCreateQuickTask = async (data: CreateTaskDto) => {
    try {
      await customFetch('/api/v1/my-tasks/quick-task', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      handleRefresh();
    } catch (err: unknown) {
      const e = err as { detail?: string; message?: string };
      throw new Error(e.detail || e.message || 'Failed to create quick task');
    }
  };

  // 5 KPI Cards aligned with BFD Section 2.1
  const todoOrInProgress =
    summary?.todo_or_in_progress ?? ((summary?.assigned ?? 0) + (summary?.in_progress ?? 0));
  const onHoldCount = summary?.on_hold ?? 0;
  const submittedCount = summary?.submitted ?? (summary?.requested ?? 0);
  const approvedCount = summary?.approved ?? 0;

  const statItems = [
    { label: 'Total', value: summary?.total ?? 0, dot: 'bg-[#42526E]' },
    { label: 'To Do / In Progress', value: todoOrInProgress, dot: 'bg-[color:var(--ac-main,#0052CC)]' },
    { label: 'On Hold', value: onHoldCount, dot: 'bg-[#FF991F]' },
    { label: 'In Review', value: submittedCount, dot: 'bg-[#6554C0]' },
    { label: 'Done', value: approvedCount, dot: 'bg-[#36B37E]' },
  ];

  return (
    <div className="space-y-6">
      <TaskPageHeader crumbs={['Tasks']} title="My tasks">
        <ViewSwitch value={viewMode} onChange={setViewMode} />
        <button type="button" onClick={() => setIsQuickTaskOpen(true)} className={PRIMARY_BUTTON}>
          <Zap className="h-4 w-4" /> Create quick task
        </button>
      </TaskPageHeader>

      <TaskStatStrip items={statItems} />

      <div
        role="tablist"
        aria-label="My tasks scope"
        className="flex items-center gap-1 border-b border-[#DFE1E6]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={scopeTab === 'assigned'}
          onClick={() => setScopeTab('assigned')}
          className={`cursor-pointer border-b-2 px-3 py-2 text-[13px] font-medium transition ${
            scopeTab === 'assigned'
              ? 'border-[#0052CC] text-[#0052CC]'
              : 'border-transparent text-[#5E6C84] hover:text-[#172B4D]'
          }`}
        >
          Assigned to me
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={scopeTab === 'watching'}
          onClick={() => setScopeTab('watching')}
          className={`cursor-pointer border-b-2 px-3 py-2 text-[13px] font-medium transition ${
            scopeTab === 'watching'
              ? 'border-[#0052CC] text-[#0052CC]'
              : 'border-transparent text-[#5E6C84] hover:text-[#172B4D]'
          }`}
        >
          Watching
        </button>
      </div>

      {/* Filter Bar */}
      <TaskFiltersBar
        filters={filters}
        onChange={setFilters}
        taskTypeOptions={taskTypeLookups.map((l) => ({ id: l.id, label: l.label }))}
        showSource
      />

      <QuickCreateInline onCreated={handleRefresh} buttonLabel="Create" />

      {/* Main View: Kanban or List */}
      <div className={isBoardFetching && board ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
      {!board ? (
        <div className="flex h-64 items-center justify-center rounded-2xl bg-white border border-slate-200/80">
          <div className="text-sm font-medium text-slate-400">
            {isBoardError ? 'Could not load tasks. Please try again.' : <LoadingText>Loading your tasks…</LoadingText>}
          </div>
        </div>
      ) : viewMode === 'kanban' ? (
        <TaskBoard
          board={board}
          isAdmin={false}
          onCardClick={(id) => setSelectedTaskId(id)}
          onMoveStage={handleMoveStage}
          onStartWork={(id) => void handleTrackWorkSession(id, 'start')}
        />
      ) : (
        <TaskListView
          board={board}
          isAdmin={false}
          onCardClick={(id) => setSelectedTaskId(id)}
          onMoveStage={handleMoveStage}
          onStartWork={(id) => void handleTrackWorkSession(id, 'start')}
        />
      )}
      </div>

      {/* The task, as a Jira issue */}
      <TaskIssuePanel
        task={detailData || null}
        isOpen={selectedTaskId !== null}
        isAdmin={false}
        heading="My tasks"
        onClose={() => {
          setSelectedTaskId(null);
          onTaskClosed?.();
        }}
        onMoveStage={handleMoveStage}
        onTrackWorkSession={handleTrackWorkSession}
        onLabelsUpdated={handleRefresh}
      />

      {/* Quick Task Modal */}
      <QuickTaskModal
        isOpen={isQuickTaskOpen}
        onClose={() => setIsQuickTaskOpen(false)}
        onSubmit={handleCreateQuickTask}
        taskTypeOptions={taskTypeLookups.map((l) => ({ id: l.id, label: l.label }))}
      />
    </div>
  );
};

export const MyTasksPage: React.FC = () => {
  const { user } = useAuth();
  // Admin = role marked is_admin (same rule as the API).
  const isAdmin = Boolean(user?.access?.can_manage_organization);

  // A Project Manager also gets Task management, limited by the API to the projects they manage.
  const { data: managedProjects = [] } = useManagedProjects(user?.emp_id, !isAdmin);
  const canManageTasks = isAdmin || managedProjects.length > 0;

  const [searchParams, setSearchParams] = useSearchParams();
  const { data: rawEmployees } = useTasksControllerGetAssignableEmployees({ query: { enabled: isAdmin } });
  const people = (Array.isArray(rawEmployees) ? rawEmployees : Array.isArray((rawEmployees as any)?.data) ? (rawEmployees as any).data : []).map((e: any) => ({ id: e.emp_id as number, name: e.name as string, avatar: e.avatar_url as string | null }));
  const currentTab = searchParams.get('tab');
  // ?task=12 opens that task: an Admin's in Task management (it can open any task), anyone else's in My tasks
  const linkedTaskId = Number(searchParams.get('task')) || null;
  const linkedBugId = Number(searchParams.get('bug')) || null;
  const activeTab =
    currentTab === 'bugs'
      ? 'bugs'
      : (canManageTasks && currentTab === 'management') || (isAdmin && linkedTaskId !== null && currentTab !== 'my-tasks')
        ? 'management'
        : 'my-tasks';

  const handleTabChange = (tab: 'my-tasks' | 'bugs' | 'management') => {
    if (tab === 'my-tasks') setSearchParams({});
    else setSearchParams({ tab });
  };

  // Closing the linked task drops ?task from the address, so a reload does not open it again
  const clearLinkedTask = () => {
    if (!searchParams.has('task')) return;
    const next = new URLSearchParams(searchParams);
    next.delete('task');
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="space-y-6">
      <UnderlineTabs
        tabs={[
          { id: 'my-tasks', label: 'My tasks', icon: CheckSquare },
          { id: 'bugs', label: 'My bugs', icon: Bug },
          ...(canManageTasks ? [{ id: 'management', label: 'Task management', icon: LayoutGrid }] : []),
        ]}
        value={activeTab}
        onChange={(id) => handleTabChange(id as 'my-tasks' | 'bugs' | 'management')}
      />

      {/* Tab Content */}
      {activeTab === 'management' && canManageTasks ? (
        <TaskManagementPage
          initialTaskId={linkedTaskId}
          onTaskClosed={clearLinkedTask}
          managedProjects={isAdmin ? undefined : managedProjects}
        />
      ) : activeTab === 'bugs' ? (
        <MyBugsView isAdmin={isAdmin} people={people} linkedBugId={linkedBugId} />
      ) : (
        <MyTasksView initialTaskId={linkedTaskId} onTaskClosed={clearLinkedTask} />
      )}
    </div>
  );
};

