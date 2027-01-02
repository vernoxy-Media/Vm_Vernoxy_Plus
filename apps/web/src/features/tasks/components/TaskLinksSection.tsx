import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bug,
  ChevronDown,
  ChevronUp,
  ChevronsUp,
  Equal,
  Link2,
  OctagonAlert,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { JiraAvatar } from '@/shared/ui/JiraAvatar';
import { useSocket } from '@/shared/socket/SocketContext';
import { IssueTypeIcon } from './IssueTypeIcon';
import {
  createTaskLink,
  fetchTaskLinks,
  fetchTaskLinkTypes,
  removeTaskLink,
  searchLinkableTasks,
  type TaskLinkGroup,
  type TaskLinkType,
  type TaskSearchResult,
} from '../api/task-links.api';
import { buildLinkDirectionOptions } from '../utils/task-links';
import { LoadingText, Spinner } from '@/shared/ui/Loader';

const STAGE_LOZENGE: Record<string, { label: string; cls: string }> = {
  assigned: { label: 'To Do', cls: 'bg-[#DFE1E6] text-[#42526E]' },
  in_progress: { label: 'In Progress', cls: 'bg-[#DEEBFF] text-[#0747A6]' },
  in_qa: { label: 'In QA', cls: 'bg-[#FFE2BD] text-[#974F0C]' },
  hold: { label: 'On Hold', cls: 'bg-[#FFF0B3] text-[#172B4D]' },
  requested: { label: 'In Review', cls: 'bg-[#EAE6FF] text-[#403294]' },
  completed: { label: 'Done', cls: 'bg-[#E3FCEF] text-[#006644]' },
};

const PriorityGlyph: React.FC<{ priority?: string }> = ({ priority }) => {
  if (priority === 'critical') {
    return <ChevronsUp className="h-3.5 w-3.5 shrink-0 text-[#CD1317]" strokeWidth={3} aria-label="Highest priority" />;
  }
  if (priority === 'high') {
    return <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#E97F33]" strokeWidth={3} aria-label="High priority" />;
  }
  if (priority === 'low') {
    return <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#2A8735]" strokeWidth={3} aria-label="Low priority" />;
  }
  return <Equal className="h-3.5 w-3.5 shrink-0 text-[#E9A100]" strokeWidth={3} aria-label="Medium priority" />;
};

/** A bug reported against this task. */
export interface LinkedBug {
  bug_id: number;
  bug_code: string;
  title: string;
  status: string;
}

const BUG_DONE = new Set(['done', 'not_a_bug']);

export interface TaskLinksSectionProps {
  /** Bugs whose "Linked issue" is this task; they are linked from the bug's side. */
  bugs?: LinkedBug[];
  onOpenBug?: (bugId: number) => void;
  taskId: number;
  onOpenIssue?: (taskId: number) => void;
  onChanged?: () => void;
}

export const TaskLinksSection: React.FC<TaskLinksSectionProps> = ({
  taskId,
  onOpenIssue,
  onChanged,
  bugs = [],
  onOpenBug,
}) => {
  const { socket } = useSocket();
  const [groups, setGroups] = useState<TaskLinkGroup[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [linkTypes, setLinkTypes] = useState<TaskLinkType[]>([]);
  const [selectedDirectionKey, setSelectedDirectionKey] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<TaskSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedTarget, setSelectedTarget] = useState<TaskSearchResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pickerRef = useRef<HTMLDivElement>(null);

  const directionOptions = useMemo(() => buildLinkDirectionOptions(linkTypes), [linkTypes]);

  const loadLinks = useCallback(async () => {
    try {
      const res = await fetchTaskLinks(taskId);
      setGroups(res.groups);
      setCanManage(res.can_manage);
    } catch {
      // Keep previous list if transient error occurs.
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    setLoading(true);
    setAdding(false);
    setError(null);
    setSelectedTarget(null);
    setSearchQuery('');
    void loadLinks();
  }, [taskId, loadLinks]);

  useEffect(() => {
    if (!socket) return;
    const onLinksChanged = (payload: { task_id?: number; taskId?: number }) => {
      const tid = Number(payload?.task_id ?? payload?.taskId);
      if (tid === taskId) {
        void loadLinks();
      }
    };
    socket.on('task:links-changed', onLinksChanged);
    return () => {
      socket.off('task:links-changed', onLinksChanged);
    };
  }, [socket, taskId, loadLinks]);

  useEffect(() => {
    if (!adding || linkTypes.length > 0) return;
    fetchTaskLinkTypes()
      .then((types) => {
        setLinkTypes(types);
        const firstOpts = buildLinkDirectionOptions(types);
        if (firstOpts[0]) {
          setSelectedDirectionKey(firstOpts[0].key);
        }
      })
      .catch(() => {});
  }, [adding, linkTypes.length]);

  useEffect(() => {
    if (!adding) return;
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      searchLinkableTasks({
        q: searchQuery,
        exclude_id: taskId,
      })
        .then((rows) => {
          if (!cancelled) {
            setSearchResults(rows);
            setActiveIndex(0);
          }
        })
        .catch(() => {
          if (!cancelled) setSearchResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [adding, searchQuery, taskId]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [dropdownOpen]);

  const totalLinks = useMemo(
    () => groups.reduce((sum, g) => sum + g.links.length, 0) + bugs.length,
    [groups, bugs.length],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosen =
      directionOptions.find((o) => o.key === selectedDirectionKey) ?? directionOptions[0];
    if (!chosen || !selectedTarget) {
      setError('Please select a link type and issue to link.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await createTaskLink(taskId, {
        link_type_id: chosen.link_type_id,
        target_task_id: selectedTarget.task_id,
        direction: chosen.direction,
      });
      setGroups(res.groups);
      setCanManage(res.can_manage);
      setSelectedTarget(null);
      setSearchQuery('');
      setAdding(false);
      onChanged?.();
    } catch (err: unknown) {
      const x = err as { detail?: string; message?: string };
      setError(x?.detail || x?.message || 'Could not link issue');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async (linkId: number) => {
    setError(null);
    try {
      const res = await removeTaskLink(taskId, linkId);
      setGroups(res.groups);
      setCanManage(res.can_manage);
      onChanged?.();
    } catch (err: unknown) {
      const x = err as { detail?: string; message?: string };
      setError(x?.detail || x?.message || 'Could not remove issue link');
    }
  };

  if (!loading && totalLinks === 0 && !canManage) {
    return null;
  }

  return (
    <section aria-label="Linked issues">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="text-[16px] font-semibold text-[#172B4D]">
          Linked issues
          {totalLinks > 0 && (
            <span className="ml-1.5 text-[13px] font-normal text-[#5E6C84]">
              {totalLinks}
            </span>
          )}
        </h3>
        {canManage && !adding && (
          <button
            type="button"
            onClick={() => {
              setAdding(true);
              setError(null);
            }}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[3px] px-2 text-[13px] font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]"
          >
            <Plus className="h-3.5 w-3.5" />
            Link issue
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mb-2 rounded-[3px] bg-[#FFEBE6] px-2.5 py-1.5 text-[12.5px] text-[#BF2600] shadow-[inset_3px_0_0_#DE350B]">
          {error}
        </p>
      )}

      {adding && canManage && (
        <form
          onSubmit={handleSubmit}
          className="mb-3 rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] p-3"
        >
          <div className="grid gap-2 sm:grid-cols-[170px_minmax(0,1fr)]">
            <select
              aria-label="Link type"
              value={selectedDirectionKey}
              onChange={(e) => setSelectedDirectionKey(e.target.value)}
              className="h-9 rounded-[3px] border border-[#DFE1E6] bg-white px-2 text-[13px] text-[#172B4D] focus:border-[#4C9AFF] focus:outline-none"
            >
              {directionOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>

            <div ref={pickerRef} className="relative">
              <div className="flex h-9 items-center gap-1.5 rounded-[3px] border border-[#DFE1E6] bg-white px-2 focus-within:border-[#4C9AFF]">
                <Search className="h-3.5 w-3.5 shrink-0 text-[#5E6C84]" />
                <input
                  type="text"
                  role="combobox"
                  aria-expanded={dropdownOpen}
                  aria-label="Search issue to link"
                  value={selectedTarget ? `${selectedTarget.task_code} · ${selectedTarget.title}` : searchQuery}
                  onFocus={() => setDropdownOpen(true)}
                  onChange={(e) => {
                    setSelectedTarget(null);
                    setSearchQuery(e.target.value);
                    setDropdownOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (!dropdownOpen) {
                      if (e.key === 'ArrowDown') setDropdownOpen(true);
                      return;
                    }
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setActiveIndex((i) => Math.min(i + 1, Math.max(searchResults.length - 1, 0)));
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setActiveIndex((i) => Math.max(i - 1, 0));
                    } else if (e.key === 'Enter' && searchResults[activeIndex] && !selectedTarget) {
                      e.preventDefault();
                      setSelectedTarget(searchResults[activeIndex]);
                      setDropdownOpen(false);
                    } else if (e.key === 'Escape') {
                      setDropdownOpen(false);
                    }
                  }}
                  placeholder="Search by issue key or title..."
                  className="w-full bg-transparent text-[13px] text-[#172B4D] placeholder:text-[#7A869A] focus:outline-none"
                />
                {selectedTarget && (
                  <button
                    type="button"
                    aria-label="Clear selected issue"
                    onClick={() => {
                      setSelectedTarget(null);
                      setSearchQuery('');
                      setDropdownOpen(true);
                    }}
                    className="cursor-pointer rounded p-0.5 text-[#5E6C84] hover:bg-[#EBECF0]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {dropdownOpen && (
                <div className="absolute left-0 right-0 top-10 z-40 max-h-56 overflow-y-auto rounded-[3px] border border-[#DFE1E6] bg-white py-1 shadow-[0_4px_8px_-2px_rgba(9,30,66,0.25),0_0_1px_rgba(9,30,66,0.31)]">
                  {searching ? (
                    <div className="flex items-center gap-2 px-3 py-2 text-[12px] text-[#5E6C84]">
                      <Spinner className="h-3.5 w-3.5" /> Searching issues…
                    </div>
                  ) : searchResults.length === 0 ? (
                    <div className="px-3 py-2 text-[12px] text-[#5E6C84]">No matching issues found</div>
                  ) : (
                    searchResults.map((item, idx) => (
                      <button
                        key={item.task_id}
                        type="button"
                        onClick={() => {
                          setSelectedTarget(item);
                          setDropdownOpen(false);
                        }}
                        className={`flex w-full cursor-pointer items-center gap-2 px-2.5 py-1.5 text-left text-[12.5px] ${
                          idx === activeIndex ? 'bg-[#DEEBFF]' : 'hover:bg-[#F4F5F7]'
                        }`}
                      >
                        <IssueTypeIcon code={item.issue_type_code} label={item.issue_type_label} size={14} />
                        <span className="shrink-0 font-mono text-[12px] font-medium text-[#5E6C84]">
                          {item.task_code}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[#172B4D]">
                          {item.title}
                        </span>
                        {item.project_name && (
                          <span className="hidden max-w-[120px] shrink-0 truncate rounded-[3px] bg-[#F4F5F7] px-1.5 py-0.5 text-[11px] text-[#5E6C84] sm:inline">
                            {item.project_name}
                          </span>
                        )}
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-end gap-1.5">
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setAdding(false);
                setError(null);
              }}
              className="h-7 cursor-pointer rounded-[3px] px-2.5 text-[13px] font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedTarget}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[3px] bg-[color:var(--ac-main,#0052CC)] px-3 text-[13px] font-medium text-white hover:bg-[color:var(--ac-hover,#0065FF)] disabled:opacity-50"
            >
              {submitting && <Spinner className="h-3.5 w-3.5" />}
              Link
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="text-[13px] text-[#7A869A]"><LoadingText>Loading links…</LoadingText></p>
      ) : totalLinks === 0 ? (
        <p className="text-[13px] text-[#7A869A]">No linked issues yet.</p>
      ) : (
        <div className="space-y-3">
          {bugs.length > 0 && (
            <div>
              <h4 className="mb-1 text-[12px] font-semibold lowercase text-[#5E6C84]">bugs</h4>
              <ul className="divide-y divide-[#DFE1E6] rounded-[3px] border border-[#DFE1E6] bg-white">
                {bugs.map((b) => {
                  const closed = BUG_DONE.has(b.status);
                  return (
                    <li key={b.bug_id} className="flex flex-wrap items-center gap-2 px-3 py-2 hover:bg-[#FAFBFC]">
                      <Bug className="h-3.5 w-3.5 shrink-0 text-[#E5493A]" aria-label="Bug" />
                      <button
                        type="button"
                        disabled={!onOpenBug}
                        onClick={() => onOpenBug?.(b.bug_id)}
                        className="flex min-w-0 flex-1 basis-36 items-center gap-2 text-left enabled:cursor-pointer enabled:hover:underline"
                      >
                        <span className={`shrink-0 text-[12.5px] font-medium ${closed ? 'text-[#5E6C84] line-through' : 'text-[color:var(--ac-main,#0052CC)]'}`}>{b.bug_code}</span>
                        <span className="min-w-0 truncate text-[13.5px] text-[#172B4D]">{b.title}</span>
                      </button>
                      <span className={`rounded-[3px] px-1.5 py-px text-[11px] font-bold uppercase ${closed ? 'bg-[#E3FCEF] text-[#006644]' : 'bg-[#DFE1E6] text-[#42526E]'}`}>{b.status.replace(/_/g, ' ')}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {groups.map((group) => (
            <div key={`${group.link_type_id}:${group.direction}:${group.label}`}>
              <h4 className="mb-1 text-[12px] font-semibold lowercase text-[#5E6C84]">
                {group.label}
              </h4>
              <ul className="divide-y divide-[#DFE1E6] rounded-[3px] border border-[#DFE1E6] bg-white">
                {group.links.map((link) => {
                  const target = link.linked_task;
                  const st = STAGE_LOZENGE[target.stage] ?? STAGE_LOZENGE.assigned;
                  const isDone = target.stage === 'completed';
                  const isBlocker = link.link_type_code === 'blocks' && link.direction === 'inward' && !isDone;
                  return (
                    <li
                      key={link.task_link_id}
                      className="group flex flex-wrap items-center gap-2 px-3 py-2 hover:bg-[#FAFBFC]"
                    >
                      {isBlocker ? (
                        <OctagonAlert className="h-3.5 w-3.5 shrink-0 text-[#DE350B]" aria-hidden />
                      ) : (
                        <Link2 className="h-3.5 w-3.5 shrink-0 text-[#5E6C84]" aria-hidden />
                      )}
                      <IssueTypeIcon code={target.issue_type_code} label={target.issue_type_label} size={14} />
                      {onOpenIssue ? (
                        <button
                          type="button"
                          onClick={() => onOpenIssue(target.task_id)}
                          className={`shrink-0 cursor-pointer text-[12.5px] font-medium hover:underline ${
                            isDone ? 'text-[#5E6C84] line-through' : 'text-[color:var(--ac-main,#0052CC)]'
                          }`}
                        >
                          {target.task_code}
                        </button>
                      ) : (
                        <span
                          className={`shrink-0 text-[12.5px] font-medium ${
                            isDone ? 'text-[#5E6C84] line-through' : 'text-[#5E6C84]'
                          }`}
                        >
                          {target.task_code}
                        </span>
                      )}
                      {onOpenIssue ? (
                        <button
                          type="button"
                          onClick={() => onOpenIssue(target.task_id)}
                          className="min-w-0 flex-1 basis-36 cursor-pointer truncate text-left text-[13.5px] text-[#172B4D] hover:text-[color:var(--ac-main,#0052CC)] hover:underline"
                        >
                          {target.title}
                        </button>
                      ) : (
                        <span className="min-w-0 flex-1 basis-36 truncate text-[13.5px] text-[#172B4D]">
                          {target.title}
                        </span>
                      )}
                      <PriorityGlyph priority={target.priority} />
                      <div className="flex -space-x-1">
                        {target.assignees.slice(0, 2).map((a) => (
                          <JiraAvatar key={a.employee_id} name={a.name} id={a.employee_id} src={a.avatar_url} size={20} ring />
                        ))}
                      </div>
                      <span className={`rounded-[3px] px-1.5 py-px text-[11px] font-bold uppercase ${st.cls}`}>
                        {st.label}
                      </span>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => handleRemove(link.task_link_id)}
                          aria-label={`Remove link to ${target.task_code}`}
                          title={`Remove link to ${target.task_code}`}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 flex h-6 w-6 cursor-pointer items-center justify-center rounded-[3px] text-[#5E6C84] hover:bg-[#FFEBE6] hover:text-[#BF2600] transition"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
