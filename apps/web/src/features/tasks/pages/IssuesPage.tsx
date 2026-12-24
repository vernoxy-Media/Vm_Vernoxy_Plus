import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@vernoxy-pulse/api-client';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bookmark,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Filter,
  FolderKanban,
  Lock,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  useMyTasksControllerGetTaskDetail,
  useMyTasksControllerMoveStage,
  useMyTasksControllerTrackWorkSession,
  type TaskDetailDto,
} from '@vernoxy-pulse/api-client';
import { useAuth } from '@/features/auth/context/AuthContext';
import { FilterButton } from '@/shared/ui/FilterButton';
import { JiraAvatar } from '@/shared/ui/JiraAvatar';
import {
  JBanner,
  JField,
  J_BTN_DANGER,
  J_BTN_PRIMARY,
  J_BTN_SUBTLE,
  J_INPUT,
  JiraModal,
} from '@/shared/ui/JiraModal';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { parseApiError } from '@/shared/utils/api-error';
import { useSocket } from '@/shared/socket/SocketContext';
import {
  createSavedFilter,
  deleteSavedFilter,
  exportIssuesFile,
  fetchIssueFilterOptions,
  fetchSavedFilters,
  searchIssues,
  setSavedFilterStar,
  updateSavedFilter,
  type IssueSearchItem,
  type SavedFilterItem,
} from '../api/issue-search.api';
import { IssueTypeIcon } from '../components/IssueTypeIcon';
import { TaskIssuePanel } from '../components/TaskIssuePanel';
import { fetchProjectCustomFields } from '@/features/projects/api/custom-fields.api';
import { CustomFieldMoreFilters } from '@/features/projects/components/CustomFieldMoreFilters';
import {
  decodeCustomFieldFiltersFromUrl,
  encodeCustomFieldFiltersToUrl,
} from '@/features/projects/utils/custom-fields';
import type { TaskStage } from '../types';
import {
  clearIssueSearchCriteria,
  countActiveIssueFilters,
  parseIssueSearchParams,
  serializeIssueSearchParams,
  type IssueSearchCriteria,
  type IssueSearchSortBy,
  type IssueSearchState,
} from '../utils/issue-search-params';
import { STAGE_LOZENGE, STAGE_NAME } from '../utils/stage-labels';

const PRIORITY_STYLES: Record<string, string> = {
  critical: 'bg-[#FFEBE6] text-[#BF2600]',
  high: 'bg-[#FFFAE6] text-[#974F0C]',
  medium: 'bg-[#DEEBFF] text-[#0747A6]',
  low: 'bg-[#F4F5F7] text-[#42526E]',
};

const STAGE_LABELS: Record<string, string> = {
  ...STAGE_NAME,
  in_qa: 'In QA',
};

const STAGE_PILLS: Record<string, string> = {
  ...STAGE_LOZENGE,
  in_qa: 'bg-[#E6FCFF] text-[#006644]',
};

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

interface FilterFormModalProps {
  mode: 'create' | 'edit';
  initial?: SavedFilterItem | null;
  criteria: IssueSearchCriteria;
  projects: Array<{ project_id: number; project_no: string; project_name: string }>;
  onClose: () => void;
  onSaved: (item: SavedFilterItem) => void;
}

const SavedFilterModal: React.FC<FilterFormModalProps> = ({
  mode,
  initial,
  criteria,
  projects,
  onClose,
  onSaved,
}) => {
  const [name, setName] = useState(initial?.name ?? '');
  const [shareScope, setShareScope] = useState<'private' | 'project'>(
    initial?.share_scope ?? 'private',
  );
  const [projectId, setProjectId] = useState<string>(
    initial?.project_id ? String(initial.project_id) : criteria.project_id ? String(criteria.project_id) : '',
  );
  const [updateCriteria, setUpdateCriteria] = useState(mode === 'create');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Filter name is required.');
      return;
    }
    if (shareScope === 'project' && !projectId) {
      setError('Select a project to share this filter with.');
      return;
    }

    setSaving(true);
    try {
      const saved =
        mode === 'create'
          ? await createSavedFilter({
              name: trimmed,
              share_scope: shareScope,
              project_id: shareScope === 'project' ? Number(projectId) : null,
              criteria,
            })
          : await updateSavedFilter(initial!.filter_id, {
              name: trimmed,
              share_scope: shareScope,
              project_id: shareScope === 'project' ? Number(projectId) : null,
              ...(updateCriteria ? { criteria } : {}),
            });
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(parseApiError(err, 'Failed to save filter.').message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <JiraModal
      title={mode === 'create' ? 'Save filter' : 'Edit filter'}
      onClose={onClose}
      onSubmit={handleSubmit}
      size="sm"
      footer={
        <>
          <button type="button" onClick={onClose} className={J_BTN_SUBTLE} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className={J_BTN_PRIMARY} disabled={saving}>
            {saving ? 'Saving…' : mode === 'create' ? 'Save filter' : 'Update filter'}
          </button>
        </>
      }
    >
      {error && <JBanner tone="error">{error}</JBanner>}
      <JField label="Filter name" required htmlFor="saved-filter-name">
        <input
          id="saved-filter-name"
          type="text"
          className={J_INPUT}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. High-priority sprint bugs"
          maxLength={100}
          autoFocus
        />
      </JField>
      <JField label="Access & sharing">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setShareScope('private')}
            className={`flex cursor-pointer items-center gap-2 rounded-[3px] border px-3 py-2 text-left text-[13px] transition ${
              shareScope === 'private'
                ? 'border-[color:var(--ac-main,#0052CC)] bg-[color:var(--ac-50,#DEEBFF)] font-semibold text-[color:var(--ac-dark,#0747A6)]'
                : 'border-[#DFE1E6] bg-white text-[#42526E] hover:bg-[#F4F5F7]'
            }`}
          >
            <Lock className="h-4 w-4 shrink-0" />
            <span>Private</span>
          </button>
          <button
            type="button"
            onClick={() => setShareScope('project')}
            className={`flex cursor-pointer items-center gap-2 rounded-[3px] border px-3 py-2 text-left text-[13px] transition ${
              shareScope === 'project'
                ? 'border-[color:var(--ac-main,#0052CC)] bg-[color:var(--ac-50,#DEEBFF)] font-semibold text-[color:var(--ac-dark,#0747A6)]'
                : 'border-[#DFE1E6] bg-white text-[#42526E] hover:bg-[#F4F5F7]'
            }`}
          >
            <Users className="h-4 w-4 shrink-0" />
            <span>Project</span>
          </button>
        </div>
      </JField>
      {shareScope === 'project' && (
        <JField label="Project" required>
          <SearchSelect
            value={projectId}
            onChange={setProjectId}
            placeholder="Select a project…"
            options={projects.map((p) => ({
              value: String(p.project_id),
              label: `${p.project_no} — ${p.project_name}`,
            }))}
          />
        </JField>
      )}
      {mode === 'edit' && (
        <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[#42526E]">
          <input
            type="checkbox"
            checked={updateCriteria}
            onChange={(e) => setUpdateCriteria(e.target.checked)}
            className="h-4 w-4 rounded border-[#DFE1E6]"
          />
          <span>Overwrite saved filter criteria with current search filters</span>
        </label>
      )}
    </JiraModal>
  );
};

export const IssuesPage: React.FC = () => {
  const { user } = useAuth();
  const { socket } = useSocket();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const state = useMemo(() => parseIssueSearchParams(searchParams), [searchParams]);
  const [searchDraft, setSearchDraft] = useState(state.q ?? '');
  const [showFiltersSidebar, setShowFiltersSidebar] = useState(false);
  const [mobileFilterSheetOpen, setMobileFilterSheetOpen] = useState(false);
  const [dateMenuOpen, setDateMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [activeFilterId, setActiveFilterId] = useState<number | null>(() => {
    const raw = searchParams.get('filter_id');
    const n = raw ? Number(raw) : NaN;
    return Number.isInteger(n) && n > 0 ? n : null;
  });
  const [filterModal, setFilterModal] = useState<{
    mode: 'create' | 'edit';
    filter?: SavedFilterItem;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SavedFilterItem | null>(null);
  const [actionBanner, setActionBanner] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  // Sync draft text when URL q changes externally (e.g. clicking a saved filter or back/forward)
  useEffect(() => {
    setSearchDraft(state.q ?? '');
  }, [state.q]);

  // Focus search input when navigated here via '/' shortcut or custom event
  useEffect(() => {
    if (searchParams.get('focus') === '1') {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
      const next = new URLSearchParams(searchParams);
      next.delete('focus');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const [shortcutTaskId, setShortcutTaskId] = useState<number | null>(null);

  useEffect(() => {
    const onFocusReq = () => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    };
    window.addEventListener('vernoxy:focus-issues-search', onFocusReq);
    return () => window.removeEventListener('vernoxy:focus-issues-search', onFocusReq);
  }, []);

  // Debounce free-text search input to URL
  useEffect(() => {
    const trimmed = searchDraft.trim() || undefined;
    if (trimmed === state.q) return;
    const t = window.setTimeout(() => {
      const nextState: IssueSearchState = { ...state, q: trimmed, page: 1 };
      const sp = serializeIssueSearchParams(nextState);
      if (activeFilterId) sp.set('filter_id', String(activeFilterId));
      setSearchParams(sp, { replace: true });
    }, 280);
    return () => window.clearTimeout(t);
  }, [searchDraft, state, activeFilterId, setSearchParams]);

  const dateMenuRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (dateMenuRef.current && !dateMenuRef.current.contains(e.target as Node)) {
        setDateMenuOpen(false);
      }
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  const { data: projectCustomFields = [] } = useQuery({
    queryKey: ['project-custom-fields', state.project_id, 'active'],
    queryFn: () => fetchProjectCustomFields(state.project_id!, false),
    enabled: Boolean(state.project_id),
    staleTime: 30_000,
  });

  const updateCriteria = useCallback(
    (patch: Partial<IssueSearchState>, resetPage = true) => {
      const next: IssueSearchState = {
        ...state,
        ...patch,
        page: resetPage ? 1 : (patch.page ?? state.page),
      };
      const sp = serializeIssueSearchParams(next);
      if (activeFilterId) sp.set('filter_id', String(activeFilterId));
      setSearchParams(sp);
    },
    [state, activeFilterId, setSearchParams],
  );

  const selectedTaskId = useMemo(() => {
    if (!state.task) return null;
    const n = Number(state.task);
    return Number.isInteger(n) && n > 0 ? n : null;
  }, [state.task]);

  const openTask = useCallback(
    (taskId: number | null) => {
      const next: IssueSearchState = { ...state, task: taskId ? String(taskId) : undefined };
      const sp = serializeIssueSearchParams(next);
      if (activeFilterId) sp.set('filter_id', String(activeFilterId));
      setSearchParams(sp);
    },
    [state, activeFilterId, setSearchParams],
  );

  const {
    data: searchResult,
    isLoading,
    isFetching,
    error: searchError,
    refetch: refetchIssues,
  } = useQuery({
    queryKey: ['issues-search', state],
    queryFn: () => searchIssues(state),
    placeholderData: keepPreviousData,
  });

  const { data: filterOptions } = useQuery({
    queryKey: ['issues-filter-options'],
    queryFn: fetchIssueFilterOptions,
    staleTime: 60_000,
  });

  const { data: savedFilters = [], refetch: refetchFilters } = useQuery({
    queryKey: ['saved-filters'],
    queryFn: fetchSavedFilters,
  });

  // Realtime refresh when tasks change
  useEffect(() => {
    if (!socket) return;
    const onTaskChange = () => {
      void refetchIssues();
    };
    socket.on('task:updated', onTaskChange);
    socket.on('task:created', onTaskChange);
    socket.on('task:stage_changed', onTaskChange);
    return () => {
      socket.off('task:updated', onTaskChange);
      socket.off('task:created', onTaskChange);
      socket.off('task:stage_changed', onTaskChange);
    };
  }, [socket, refetchIssues]);

  // Task detail panel wiring
  const { data: rawDetail, refetch: refetchDetail } = useMyTasksControllerGetTaskDetail(
    selectedTaskId ?? 0,
    { query: { enabled: selectedTaskId !== null } },
  );
  const detailData =
    ((rawDetail as unknown as { data?: TaskDetailDto })?.data ??
      (rawDetail as unknown as TaskDetailDto | undefined)) ??
    null;

  const moveStageMutation = useMyTasksControllerMoveStage();
  const trackWorkMutation = useMyTasksControllerTrackWorkSession();

  const handleMoveStage = useCallback(
    async (taskId: number, stage: TaskStage, note?: string, holdReason?: string) => {
      await moveStageMutation.mutateAsync({
        id: taskId,
        data: { target_stage: stage as any, note, hold_reason: holdReason },
      });
      await Promise.all([refetchDetail(), refetchIssues()]);
    },
    [moveStageMutation, refetchDetail, refetchIssues],
  );

  const handleTrackWorkSession = useCallback(
    async (taskId: number, action: 'start' | 'pause' | 'finish', note?: string) => {
      await trackWorkMutation.mutateAsync({
        id: taskId,
        data: { action: action as any, note },
      });
      await Promise.all([refetchDetail(), refetchIssues()]);
    },
    [trackWorkMutation, refetchDetail, refetchIssues],
  );

  const activeFilter = useMemo(
    () => savedFilters.find((f) => f.filter_id === activeFilterId) ?? null,
    [savedFilters, activeFilterId],
  );

  const applySavedFilter = (filter: SavedFilterItem) => {
    setActiveFilterId(filter.filter_id);
    const next: IssueSearchState = {
      ...filter.criteria,
      sort_by: filter.criteria.sort_by ?? 'updated_at',
      sort_dir: filter.criteria.sort_dir ?? 'desc',
      page: 1,
      page_size: state.page_size,
    };
    const sp = serializeIssueSearchParams(next);
    sp.set('filter_id', String(filter.filter_id));
    setSearchParams(sp);
  };

  const handleToggleStar = async (filter: SavedFilterItem) => {
    try {
      await setSavedFilterStar(filter.filter_id, !filter.is_starred);
      await qc.invalidateQueries({ queryKey: ['saved-filters'] });
    } catch (err) {
      setActionBanner({ tone: 'error', text: parseApiError(err, 'Failed to update star.').message });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteSavedFilter(deleteTarget.filter_id);
      if (activeFilterId === deleteTarget.filter_id) setActiveFilterId(null);
      setDeleteTarget(null);
      await qc.invalidateQueries({ queryKey: ['saved-filters'] });
      setActionBanner({ tone: 'success', text: 'Saved filter deleted.' });
    } catch (err) {
      setActionBanner({ tone: 'error', text: parseApiError(err, 'Failed to delete filter.').message });
    }
  };

  const handleExport = async (format: 'xlsx' | 'csv') => {
    setExportMenuOpen(false);
    setExporting(true);
    setActionBanner(null);
    try {
      await exportIssuesFile(state, format);
    } catch (err) {
      setActionBanner({ tone: 'error', text: parseApiError(err, 'Export failed.').message });
    } finally {
      setExporting(false);
    }
  };

  const toggleSort = (col: IssueSearchSortBy) => {
    const nextDir =
      state.sort_by === col ? (state.sort_dir === 'asc' ? 'desc' : 'asc') : col === 'due_date' || col === 'task_code' || col === 'title' ? 'asc' : 'desc';
    updateCriteria({ sort_by: col, sort_dir: nextDir });
  };

  const activeFilterCount = countActiveIssueFilters(state);
  const items = searchResult?.items ?? [];

  useEffect(() => {
    const isAdmin = Boolean(user?.access?.can_manage_organization);
    const onNav = (e: Event) => {
      const dir = (e as CustomEvent<{ direction?: 1 | -1 }>).detail?.direction ?? 1;
      if (items.length === 0) return;
      const idx = items.findIndex((x) => x.task_id === shortcutTaskId);
      const nextIdx =
        idx === -1
          ? dir > 0
            ? 0
            : items.length - 1
          : Math.max(0, Math.min(items.length - 1, idx + dir));
      const nextId = items[nextIdx]?.task_id ?? null;
      setShortcutTaskId(nextId);
      if (nextId != null) {
        requestAnimationFrame(() => {
          document
            .querySelector<HTMLElement>(`[data-shortcut-task-id="${nextId}"]`)
            ?.scrollIntoView({ block: 'nearest' });
        });
      }
    };
    const onOpen = () => {
      if (shortcutTaskId != null) openTask(shortcutTaskId);
    };
    const onAssignMe = async () => {
      if (document.querySelector('[data-issue-view="true"]')) return;
      if (shortcutTaskId == null) return;
      const item = items.find((x) => x.task_id === shortcutTaskId);
      if (!item) return;
      if (!isAdmin) {
        window.dispatchEvent(
          new CustomEvent('vernoxy:toast', {
            detail: { message: 'Only Admin or the project manager can assign this issue.', tone: 'error' },
          }),
        );
        return;
      }
      if (!user?.emp_id) return;
      try {
        await customFetch(`/api/v1/admin/tasks/${item.task_id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assignee_ids: [user.emp_id] }),
        });
        window.dispatchEvent(
          new CustomEvent('vernoxy:toast', {
            detail: { message: `Assigned ${item.task_code} to you.`, tone: 'info' },
          }),
        );
        void qc.invalidateQueries({ queryKey: ['issues-search'] });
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
  }, [items, shortcutTaskId, user, qc]);
  const total = searchResult?.total ?? 0;
  const totalPages = searchResult?.total_pages ?? 0;
  const startIdx = total === 0 ? 0 : (state.page - 1) * state.page_size + 1;
  const endIdx = Math.min(total, state.page * state.page_size);

  // Scoped dropdown options based on selected project (when one is picked)
  const epicsForDropdown = useMemo(() => {
    const all = filterOptions?.epics ?? [];
    return state.project_id ? all.filter((e) => e.project_id === state.project_id) : all;
  }, [filterOptions, state.project_id]);

  const sprintsForDropdown = useMemo(() => {
    const all = filterOptions?.sprints ?? [];
    return state.project_id ? all.filter((s) => s.project_id === state.project_id) : all;
  }, [filterOptions, state.project_id]);

  const versionsForDropdown = useMemo(() => {
    const all = filterOptions?.fix_versions ?? [];
    return state.project_id ? all.filter((v) => v.project_id === state.project_id) : all;
  }, [filterOptions, state.project_id]);

  const componentsForDropdown = useMemo(() => {
    const all = filterOptions?.components ?? [];
    return state.project_id ? all.filter((c) => c.project_id === state.project_id) : all;
  }, [filterOptions, state.project_id]);

  const hasDateFilter = Boolean(
    state.due_from ||
      state.due_to ||
      state.created_from ||
      state.created_to ||
      state.updated_from ||
      state.updated_to,
  );

  const renderSortIcon = (col: IssueSearchSortBy) => {
    if (state.sort_by !== col) return <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />;
    return state.sort_dir === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-[color:var(--ac-main,#0052CC)]" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-[color:var(--ac-main,#0052CC)]" />
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-[1600px] min-w-0 flex-col gap-4 px-3 py-4 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowFiltersSidebar((v) => !v)}
            className="hidden cursor-pointer items-center gap-1.5 rounded-[3px] border border-[#DFE1E6] bg-white px-2.5 py-1.5 text-[13px] font-medium text-[#42526E] hover:bg-[#F4F5F7] lg:inline-flex"
            title="Toggle saved filters panel"
          >
            <Bookmark className="h-4 w-4" />
            <span>Saved filters</span>
            <span className="rounded-full bg-[#EBECF0] px-1.5 text-[11px] font-semibold text-[#172B4D]">
              {savedFilters.length}
            </span>
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-[20px] font-semibold tracking-tight text-[#172B4D]">
                {activeFilter ? activeFilter.name : 'Issues'}
              </h1>
              <span className="rounded-full bg-[#EBECF0] px-2 py-0.5 text-[12px] font-semibold text-[#42526E]">
                {total}
              </span>
            </div>
            <p className="text-[12px] text-[#5E6C84]">
              Search across every project you can access. Press <kbd className="rounded border border-[#DFE1E6] bg-[#F4F5F7] px-1 py-0.5 font-mono text-[11px]">/</kbd> anywhere to search.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeFilter && activeFilter.can_edit && (
            <button
              type="button"
              onClick={() => setFilterModal({ mode: 'edit', filter: activeFilter })}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[3px] border border-[#DFE1E6] bg-white px-2.5 text-[13px] font-medium text-[#42526E] hover:bg-[#F4F5F7]"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit filter</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setFilterModal({ mode: 'create' })}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[3px] bg-[color:var(--ac-50,#DEEBFF)] px-3 text-[13px] font-medium text-[color:var(--ac-dark,#0747A6)] hover:bg-[#CCE0FF]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Save filter</span>
          </button>

          {/* Export dropdown */}
          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              disabled={exporting}
              onClick={() => setExportMenuOpen((v) => !v)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[3px] border border-[#DFE1E6] bg-white px-3 text-[13px] font-medium text-[#42526E] hover:bg-[#F4F5F7] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{exporting ? 'Exporting…' : 'Export'}</span>
            </button>
            {exportMenuOpen && (
              <div className="absolute right-0 z-30 mt-1 w-44 rounded-[3px] border border-[#DFE1E6] bg-white py-1 shadow-[0_4px_12px_rgba(9,30,66,0.18)]">
                <button
                  type="button"
                  onClick={() => void handleExport('xlsx')}
                  className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-[13px] text-[#172B4D] hover:bg-[#F4F5F7]"
                >
                  Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => void handleExport('csv')}
                  className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-[13px] text-[#172B4D] hover:bg-[#F4F5F7]"
                >
                  CSV (.csv)
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {actionBanner && (
        <JBanner tone={actionBanner.tone}>
          <div className="flex items-center justify-between gap-2">
            <span>{actionBanner.text}</span>
            <button
              type="button"
              onClick={() => setActionBanner(null)}
              className="cursor-pointer text-current opacity-70 hover:opacity-100"
              aria-label="Dismiss"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </JBanner>
      )}

      {/* Quick saved-filters strip when rail is collapsed */}
      {savedFilters.length > 0 && !showFiltersSidebar && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-[#5E6C84]">
            Saved:
          </span>
          {savedFilters.slice(0, 6).map((sf) => {
            const active = activeFilterId === sf.filter_id;
            return (
              <div
                key={sf.filter_id}
                className={`inline-flex items-center gap-1 rounded-[3px] border px-2 py-0.5 text-[12px] ${
                  active
                    ? 'border-[color:var(--ac-main,#0052CC)] bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-dark,#0747A6)]'
                    : 'border-[#DFE1E6] bg-white text-[#42526E] hover:bg-[#F4F5F7]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void handleToggleStar(sf)}
                  aria-label={sf.is_starred ? `Unstar ${sf.name}` : `Star ${sf.name}`}
                  className="cursor-pointer text-[#FFAB00] hover:scale-110"
                >
                  <Star className={`h-3 w-3 ${sf.is_starred ? 'fill-[#FFAB00]' : 'text-[#A5ADBA]'}`} />
                </button>
                <button
                  type="button"
                  onClick={() => applySavedFilter(sf)}
                  className="cursor-pointer font-medium"
                >
                  {sf.name}
                </button>
                {sf.share_scope === 'project' && sf.project_no && (
                  <span className="rounded bg-[#EBECF0] px-1 text-[10px] text-[#5E6C84]">
                    {sf.project_no}
                  </span>
                )}
              </div>
            );
          })}
          {savedFilters.length > 6 && (
            <button
              type="button"
              onClick={() => setShowFiltersSidebar(true)}
              className="cursor-pointer text-[12px] font-medium text-[color:var(--ac-main,#0052CC)] hover:underline"
            >
              +{savedFilters.length - 6} more
            </button>
          )}
        </div>
      )}

      <div className="flex min-w-0 gap-4">
        {/* Saved filters desktop sidebar */}
        {showFiltersSidebar && (
          <aside className="hidden w-64 shrink-0 rounded-[3px] border border-[#DFE1E6] bg-white p-3 lg:block">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[12px] font-bold uppercase tracking-wide text-[#5E6C84]">
                Saved filters
              </span>
              <button
                type="button"
                onClick={() => setShowFiltersSidebar(false)}
                className="cursor-pointer rounded p-0.5 text-[#5E6C84] hover:bg-[#F4F5F7]"
                aria-label="Hide saved filters"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {savedFilters.length === 0 ? (
              <p className="py-4 text-center text-[12px] text-[#5E6C84]">
                No saved filters yet. Set your criteria and click Save filter.
              </p>
            ) : (
              <ul className="space-y-1">
                {savedFilters.map((sf) => {
                  const active = activeFilterId === sf.filter_id;
                  return (
                    <li
                      key={sf.filter_id}
                      className={`group flex items-center justify-between gap-1 rounded-[3px] px-2 py-1.5 text-[13px] ${
                        active
                          ? 'bg-[color:var(--ac-50,#DEEBFF)] font-medium text-[color:var(--ac-dark,#0747A6)]'
                          : 'text-[#172B4D] hover:bg-[#F4F5F7]'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleToggleStar(sf)}
                          aria-label={sf.is_starred ? `Unstar ${sf.name}` : `Star ${sf.name}`}
                          className="shrink-0 cursor-pointer"
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${
                              sf.is_starred ? 'fill-[#FFAB00] text-[#FFAB00]' : 'text-[#A5ADBA] hover:text-[#FFAB00]'
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => applySavedFilter(sf)}
                          className="min-w-0 flex-1 cursor-pointer truncate text-left"
                          title={sf.name}
                        >
                          {sf.name}
                        </button>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5 opacity-80 group-hover:opacity-100">
                        {sf.can_edit && (
                          <button
                            type="button"
                            onClick={() => setFilterModal({ mode: 'edit', filter: sf })}
                            aria-label={`Edit ${sf.name}`}
                            className="cursor-pointer rounded p-1 text-[#5E6C84] hover:bg-white hover:text-[#172B4D]"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        )}
                        {sf.can_delete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(sf)}
                            aria-label={`Delete ${sf.name}`}
                            className="cursor-pointer rounded p-1 text-[#5E6C84] hover:bg-white hover:text-[#DE350B]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>
        )}

        {/* Main area */}
        <div className="min-w-0 flex-1 space-y-3">
          {/* Search input & Jira-style FilterButtons */}
          <div className="rounded-[3px] border border-[#DFE1E6] bg-white p-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1 sm:max-w-[320px]">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5E6C84]" />
                <input
                  id="issues-search-input"
                  ref={searchInputRef}
                  type="text"
                  value={searchDraft}
                  onChange={(e) => setSearchDraft(e.target.value)}
                  placeholder="Search key, summary, description…"
                  className="h-8 w-full rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] pl-8 pr-7 text-[13px] text-[#172B4D] placeholder:text-[#7A869A] focus:border-[color:var(--ac-400,#4C9AFF)] focus:bg-white focus:outline-none"
                />
                {searchDraft && (
                  <button
                    type="button"
                    onClick={() => setSearchDraft('')}
                    aria-label="Clear search text"
                    className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer text-[#5E6C84] hover:text-[#172B4D]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Mobile filter trigger */}
              <button
                type="button"
                onClick={() => setMobileFilterSheetOpen(true)}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[3px] border border-[#DFE1E6] bg-[#F4F5F7] px-2.5 text-[13px] font-medium text-[#42526E] md:hidden"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="rounded-full bg-[color:var(--ac-main,#0052CC)] px-1.5 text-[11px] font-semibold text-white">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              {/* Desktop FilterButtons */}
              <div className="hidden flex-wrap items-center gap-1.5 md:flex">
                <FilterButton
                  label="Project"
                  value={state.project_id ? String(state.project_id) : ''}
                  onChange={(v) =>
                    updateCriteria({
                      project_id: v ? Number(v) : undefined,
                      epic_id: undefined,
                      sprint_id: undefined,
                      fix_version_id: undefined,
                      component_id: undefined,
                    })
                  }
                  options={(filterOptions?.projects ?? []).map((p) => ({
                    value: String(p.project_id),
                    label: `${p.project_no} — ${p.project_name}`,
                  }))}
                />
                <FilterButton
                  label="Type"
                  value={state.issue_type ?? ''}
                  onChange={(v) => updateCriteria({ issue_type: v || undefined })}
                  options={[
                    { value: 'story', label: 'Story' },
                    { value: 'task', label: 'Task' },
                    { value: 'bug', label: 'Bug' },
                    { value: 'subtask', label: 'Sub-task' },
                  ]}
                />
                <FilterButton
                  label="Status"
                  value={state.stage ?? ''}
                  onChange={(v) => updateCriteria({ stage: v || undefined })}
                  options={[
                    { value: 'assigned', label: 'To Do' },
                    { value: 'in_progress', label: 'In Progress' },
                    { value: 'in_qa', label: 'In QA' },
                    { value: 'hold', label: 'On Hold' },
                    { value: 'requested', label: 'In Review' },
                    { value: 'completed', label: 'Done' },
                  ]}
                />
                <FilterButton
                  label="Assignee"
                  value={state.assignee_id ? String(state.assignee_id) : ''}
                  onChange={(v) => updateCriteria({ assignee_id: v ? Number(v) : undefined })}
                  options={(filterOptions?.people ?? []).map((p) => ({
                    value: String(p.emp_id),
                    label: p.name,
                  }))}
                />
                <FilterButton
                  label="Reporter"
                  value={state.reporter_id ? String(state.reporter_id) : ''}
                  onChange={(v) => updateCriteria({ reporter_id: v ? Number(v) : undefined })}
                  options={(filterOptions?.people ?? []).map((p) => ({
                    value: String(p.emp_id),
                    label: p.name,
                  }))}
                />
                <FilterButton
                  label="QA"
                  value={state.qa_assignee_id ? String(state.qa_assignee_id) : ''}
                  onChange={(v) => updateCriteria({ qa_assignee_id: v ? Number(v) : undefined })}
                  options={(filterOptions?.people ?? []).map((p) => ({
                    value: String(p.emp_id),
                    label: p.name,
                  }))}
                />
                <FilterButton
                  label="Priority"
                  value={state.priority ?? ''}
                  onChange={(v) => updateCriteria({ priority: v || undefined })}
                  options={[
                    { value: 'critical', label: 'Critical' },
                    { value: 'high', label: 'High' },
                    { value: 'medium', label: 'Medium' },
                    { value: 'low', label: 'Low' },
                  ]}
                />
                {epicsForDropdown.length > 0 && (
                  <FilterButton
                    label="Epic"
                    value={state.epic_id ? String(state.epic_id) : ''}
                    onChange={(v) => updateCriteria({ epic_id: v ? Number(v) : undefined })}
                    options={epicsForDropdown.map((e) => ({
                      value: String(e.epic_id),
                      label: `${e.epic_key} ${e.name}`,
                    }))}
                  />
                )}
                {sprintsForDropdown.length > 0 && (
                  <FilterButton
                    label="Sprint"
                    value={state.sprint_id ? String(state.sprint_id) : ''}
                    onChange={(v) => updateCriteria({ sprint_id: v ? Number(v) : undefined })}
                    options={sprintsForDropdown.map((s) => ({
                      value: String(s.sprint_id),
                      label: s.sprint_name,
                    }))}
                  />
                )}
                {(filterOptions?.labels.length ?? 0) > 0 && (
                  <FilterButton
                    label="Label"
                    value={state.label ?? ''}
                    onChange={(v) => updateCriteria({ label: v || undefined })}
                    options={(filterOptions?.labels ?? []).map((l) => ({
                      value: l,
                      label: l,
                    }))}
                  />
                )}
                {versionsForDropdown.length > 0 && (
                  <FilterButton
                    label="Fix version"
                    value={state.fix_version_id ? String(state.fix_version_id) : ''}
                    onChange={(v) => updateCriteria({ fix_version_id: v ? Number(v) : undefined })}
                    options={versionsForDropdown.map((v) => ({
                      value: String(v.version_id),
                      label: v.name,
                    }))}
                  />
                )}
                {componentsForDropdown.length > 0 && (
                  <FilterButton
                    label="Component"
                    value={state.component_id ? String(state.component_id) : ''}
                    onChange={(v) => updateCriteria({ component_id: v ? Number(v) : undefined })}
                    options={componentsForDropdown.map((c) => ({
                      value: String(c.component_id),
                      label: c.name,
                    }))}
                  />
                )}
                {state.project_id != null && projectCustomFields.length > 0 && (
                  <CustomFieldMoreFilters
                    fields={projectCustomFields}
                    members={filterOptions?.people ?? []}
                    value={decodeCustomFieldFiltersFromUrl(state.cf)}
                    onChange={(next) =>
                      updateCriteria({ cf: encodeCustomFieldFiltersToUrl(next) ?? undefined })
                    }
                  />
                )}

                {/* Dates range popover */}
                <div ref={dateMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setDateMenuOpen((v) => !v)}
                    className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-[3px] px-2.5 text-[13px] font-medium transition ${
                      hasDateFilter
                        ? 'bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-dark,#0747A6)] ring-1 ring-[color:var(--ac-300,#B3D4FF)]'
                        : 'bg-[#F4F5F7] text-[#42526E] hover:bg-[#EBECF0]'
                    }`}
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    <span>Dates</span>
                  </button>
                  {dateMenuOpen && (
                    <div className="absolute left-0 z-30 mt-1 w-72 space-y-3 rounded-[3px] border border-[#DFE1E6] bg-white p-3 shadow-[0_8px_16px_-4px_rgba(9,30,66,0.25)]">
                      <div>
                        <p className="mb-1 text-[11px] font-semibold uppercase text-[#5E6C84]">Due date</p>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="date"
                            aria-label="Due from"
                            value={state.due_from ?? ''}
                            onChange={(e) => updateCriteria({ due_from: e.target.value || undefined })}
                            className={J_INPUT}
                          />
                          <input
                            type="date"
                            aria-label="Due to"
                            value={state.due_to ?? ''}
                            onChange={(e) => updateCriteria({ due_to: e.target.value || undefined })}
                            className={J_INPUT}
                          />
                        </div>
                      </div>
                      <div>
                        <p className="mb-1 text-[11px] font-semibold uppercase text-[#5E6C84]">Created</p>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="date"
                            aria-label="Created from"
                            value={state.created_from ?? ''}
                            onChange={(e) => updateCriteria({ created_from: e.target.value || undefined })}
                            className={J_INPUT}
                          />
                          <input
                            type="date"
                            aria-label="Created to"
                            value={state.created_to ?? ''}
                            onChange={(e) => updateCriteria({ created_to: e.target.value || undefined })}
                            className={J_INPUT}
                          />
                        </div>
                      </div>
                      <div>
                        <p className="mb-1 text-[11px] font-semibold uppercase text-[#5E6C84]">Updated</p>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="date"
                            aria-label="Updated from"
                            value={state.updated_from ?? ''}
                            onChange={(e) => updateCriteria({ updated_from: e.target.value || undefined })}
                            className={J_INPUT}
                          />
                          <input
                            type="date"
                            aria-label="Updated to"
                            value={state.updated_to ?? ''}
                            onChange={(e) => updateCriteria({ updated_to: e.target.value || undefined })}
                            className={J_INPUT}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => updateCriteria({ watching: state.watching ? undefined : true })}
                  className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-[3px] px-2.5 text-[13px] font-medium transition ${
                    state.watching
                      ? 'bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-dark,#0747A6)] ring-1 ring-[color:var(--ac-300,#B3D4FF)]'
                      : 'bg-[#F4F5F7] text-[#42526E] hover:bg-[#EBECF0]'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Watching</span>
                </button>

                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveFilterId(null);
                      setSearchDraft('');
                      setSearchParams(serializeIssueSearchParams(clearIssueSearchCriteria(state)));
                    }}
                    className="cursor-pointer px-2 text-[12px] font-medium text-[#5E6C84] hover:text-[#172B4D] hover:underline"
                  >
                    Clear all ({activeFilterCount})
                  </button>
                )}
              </div>
            </div>
          </div>

          {searchError && (
            <JBanner tone="error">
              {parseApiError(searchError, 'Could not load issues.').message}
            </JBanner>
          )}

          {/* Desktop Table */}
          <div className="hidden overflow-hidden rounded-[3px] border border-[#DFE1E6] bg-white md:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] table-fixed border-collapse text-left text-[13px]">
                <thead>
                  <tr className="whitespace-nowrap border-b border-[#DFE1E6] bg-[#FAFBFC] text-[12px] font-semibold text-[#5E6C84]">
                    <th className="w-[52px] px-2 py-2.5">Type</th>
                    <th className="w-[125px] px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('task_code')}
                        className="inline-flex cursor-pointer items-center gap-1 hover:text-[#172B4D]"
                      >
                        <span>Key</span>
                        {renderSortIcon('task_code')}
                      </button>
                    </th>
                    <th className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('title')}
                        className="inline-flex cursor-pointer items-center gap-1 hover:text-[#172B4D]"
                      >
                        <span>Summary</span>
                        {renderSortIcon('title')}
                      </button>
                    </th>
                    <th className="w-[115px] px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('stage')}
                        className="inline-flex cursor-pointer items-center gap-1 hover:text-[#172B4D]"
                      >
                        <span>Status</span>
                        {renderSortIcon('stage')}
                      </button>
                    </th>
                    <th className="w-[160px] px-3 py-2.5">Assignee</th>
                    <th className="w-[88px] px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('priority')}
                        className="inline-flex cursor-pointer items-center gap-1 hover:text-[#172B4D]"
                      >
                        <span>Priority</span>
                        {renderSortIcon('priority')}
                      </button>
                    </th>
                    <th className="w-[105px] px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('due_date')}
                        className="inline-flex cursor-pointer items-center gap-1 hover:text-[#172B4D]"
                      >
                        <span>Due date</span>
                        {renderSortIcon('due_date')}
                      </button>
                    </th>
                    <th className="w-[105px] px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('updated_at')}
                        className="inline-flex cursor-pointer items-center gap-1 hover:text-[#172B4D]"
                      >
                        <span>Updated</span>
                        {renderSortIcon('updated_at')}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBECF0]">
                  {isLoading ? (
                    Array.from({ length: 8 }).map((_, idx) => (
                      <tr key={idx} className="animate-pulse">
                        <td className="px-2 py-2.5"><div className="h-4 w-4 rounded bg-[#EBECF0]" /></td>
                        <td className="px-3 py-2.5"><div className="h-4 w-20 rounded bg-[#EBECF0]" /></td>
                        <td className="px-3 py-2.5"><div className="h-4 w-3/4 rounded bg-[#EBECF0]" /></td>
                        <td className="px-3 py-2.5"><div className="h-5 w-20 rounded bg-[#EBECF0]" /></td>
                        <td className="px-3 py-2.5"><div className="h-5 w-24 rounded bg-[#EBECF0]" /></td>
                        <td className="px-3 py-2.5"><div className="h-5 w-14 rounded bg-[#EBECF0]" /></td>
                        <td className="px-3 py-2.5"><div className="h-4 w-16 rounded bg-[#EBECF0]" /></td>
                        <td className="px-3 py-2.5"><div className="h-4 w-16 rounded bg-[#EBECF0]" /></td>
                      </tr>
                    ))
                  ) : items.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-12 text-center">
                        <div className="mx-auto max-w-md space-y-2">
                          <Filter className="mx-auto h-8 w-8 text-[#97A0AF]" />
                          <p className="text-[15px] font-semibold text-[#172B4D]">
                            No issues match your filters
                          </p>
                          <p className="text-[13px] text-[#5E6C84]">
                            Try clearing some filters or searching with different keywords.
                          </p>
                          {activeFilterCount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveFilterId(null);
                                setSearchDraft('');
                                setSearchParams(serializeIssueSearchParams(clearIssueSearchCriteria(state)));
                              }}
                              className={J_BTN_SUBTLE}
                            >
                              Reset all filters
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    items.map((item: IssueSearchItem) => (
                      <tr
                        key={item.task_id}
                        data-shortcut-task-id={item.task_id}
                        aria-selected={shortcutTaskId === item.task_id}
                        onClick={() => openTask(item.task_id)}
                        className={`cursor-pointer transition-colors hover:bg-[#F4F5F7] ${
                          shortcutTaskId === item.task_id ? 'bg-[#DEEBFF]/45 ring-2 ring-inset ring-[#0052CC]' : ''
                        } ${
                          isFetching ? 'opacity-80' : ''
                        }`}
                      >
                        <td className="px-2 py-2">
                          <IssueTypeIcon
                            code={item.issue_type_code}
                            label={item.issue_type_label}
                            parentTaskId={item.parent_task_id}
                          />
                        </td>
                        <td className="overflow-hidden whitespace-nowrap px-3 py-2">
                          <div className="truncate font-mono text-[12px] font-medium text-[#5E6C84]">{item.task_code}</div>
                          {item.project_id && (item.project_name || item.project_no) && (
                            <Link
                              to={`/projects/${item.project_id}`}
                              onClick={(e) => e.stopPropagation()}
                              className="mt-0.5 flex max-w-full items-center gap-1 text-[11px] text-[#7A869A] hover:text-[#0052CC] hover:underline"
                              title={item.project_no ?? undefined}
                            >
                              <FolderKanban className="h-3 w-3 shrink-0" />
                              <span className="truncate">{item.project_name || item.project_no}</span>
                            </Link>
                          )}
                        </td>
                        <td className="break-words px-3 py-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-[#172B4D] hover:text-[color:var(--ac-main,#0052CC)] hover:underline">
                              {item.title}
                            </span>
                            {item.epic_name && (
                              <span
                                className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase"
                                style={{
                                  backgroundColor: `${item.epic_color ?? '#6554C0'}18`,
                                  color: item.epic_color ?? '#6554C0',
                                }}
                              >
                                {item.epic_name}
                              </span>
                            )}
                            {item.labels.slice(0, 2).map((lbl) => (
                              <span
                                key={lbl.label_id}
                                className="rounded bg-[#F4F5F7] px-1.5 py-0.5 text-[10px] font-medium text-[#42526E]"
                              >
                                {lbl.name}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <span
                            className={`inline-block rounded-[3px] px-1.5 py-0.5 text-[11px] font-bold uppercase ${
                              STAGE_PILLS[item.stage] ?? 'bg-[#EBECF0] text-[#42526E]'
                            }`}
                          >
                            {STAGE_LABELS[item.stage] ?? item.stage}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          {item.assignees.length > 0 ? (
                            <div className="flex min-w-0 items-center gap-1.5" title={item.assignees.map((a) => a.name).join(', ')}>
                              <JiraAvatar
                                id={item.assignees[0]!.emp_id}
                                name={item.assignees[0]!.name}
                                src={item.assignees[0]!.profile_picture}
                                size={22}
                              />
                              <span className="truncate text-[12px] text-[#172B4D]">
                                {item.assignees[0]!.name}
                                {item.assignees.length > 1 ? ` +${item.assignees.length - 1}` : ''}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[12px] text-[#97A0AF]">Unassigned</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <span
                            className={`inline-block rounded-[3px] px-1.5 py-0.5 text-[11px] font-semibold capitalize ${
                              PRIORITY_STYLES[item.priority] ?? 'bg-[#F4F5F7] text-[#42526E]'
                            }`}
                          >
                            {item.priority}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-[12px] text-[#5E6C84]">
                          {formatShortDate(item.due_date)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-[12px] text-[#5E6C84]">
                          {formatShortDate(item.updated_at)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card List (375px safe) */}
          <div className="space-y-2 md:hidden">
            {isLoading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="animate-pulse rounded-[3px] border border-[#DFE1E6] bg-white p-3"
                >
                  <div className="mb-2 h-4 w-24 rounded bg-[#EBECF0]" />
                  <div className="h-4 w-3/4 rounded bg-[#EBECF0]" />
                </div>
              ))
            ) : items.length === 0 ? (
              <div className="rounded-[3px] border border-[#DFE1E6] bg-white p-8 text-center">
                <p className="text-[14px] font-semibold text-[#172B4D]">
                  No issues match your filters
                </p>
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveFilterId(null);
                      setSearchDraft('');
                      setSearchParams(serializeIssueSearchParams(clearIssueSearchCriteria(state)));
                    }}
                    className="mt-2 cursor-pointer text-[13px] font-medium text-[color:var(--ac-main,#0052CC)]"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={item.task_id}
                  type="button"
                  onClick={() => openTask(item.task_id)}
                  className="block w-full cursor-pointer rounded-[3px] border border-[#DFE1E6] bg-white p-3 text-left transition hover:bg-[#FAFBFC]"
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-1.5 font-mono text-[12px] text-[#5E6C84]">
                      <IssueTypeIcon
                        code={item.issue_type_code}
                        label={item.issue_type_label}
                        parentTaskId={item.parent_task_id}
                        size={14}
                      />
                      <span className="truncate">{item.task_code}</span>
                    </span>
                    <span
                      className={`shrink-0 rounded-[3px] px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        STAGE_PILLS[item.stage] ?? 'bg-[#EBECF0] text-[#42526E]'
                      }`}
                    >
                      {STAGE_LABELS[item.stage] ?? item.stage}
                    </span>
                  </div>
                  <p className="mb-2 break-words text-[14px] font-medium text-[#172B4D]">
                    {item.title}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#5E6C84]">
                    <div className="flex items-center gap-1.5">
                      {item.assignees[0] && (
                        <>
                          <JiraAvatar
                            id={item.assignees[0].emp_id}
                            name={item.assignees[0].name}
                            src={item.assignees[0].profile_picture}
                            size={18}
                          />
                          <span className="truncate max-w-[130px]">{item.assignees[0].name}</span>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-[3px] px-1.5 py-0.5 text-[10px] font-semibold capitalize ${
                          PRIORITY_STYLES[item.priority] ?? 'bg-[#F4F5F7] text-[#42526E]'
                        }`}
                      >
                        {item.priority}
                      </span>
                      {item.due_date && <span>{formatShortDate(item.due_date)}</span>}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>

          {/* Pagination */}
          {total > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[3px] border border-[#DFE1E6] bg-white px-3 py-2 text-[13px] text-[#5E6C84]">
              <span>
                Showing <strong className="text-[#172B4D]">{startIdx}</strong>–
                <strong className="text-[#172B4D]">{endIdx}</strong> of{' '}
                <strong className="text-[#172B4D]">{total}</strong>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={state.page <= 1}
                  onClick={() => updateCriteria({ page: state.page - 1 }, false)}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[3px] border border-[#DFE1E6] bg-white px-2 text-[12px] font-medium text-[#42526E] hover:bg-[#F4F5F7] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Prev</span>
                </button>
                <span className="px-2 text-[12px]">
                  Page {state.page} of {Math.max(1, totalPages)}
                </span>
                <button
                  type="button"
                  disabled={state.page >= totalPages}
                  onClick={() => updateCriteria({ page: state.page + 1 }, false)}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[3px] border border-[#DFE1E6] bg-white px-2 text-[12px] font-medium text-[#42526E] hover:bg-[#F4F5F7] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Filter Sheet */}
      {mobileFilterSheetOpen && (
        <JiraModal
          title="Filter issues"
          onClose={() => setMobileFilterSheetOpen(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => {
                  setActiveFilterId(null);
                  setSearchDraft('');
                  setSearchParams(serializeIssueSearchParams(clearIssueSearchCriteria(state)));
                }}
                className={J_BTN_SUBTLE}
              >
                Clear all
              </button>
              <button
                type="button"
                onClick={() => setMobileFilterSheetOpen(false)}
                className={J_BTN_PRIMARY}
              >
                Done ({total})
              </button>
            </>
          }
        >
          <JField label="Project">
            <SearchSelect
              clearable
              value={state.project_id ? String(state.project_id) : ''}
              onChange={(v) =>
                updateCriteria({
                  project_id: v ? Number(v) : undefined,
                  epic_id: undefined,
                  sprint_id: undefined,
                })
              }
              placeholder="All projects"
              options={(filterOptions?.projects ?? []).map((p) => ({
                value: String(p.project_id),
                label: `${p.project_no} — ${p.project_name}`,
              }))}
            />
          </JField>
          <JField label="Type">
            <SearchSelect
              clearable
              value={state.issue_type ?? ''}
              onChange={(v) => updateCriteria({ issue_type: v || undefined })}
              placeholder="Any type"
              options={[
                { value: 'story', label: 'Story' },
                { value: 'task', label: 'Task' },
                { value: 'bug', label: 'Bug' },
                { value: 'subtask', label: 'Sub-task' },
              ]}
            />
          </JField>
          <JField label="Status">
            <SearchSelect
              clearable
              value={state.stage ?? ''}
              onChange={(v) => updateCriteria({ stage: v || undefined })}
              placeholder="Any status"
              options={[
                { value: 'assigned', label: 'To Do' },
                { value: 'in_progress', label: 'In Progress' },
                { value: 'in_qa', label: 'In QA' },
                { value: 'hold', label: 'On Hold' },
                { value: 'requested', label: 'In Review' },
                { value: 'completed', label: 'Done' },
              ]}
            />
          </JField>
          <JField label="Assignee">
            <SearchSelect
              clearable
              value={state.assignee_id ? String(state.assignee_id) : ''}
              onChange={(v) => updateCriteria({ assignee_id: v ? Number(v) : undefined })}
              placeholder="Anyone"
              options={(filterOptions?.people ?? []).map((p) => ({
                value: String(p.emp_id),
                label: p.name,
              }))}
            />
          </JField>
          <JField label="Priority">
            <SearchSelect
              clearable
              value={state.priority ?? ''}
              onChange={(v) => updateCriteria({ priority: v || undefined })}
              placeholder="Any priority"
              options={[
                { value: 'critical', label: 'Critical' },
                { value: 'high', label: 'High' },
                { value: 'medium', label: 'Medium' },
                { value: 'low', label: 'Low' },
              ]}
            />
          </JField>
          <JField label="Due date range">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={state.due_from ?? ''}
                onChange={(e) => updateCriteria({ due_from: e.target.value || undefined })}
                className={J_INPUT}
              />
              <input
                type="date"
                value={state.due_to ?? ''}
                onChange={(e) => updateCriteria({ due_to: e.target.value || undefined })}
                className={J_INPUT}
              />
            </div>
          </JField>
          <label className="flex cursor-pointer items-center gap-2 text-[14px] text-[#172B4D]">
            <input
              type="checkbox"
              checked={Boolean(state.watching)}
              onChange={(e) => updateCriteria({ watching: e.target.checked ? true : undefined })}
              className="h-4 w-4 rounded border-[#DFE1E6]"
            />
            <span>Issues I am watching</span>
          </label>
        </JiraModal>
      )}

      {/* Save / Edit Saved Filter Modal */}
      {filterModal && (
        <SavedFilterModal
          mode={filterModal.mode}
          initial={filterModal.filter}
          criteria={state}
          projects={filterOptions?.projects ?? []}
          onClose={() => setFilterModal(null)}
          onSaved={(saved) => {
            setActiveFilterId(saved.filter_id);
            void refetchFilters();
            void qc.invalidateQueries({ queryKey: ['saved-filters'] });
          }}
        />
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <JiraModal
          title="Delete saved filter"
          size="sm"
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <button type="button" onClick={() => setDeleteTarget(null)} className={J_BTN_SUBTLE}>
                Cancel
              </button>
              <button type="button" onClick={() => void handleConfirmDelete()} className={J_BTN_DANGER}>
                Delete
              </button>
            </>
          }
        >
          <p className="text-[14px] text-[#172B4D]">
            Are you sure you want to delete <strong>{deleteTarget.name}</strong>?
          </p>
        </JiraModal>
      )}

      {/* Issue detail panel */}
      <TaskIssuePanel
        task={detailData}
        isOpen={selectedTaskId !== null}
        isAdmin={Boolean(user?.access?.can_manage_organization)}
        heading="Issues"
        onClose={() => openTask(null)}
        onMoveStage={handleMoveStage}
        onTrackWorkSession={handleTrackWorkSession}
        onLabelsUpdated={() => {
          void refetchDetail();
          void refetchIssues();
        }}
      />
    </div>
  );
};
