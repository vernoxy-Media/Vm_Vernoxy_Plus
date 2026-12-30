import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Plus, X } from 'lucide-react';
import { useAuth } from '@/features/auth/context/AuthContext';
import { useLookupsQuery } from '@/features/organization/hooks/use-master-data';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { parseApiError } from '@/shared/utils/api-error';
import { createQuickTaskApi, fetchAccessibleProjects } from '../api/task-reopen-quick.api';
import { findDefaultTaskIssueTypeId } from '../utils/issue-type';
import { createProjectTask } from '@/features/projects/api/projects.api';
import { Spinner } from '@/shared/ui/Loader';

export interface QuickCreateInlineProps {
  /** Lock to a specific project & optional sprint (Backlog/Sprint mode). Omit on My Tasks for optional project selection. */
  fixedProjectId?: number;
  fixedSprintId?: number | null;
  projectMembers?: Array<{ emp_id?: number; employee_id?: number; name: string }>;
  /** When true inside a project, PM/Admin can create project tasks directly; non-PM members create project-scoped quick tasks. */
  useProjectEndpoint?: boolean;
  buttonLabel?: string;
  placeholder?: string;
  hasRequiredCustomFields?: boolean;
  onRequireFullModal?: (title: string) => void;
  onCreated: () => void;
}

export const QuickCreateInline: React.FC<QuickCreateInlineProps> = ({
  fixedProjectId,
  fixedSprintId = null,
  projectMembers,
  useProjectEndpoint = false,
  buttonLabel = 'Create issue',
  placeholder = 'What needs to be done?',
  hasRequiredCustomFields = false,
  onRequireFullModal,
  onCreated,
}) => {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [projectId, setProjectId] = useState<string>(fixedProjectId ? String(fixedProjectId) : '');
  const [issueTypeId, setIssueTypeId] = useState<string>('');
  const [assigneeId, setAssigneeId] = useState<string>('');
  const [dueDate, setDueDate] = useState<string>('');
  const [createAnother, setCreateAnother] = useState<boolean>(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flashMsg, setFlashMsg] = useState<string | null>(null);

  const { data: issueTypeLookups = [] } = useLookupsQuery('issue_type');
  const { data: accessibleProjects = [] } = useQuery({
    queryKey: ['my-accessible-projects'],
    queryFn: fetchAccessibleProjects,
    enabled: Boolean(open && fixedProjectId == null),
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!open || issueTypeId || !issueTypeLookups.length) return;
    const def = findDefaultTaskIssueTypeId(issueTypeLookups);
    if (def) setIssueTypeId(String(def));
  }, [open, issueTypeId, issueTypeLookups]);

  useEffect(() => {
    if (fixedProjectId != null) {
      setProjectId(String(fixedProjectId));
    }
  }, [fixedProjectId]);

  const activeProjId = fixedProjectId ?? (projectId ? Number(projectId) : null);

  const availableAssignees = useMemo(() => {
    if (fixedProjectId != null && projectMembers?.length) {
      return projectMembers.map((m) => ({
        emp_id: Number(m.emp_id ?? m.employee_id),
        name: m.name,
      }));
    }
    if (activeProjId != null) {
      const p = accessibleProjects.find((x) => x.project_id === activeProjId);
      return p?.members ?? [];
    }
    return [];
  }, [fixedProjectId, projectMembers, activeProjId, accessibleProjects]);

  useEffect(() => {
    if (!open) return;
    if (activeProjId != null) {
      if (!assigneeId && user?.emp_id && availableAssignees.some((a) => a.emp_id === user.emp_id)) {
        setAssigneeId(String(user.emp_id));
      } else if (!assigneeId && availableAssignees[0]) {
        setAssigneeId(String(availableAssignees[0].emp_id));
      }
    } else {
      setAssigneeId('');
    }
  }, [open, activeProjId, availableAssignees, user?.emp_id, assigneeId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Please enter a summary.');
      return;
    }
    if (hasRequiredCustomFields && onRequireFullModal) {
      setOpen(false);
      setTitle('');
      onRequireFullModal(trimmed);
      return;
    }
    setBusy(true);
    setError(null);
    setFlashMsg(null);
    try {
      const chosenIssueType = issueTypeId ? Number(issueTypeId) : undefined;
      const chosenAssignee = assigneeId ? Number(assigneeId) : user?.emp_id;
      if (fixedProjectId != null && useProjectEndpoint) {
        await createProjectTask(fixedProjectId, {
          title: trimmed,
          is_quick_create: true,
          assignee_ids: chosenAssignee ? [chosenAssignee] : [],
          issue_type_id: chosenIssueType,
          sprint_id: fixedSprintId ?? null,
          ...(dueDate ? { due_date: dueDate } : {}),
        } as any);
      } else {
        await createQuickTaskApi({
          title: trimmed,
          project_id: activeProjId ?? null,
          sprint_id: activeProjId != null ? (fixedSprintId ?? null) : null,
          issue_type_id: chosenIssueType,
          assignee_ids: activeProjId != null && chosenAssignee ? [chosenAssignee] : undefined,
          ...(dueDate ? { due_date: dueDate } : {}),
        });
      }
      onCreated();
      setTitle('');
      if (createAnother) {
        setFlashMsg(`Created "${trimmed}"`);
      } else {
        setDueDate('');
        setOpen(false);
      }
    } catch (err) {
      setError(parseApiError(err, 'Could not create issue').message);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setError(null);
          setFlashMsg(null);
        }}
        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[3px] px-2.5 text-[13px] font-medium text-[#5E6C84] transition hover:bg-[rgba(9,30,66,0.08)] hover:text-[#172B4D]"
      >
        <Plus className="h-3.5 w-3.5" />
        <span>{buttonLabel}</span>
      </button>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-[3px] border border-[#0052CC] bg-white p-2.5 shadow-[0_1px_3px_rgba(9,30,66,0.13)]"
    >
      <div className="flex flex-wrap items-center gap-2">
        {issueTypeLookups.length > 0 && (
          <div className="w-[120px] shrink-0">
            <SearchSelect
              aria-label="Inline issue type"
              value={issueTypeId}
              onChange={setIssueTypeId}
              options={issueTypeLookups.map((l) => ({ value: String(l.id), label: l.label }))}
              placeholder="Type"
              buttonClassName="h-8 text-[12px]"
            />
          </div>
        )}
        <input
          type="text"
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={150}
          placeholder={placeholder}
          className="h-8 min-w-[180px] flex-1 rounded-[3px] border border-[#DFE1E6] px-2.5 text-[13px] text-[#172B4D] placeholder:text-[#7A869A] focus:border-[#0052CC] focus:outline-none"
        />
        {fixedProjectId == null && (
          <div className="w-[180px] shrink-0">
            <SearchSelect
              aria-label="Optional project"
              value={projectId}
              onChange={(v) => {
                setProjectId(v);
                setAssigneeId('');
              }}
              options={accessibleProjects.map((p) => ({
                value: String(p.project_id),
                label: `${p.project_no} · ${p.project_name}`,
              }))}
              placeholder="Personal quick"
              clearable
              buttonClassName="h-8 text-[12px]"
            />
          </div>
        )}
        {activeProjId != null && availableAssignees.length > 0 && (
          <div className="w-[165px] shrink-0">
            <SearchSelect
              aria-label="Assignee"
              value={assigneeId}
              onChange={setAssigneeId}
              options={availableAssignees.map((a) => ({
                value: String(a.emp_id),
                label: a.name,
              }))}
              placeholder="Assignee"
              buttonClassName="h-8 text-[12px]"
            />
          </div>
        )}
        <input
          type="date"
          aria-label="Due date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          className="h-8 rounded-[3px] border border-[#DFE1E6] px-2 text-[12px] text-[#172B4D] focus:border-[#0052CC] focus:outline-none"
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-[#42526E]">
            <input
              type="checkbox"
              checked={createAnother}
              onChange={(e) => setCreateAnother(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#0052CC]"
            />
            Create another
          </label>
          {flashMsg && (
            <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#006644]">
              <Check className="h-3.5 w-3.5" /> {flashMsg}
            </span>
          )}
          {error && <span className="text-[12px] text-[#BF2600]">{error}</span>}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setError(null);
            }}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[3px] px-2.5 text-[12px] font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]"
          >
            <X className="h-3.5 w-3.5" /> Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !title.trim()}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[3px] bg-[#0052CC] px-3 text-[12px] font-medium text-white hover:bg-[#0065FF] disabled:opacity-50"
          >
            {busy && <Spinner className="h-3 w-3" />} Create
          </button>
        </div>
      </div>
    </form>
  );
};
