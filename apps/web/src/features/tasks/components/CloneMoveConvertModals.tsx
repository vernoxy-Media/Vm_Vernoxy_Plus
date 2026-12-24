import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Copy, Loader2, RefreshCw, X } from 'lucide-react';
import { customFetch } from '@vernoxy-pulse/api-client';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { parseApiError } from '@/shared/utils/api-error';
import {
  cloneIssueApi,
  convertIssueTypeApi,
  moveIssueProjectApi,
  previewMoveIssueApi,
  type MoveProjectPreview,
} from '../api/clone-move-convert.api';
import { useLookupsQuery } from '@/features/organization/hooks/use-master-data';
import type { TaskDetailDto } from '../types';

async function unwrap<T>(res: { data?: T } | T): Promise<T> {
  if (res && typeof res === 'object' && 'data' in res) return (res as { data: T }).data;
  return res as T;
}

/* ─────────────────────────────── Clone Modal ─────────────────────────────── */

export const CloneIssueModal: React.FC<{
  task: TaskDetailDto;
  isOpen: boolean;
  onClose: () => void;
  onCloned: (cloned: TaskDetailDto) => void;
}> = ({ task, isOpen, onClose, onCloned }) => {
  const [title, setTitle] = useState(`CLONE - ${task.title}`);
  const [includeSubtasks, setIncludeSubtasks] = useState(true);
  const [includeLinks, setIncludeLinks] = useState(true);
  const [includeLabelsComponents, setIncludeLabelsComponents] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTitle(`CLONE - ${task.title}`);
      setIncludeSubtasks(true);
      setIncludeLinks(true);
      setIncludeLabelsComponents(true);
      setError(null);
    }
  }, [isOpen, task.title]);

  if (!isOpen) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const cloned = await cloneIssueApi(task.task_id, {
        title: title.trim() || `CLONE - ${task.title}`,
        include_subtasks: includeSubtasks,
        include_links: includeLinks,
        include_labels_components: includeLabelsComponents,
      });
      onCloned(cloned);
    } catch (err) {
      setError(parseApiError(err, 'Failed to clone issue').message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(9,30,66,0.54)] p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Clone issue"
        className="w-full max-w-md rounded-[3px] bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-[#DFE1E6] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Copy className="h-4 w-4 text-[#0052CC]" />
            <h3 className="text-[16px] font-semibold text-[#172B4D]">Clone {task.task_code}</h3>
          </div>
          <button type="button" onClick={onClose} className="cursor-pointer rounded p-1 text-[#5E6C84] hover:bg-[#F4F5F7]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4 p-5">
          {error && (
            <div className="rounded-[3px] border border-[#FFBDAD] bg-[#FFEBE6] px-3 py-2 text-[13px] text-[#BF2600]">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">Summary</label>
            <input
              type="text"
              required
              maxLength={150}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-[3px] border border-[#DFE1E6] px-3 py-1.5 text-[14px] text-[#172B4D] focus:border-[#0052CC] focus:outline-none"
            />
          </div>

          <div className="space-y-2 rounded-[3px] bg-[#F4F5F7] p-3 text-[13px] text-[#172B4D]">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={includeSubtasks}
                onChange={(e) => setIncludeSubtasks(e.target.checked)}
                className="h-4 w-4 rounded accent-[#0052CC]"
              />
              <span>Include sub-tasks</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={includeLinks}
                onChange={(e) => setIncludeLinks(e.target.checked)}
                className="h-4 w-4 rounded accent-[#0052CC]"
              />
              <span>Include links</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={includeLabelsComponents}
                onChange={(e) => setIncludeLabelsComponents(e.target.checked)}
                className="h-4 w-4 rounded accent-[#0052CC]"
              />
              <span>Include labels and components</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-[3px] px-3 py-1.5 text-[13px] font-medium text-[#42526E] hover:bg-[#F4F5F7]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] bg-[#0052CC] px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-[#0747A6] disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Clone
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ─────────────────────────────── Move Modal ─────────────────────────────── */

interface ManageableProjectOption {
  project_id: number;
  project_name: string;
  project_key: string;
  project_manager_id: number;
}

export const MoveIssueModal: React.FC<{
  task: TaskDetailDto;
  isAdmin: boolean;
  currentEmpId?: number;
  isOpen: boolean;
  onClose: () => void;
  onMoved: (newTaskId: number, newProjectId: number) => void;
}> = ({ task, isAdmin, currentEmpId, isOpen, onClose, onMoved }) => {
  const [projects, setProjects] = useState<ManageableProjectOption[]>([]);
  const [targetId, setTargetId] = useState<string>('');
  const [preview, setPreview] = useState<MoveProjectPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTargetId('');
    setPreview(null);
    setError(null);
    customFetch<ManageableProjectOption[]>('/api/v1/projects')
      .then((res) => unwrap<ManageableProjectOption[]>(res))
      .then((rows) => {
        const list = (Array.isArray(rows) ? rows : []).filter(
          (p) =>
            p.project_id !== task.project_id &&
            (isAdmin || p.project_manager_id === currentEmpId),
        );
        setProjects(list);
      })
      .catch(() => setProjects([]));
  }, [isOpen, task.project_id, isAdmin, currentEmpId]);

  useEffect(() => {
    if (!isOpen || !targetId) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    setLoadingPreview(true);
    setError(null);
    previewMoveIssueApi(task.task_id, Number(targetId))
      .then((p) => {
        if (!cancelled) setPreview(p);
      })
      .catch((err) => {
        if (!cancelled) {
          setPreview(null);
          setError(parseApiError(err, 'Cannot move issue to this project').message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, targetId, task.task_id]);

  if (!isOpen) return null;

  const projectOptions = projects.map((p) => ({
    value: String(p.project_id),
    label: `${p.project_key} — ${p.project_name}`,
  }));

  const confirmMove = async () => {
    if (!targetId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await moveIssueProjectApi(task.task_id, Number(targetId));
      onMoved(res.task.task_id, res.target_project_id);
    } catch (err) {
      setError(parseApiError(err, 'Failed to move issue').message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(9,30,66,0.54)] p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Move issue"
        className="w-full max-w-lg rounded-[3px] bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-[#DFE1E6] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <ArrowRight className="h-4 w-4 text-[#0052CC]" />
            <h3 className="text-[16px] font-semibold text-[#172B4D]">Move {task.task_code}</h3>
          </div>
          <button type="button" onClick={onClose} className="cursor-pointer rounded p-1 text-[#5E6C84] hover:bg-[#F4F5F7]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {error && (
            <div className="rounded-[3px] border border-[#FFBDAD] bg-[#FFEBE6] px-3 py-2 text-[13px] text-[#BF2600]">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">Target project</label>
            <SearchSelect
              buttonClassName="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D] hover:bg-[#EBECF0]"
              aria-label="Target project"
              value={targetId}
              onChange={(v) => setTargetId(v)}
              options={projectOptions}
              placeholder="Select target project…"
            />
          </div>

          {loadingPreview && (
            <div className="flex items-center gap-2 py-4 text-[13px] text-[#5E6C84]">
              <Loader2 className="h-4 w-4 animate-spin" /> Checking what will change…
            </div>
          )}

          {preview && (
            <div className="space-y-2 rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] p-3.5 text-[13px] text-[#172B4D]">
              <div className="flex items-center justify-between">
                <span className="text-[#5E6C84]">New issue key</span>
                <span className="font-mono font-semibold text-[#0052CC]">{preview.next_key_preview}</span>
              </div>
              {preview.subtasks_count > 0 && (
                <div className="text-[12px] text-[#42526E]">
                  {preview.subtasks_count} sub-task{preview.subtasks_count > 1 ? 's' : ''} will move with this issue and receive new keys.
                </div>
              )}

              {(preview.cleared_sprint_name ||
                preview.cleared_epic_name ||
                preview.cleared_fix_version_name ||
                preview.cleared_labels.length > 0 ||
                preview.cleared_components.length > 0 ||
                (preview.cleared_custom_fields?.length ?? 0) > 0 ||
                preview.cleared_assignees.length > 0 ||
                preview.cleared_lead_name ||
                preview.cleared_qa_name) && (
                <div className="mt-2 border-t border-[#DFE1E6] pt-2">
                  <div className="mb-1 flex items-center gap-1.5 text-[12px] font-semibold text-[#974F0C]">
                    <AlertTriangle className="h-3.5 w-3.5" /> Fields cleared in target project:
                  </div>
                  <ul className="list-disc space-y-0.5 pl-5 text-[12px] text-[#42526E]">
                    {preview.cleared_sprint_name && <li>Sprint: {preview.cleared_sprint_name}</li>}
                    {preview.cleared_epic_name && <li>Epic: {preview.cleared_epic_name}</li>}
                    {preview.cleared_fix_version_name && <li>Fix version: {preview.cleared_fix_version_name}</li>}
                    {preview.cleared_labels.length > 0 && <li>Labels: {preview.cleared_labels.join(', ')}</li>}
                    {preview.cleared_components.length > 0 && <li>Components: {preview.cleared_components.join(', ')}</li>}
                    {(preview.cleared_custom_fields ?? []).map((cf) => (
                      <li key={cf.field_id}>
                        Custom field &ldquo;{cf.name}&rdquo;: {cf.display_value}
                      </li>
                    ))}
                    {preview.cleared_assignees.length > 0 && <li>Non-member assignees: {preview.cleared_assignees.join(', ')}</li>}
                    {preview.cleared_lead_name && <li>Lead: {preview.cleared_lead_name}</li>}
                    {preview.cleared_qa_name && <li>QA assignee: {preview.cleared_qa_name}</li>}
                  </ul>
                </div>
              )}

              {preview.has_recurring_rule && (
                <div className="mt-2 border-t border-[#DFE1E6] pt-2 text-[12px] font-medium text-[#0052CC]">
                  Recurring rule moves with this issue
                </div>
              )}

              {preview.moved_bugs.length > 0 && (
                <div className="mt-2 border-t border-[#DFE1E6] pt-2 text-[12px] text-[#42526E]">
                  <div>
                    Linked bugs moving with issue: <span className="font-mono">{preview.moved_bugs.join(', ')}</span>
                  </div>
                  {preview.cleared_bug_assignees.length > 0 && (
                    <div className="mt-1 text-[#974F0C]">
                      Bug assignees reassigned to target PM:{' '}
                      {preview.cleared_bug_assignees.map((b) => `${b.bug_code} (${b.assignee_name})`).join(', ')}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-[3px] px-3 py-1.5 text-[13px] font-medium text-[#42526E] hover:bg-[#F4F5F7]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || !preview}
              onClick={confirmMove}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] bg-[#0052CC] px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-[#0747A6] disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Move issue
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ─────────────────────────────── Convert Modal ─────────────────────────────── */

export const ConvertIssueTypeModal: React.FC<{
  task: TaskDetailDto;
  isOpen: boolean;
  onClose: () => void;
  onConverted: (updated: TaskDetailDto) => void;
}> = ({ task, isOpen, onClose, onConverted }) => {
  const { data: issueTypeLookups = [] } = useLookupsQuery('issue_type');
  const [targetType, setTargetType] = useState<string>('');
  const [parentId, setParentId] = useState<string>('');
  const [candidateParents, setCandidateParents] = useState<Array<{ task_id: number; task_code: string; title: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSubtask = task.parent_task_id != null;
  const hasSubs = Boolean(task.has_sub_tasks || (task.sub_tasks?.length ?? 0) > 0);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setTargetType('');
    setParentId('');
    if (!isSubtask && task.project_id) {
      customFetch<any[]>(`/api/v1/projects/${task.project_id}/tasks`)
        .then((res) => unwrap<any[]>(res))
        .then((rows) => {
          const list = (Array.isArray(rows) ? rows : []).filter(
            (t) =>
              t.task_id !== task.task_id &&
              t.parent_task_id == null &&
              t.stage !== 'completed',
          );
          setCandidateParents(list.map((t) => ({ task_id: t.task_id, task_code: t.task_code, title: t.title })));
        })
        .catch(() => setCandidateParents([]));
    }
  }, [isOpen, isSubtask, task.project_id, task.task_id]);

  const typeChoices = useMemo(() => {
    const items = issueTypeLookups.map((o) => ({ value: `type:${o.id}`, label: o.label }));
    if (!isSubtask && !hasSubs) {
      items.push({ value: 'subtask', label: 'Sub-task' });
    }
    return items;
  }, [issueTypeLookups, isSubtask, hasSubs]);

  if (!isOpen) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetType) return;
    setBusy(true);
    setError(null);
    try {
      let updated: TaskDetailDto;
      if (targetType === 'subtask') {
        updated = await convertIssueTypeApi(task.task_id, {
          convert_to_subtask: true,
          parent_task_id: Number(parentId),
        });
      } else {
        const typeId = Number(targetType.replace('type:', ''));
        updated = await convertIssueTypeApi(task.task_id, {
          convert_to_subtask: isSubtask ? false : undefined,
          issue_type_id: typeId,
        });
      }
      onConverted(updated);
    } catch (err) {
      setError(parseApiError(err, 'Failed to convert issue type').message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(9,30,66,0.54)] p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Convert issue type"
        className="w-full max-w-md rounded-[3px] bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-[#DFE1E6] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4 text-[#0052CC]" />
            <h3 className="text-[16px] font-semibold text-[#172B4D]">Convert {task.task_code}</h3>
          </div>
          <button type="button" onClick={onClose} className="cursor-pointer rounded p-1 text-[#5E6C84] hover:bg-[#F4F5F7]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4 p-5">
          {error && (
            <div className="rounded-[3px] border border-[#FFBDAD] bg-[#FFEBE6] px-3 py-2 text-[13px] text-[#BF2600]">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">Convert to</label>
            <SearchSelect
              buttonClassName="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D] hover:bg-[#EBECF0]"
              aria-label="Convert to issue type"
              value={targetType}
              onChange={(v) => setTargetType(v)}
              options={typeChoices}
              placeholder="Select target type…"
            />
          </div>

          {targetType === 'subtask' && (
            <div>
              <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">Parent issue</label>
              <SearchSelect
                buttonClassName="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D] hover:bg-[#EBECF0]"
                aria-label="Parent issue"
                value={parentId}
                onChange={(v) => setParentId(v)}
                options={candidateParents.map((p) => ({
                  value: String(p.task_id),
                  label: `${p.task_code} — ${p.title}`,
                }))}
                placeholder="Select parent issue…"
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-[3px] px-3 py-1.5 text-[13px] font-medium text-[#42526E] hover:bg-[#F4F5F7]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !targetType || (targetType === 'subtask' && !parentId)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] bg-[#0052CC] px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-[#0747A6] disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Convert
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
