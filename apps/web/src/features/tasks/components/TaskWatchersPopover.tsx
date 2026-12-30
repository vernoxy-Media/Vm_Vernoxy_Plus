import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Search, UserPlus, X } from 'lucide-react';
import { JiraAvatar } from '@/shared/ui/JiraAvatar';
import { useSocket } from '@/shared/socket/SocketContext';
import {
  addTaskWatcher,
  fetchTaskWatcherCandidates,
  fetchTaskWatchers,
  removeTaskWatcher,
  unwatchTaskSelf,
  watchTaskSelf,
  type TaskWatcher,
  type TaskWatcherCandidate,
} from '../api/task-watchers.api';
import { LoadingText, Spinner } from '@/shared/ui/Loader';

interface TaskWatchersPopoverProps {
  taskId: number;
  onChanged?: () => void;
}

export const TaskWatchersPopover: React.FC<TaskWatchersPopoverProps> = ({
  taskId,
  onChanged,
}) => {
  const { socket } = useSocket();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [watchers, setWatchers] = useState<TaskWatcher[]>([]);
  const [isWatching, setIsWatching] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [candidates, setCandidates] = useState<TaskWatcherCandidate[]>([]);
  const [candidatesLoaded, setCandidatesLoaded] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetchTaskWatchers(taskId);
      setWatchers(res.watchers);
      setIsWatching(res.is_watching);
      setCanManage(res.can_manage);
      setError(null);
    } catch {
      // Leave previous state intact; user may lack view access or network blipped.
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    setLoading(true);
    setOpen(false);
    setShowAdd(false);
    setCandidatesLoaded(false);
    setSearch('');
    void load();
  }, [taskId, load]);

  useEffect(() => {
    if (!socket) return;
    const onWatchersChanged = (payload: { task_id?: number; taskId?: number }) => {
      const tid = Number(payload?.task_id ?? payload?.taskId);
      if (tid === taskId) {
        void load();
      }
    };
    socket.on('task:watchers-changed', onWatchersChanged);
    return () => {
      socket.off('task:watchers-changed', onWatchersChanged);
    };
  }, [socket, taskId, load]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setShowAdd(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setShowAdd(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const loadCandidatesIfNeeded = async () => {
    if (candidatesLoaded || !canManage) return;
    try {
      const list = await fetchTaskWatcherCandidates(taskId);
      setCandidates(list);
      setCandidatesLoaded(true);
    } catch {
      setError('Could not load eligible employees');
    }
  };

  const applyMutation = async (fn: () => Promise<{ watchers: TaskWatcher[]; is_watching: boolean; can_manage: boolean }>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fn();
      setWatchers(res.watchers);
      setIsWatching(res.is_watching);
      setCanManage(res.can_manage);
      onChanged?.();
    } catch (err: unknown) {
      const e = err as { detail?: string; message?: string };
      setError(e.detail || e.message || 'Could not update watchers');
    } finally {
      setBusy(false);
    }
  };

  const filteredCandidates = useMemo(() => {
    const watchingIds = new Set(watchers.map((w) => w.employee_id));
    const q = search.trim().toLowerCase();
    return candidates
      .filter((c) => !watchingIds.has(c.emp_id))
      .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.role_name?.toLowerCase().includes(q) ?? false))
      .slice(0, 12);
  }, [candidates, watchers, search]);

  return (
    <div ref={rootRef} className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setError(null);
        }}
        aria-label={`Watchers (${watchers.length})`}
        aria-expanded={open}
        title={isWatching ? 'You are watching this issue' : 'Watch this issue'}
        className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-[3px] px-2 text-[12px] font-medium transition ${
          isWatching
            ? 'bg-[#DEEBFF] text-[#0052CC] hover:bg-[#B3D4FF]'
            : 'bg-transparent text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]'
        }`}
      >
        <Eye className="h-3.5 w-3.5 shrink-0" />
        <span className="tabular-nums">{loading ? '–' : watchers.length}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Issue watchers"
          className="absolute right-0 top-8 z-50 w-72 rounded-[3px] border border-[#DFE1E6] bg-white p-2 shadow-[0_4px_8px_-2px_rgba(9,30,66,0.25),0_0_1px_rgba(9,30,66,0.31)]"
        >
          {/* Toggle self watch */}
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              applyMutation(() => (isWatching ? unwatchTaskSelf(taskId) : watchTaskSelf(taskId)))
            }
            className={`flex w-full cursor-pointer items-center gap-2 rounded-[3px] px-2.5 py-1.5 text-left text-[13px] font-medium transition disabled:opacity-50 ${
              isWatching
                ? 'bg-[#DEEBFF]/70 text-[#0052CC] hover:bg-[#DEEBFF]'
                : 'text-[#172B4D] hover:bg-[#F4F5F7]'
            }`}
          >
            {busy ? (
              <Spinner className="h-3.5 w-3.5 shrink-0" />
            ) : isWatching ? (
              <EyeOff className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Eye className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="flex-1">{isWatching ? 'Stop watching' : 'Start watching'}</span>
            <span className="text-[11px] font-normal text-[#5E6C84]">
              {isWatching ? 'Watching' : 'Not watching'}
            </span>
          </button>

          <div className="my-2 border-t border-[#EBECF0]" />

          <div className="mb-1.5 flex items-center justify-between px-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#5E6C84]">
              Watching this issue ({watchers.length})
            </span>
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  const next = !showAdd;
                  setShowAdd(next);
                  if (next) void loadCandidatesIfNeeded();
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-[3px] px-1.5 py-0.5 text-[11px] font-medium text-[#0052CC] hover:bg-[#DEEBFF]/60"
              >
                <UserPlus className="h-3 w-3" />
                Add watcher
              </button>
            )}
          </div>

          {error && (
            <div className="mb-1.5 rounded-[3px] bg-[#FFEBE6] px-2 py-1 text-[11px] text-[#BF2600]">
              {error}
            </div>
          )}

          {showAdd && canManage && (
            <div className="mb-2 rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] p-1.5">
              <div className="flex items-center gap-1.5 rounded-[3px] border border-[#DFE1E6] bg-white px-2 py-1 focus-within:border-[#4C9AFF]">
                <Search className="h-3.5 w-3.5 text-[#5E6C84] shrink-0" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search people..."
                  className="w-full bg-transparent text-[12px] text-[#172B4D] placeholder:text-[#7A869A] focus:outline-none"
                  autoFocus
                />
              </div>
              <div className="mt-1 max-h-36 overflow-y-auto">
                {!candidatesLoaded ? (
                  <p className="px-2 py-1.5 text-[11px] text-[#5E6C84]"><LoadingText>Loading…</LoadingText></p>
                ) : filteredCandidates.length === 0 ? (
                  <p className="px-2 py-1.5 text-[11px] text-[#5E6C84]">No matching people</p>
                ) : (
                  filteredCandidates.map((c) => (
                    <button
                      key={c.emp_id}
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        applyMutation(() => addTaskWatcher(taskId, c.emp_id)).then(() => setSearch(''))
                      }
                      className="flex w-full cursor-pointer items-center gap-2 rounded-[3px] px-1.5 py-1 text-left text-[12px] text-[#172B4D] hover:bg-[#EBECF0] disabled:opacity-50"
                    >
                      <JiraAvatar name={c.name} src={c.profile_picture} size={20} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{c.name}</div>
                        {c.role_name && (
                          <div className="truncate text-[10px] text-[#5E6C84]">{c.role_name}</div>
                        )}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          <div className="max-h-52 space-y-0.5 overflow-y-auto">
            {watchers.length === 0 ? (
              <p className="px-2 py-2 text-[12px] text-[#5E6C84]">No watchers yet</p>
            ) : (
              watchers.map((w) => (
                <div
                  key={w.employee_id}
                  className="group flex items-center gap-2 rounded-[3px] px-1.5 py-1 hover:bg-[#F4F5F7]"
                >
                  <JiraAvatar name={w.name} src={w.profile_picture} size={22} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12.5px] font-medium text-[#172B4D]">
                      {w.name}
                    </div>
                    {w.role_name && (
                      <div className="truncate text-[11px] text-[#5E6C84]">{w.role_name}</div>
                    )}
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => applyMutation(() => removeTaskWatcher(taskId, w.employee_id))}
                      aria-label={`Remove ${w.name}`}
                      title={`Remove ${w.name}`}
                      className="hidden h-5 w-5 cursor-pointer items-center justify-center rounded-[3px] text-[#5E6C84] hover:bg-[#DFE1E6] hover:text-[#172B4D] group-hover:inline-flex"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
