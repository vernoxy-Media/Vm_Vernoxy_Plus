import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FolderKanban } from 'lucide-react';
import { J_BTN_PRIMARY, J_BTN_SUBTLE, J_LABEL, JBanner, JiraModal } from '@/shared/ui/JiraModal';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { useLookupsQuery } from '@/features/organization/hooks/use-master-data';
import { fetchProjectEpics } from '../api/project-epics.api';
import {
  convertQuickTaskApi,
  fetchAccessibleProjects,
  type ConvertQuickTaskPayload,
} from '../api/task-reopen-quick.api';
import { fetchProjectSprints } from '@/features/projects/api/projects.api';
import { parseApiError } from '@/shared/utils/api-error';
import { projectApproverNote } from '../utils/task-quick-reopen';
import { formatMinutesJiraCompact } from './time-tracking-bar.utils';
import { Spinner } from '@/shared/ui/Loader';

export interface ConvertQuickTaskModalProps {
  isOpen: boolean;
  taskId: number;
  taskCode: string;
  taskTitle: string;
  defaultIssueTypeId?: number | null;
  /** Time already logged on the task, in minutes. */
  loggedMinutes?: number;
  onClose: () => void;
  onConverted: () => void;
}

export const ConvertQuickTaskModal: React.FC<ConvertQuickTaskModalProps> = ({
  isOpen,
  taskId,
  taskCode,
  taskTitle,
  defaultIssueTypeId,
  loggedMinutes = 0,
  onClose,
  onConverted,
}) => {
  const [projectId, setProjectId] = useState<string>('');
  const [issueTypeId, setIssueTypeId] = useState<string>(defaultIssueTypeId ? String(defaultIssueTypeId) : '');
  const [epicId, setEpicId] = useState<string>('');
  const [sprintId, setSprintId] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: issueTypeLookups = [] } = useLookupsQuery('issue_type');
  const { data: projects = [], isLoading: projectsLoading } = useQuery({
    queryKey: ['my-accessible-projects'],
    queryFn: fetchAccessibleProjects,
    enabled: isOpen,
    staleTime: 30_000,
  });

  const numericProjId = projectId ? Number(projectId) : null;
  const { data: epics = [] } = useQuery({
    queryKey: ['project-epics', numericProjId],
    queryFn: () => fetchProjectEpics(numericProjId!),
    enabled: Boolean(isOpen && numericProjId),
    staleTime: 30_000,
  });

  const { data: sprints = [] } = useQuery({
    queryKey: ['project-sprints-convert', numericProjId],
    queryFn: () => fetchProjectSprints(numericProjId!),
    enabled: Boolean(isOpen && numericProjId),
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!isOpen) return;
    setProjectId('');
    setIssueTypeId(defaultIssueTypeId ? String(defaultIssueTypeId) : '');
    setEpicId('');
    setSprintId('');
    setError(null);
  }, [isOpen, defaultIssueTypeId]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!numericProjId) {
      setError('Please select a project.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const payload: ConvertQuickTaskPayload = {
        project_id: numericProjId,
        ...(issueTypeId ? { issue_type_id: Number(issueTypeId) } : {}),
        ...(epicId ? { epic_id: Number(epicId) } : {}),
        ...(sprintId ? { sprint_id: Number(sprintId) } : {}),
      };
      await convertQuickTaskApi(taskId, payload);
      onConverted();
      onClose();
    } catch (err) {
      setError(parseApiError(err, 'Could not link this task to the project').message);
    } finally {
      setBusy(false);
    }
  };

  const project = projects.find((p) => p.project_id === numericProjId);
  const openSprints = sprints.filter((s) => s.status !== 'completed');

  return (
    <JiraModal
      title={`Link ${taskCode} to a project`}
      size="md"
      zIndex={70}
      onClose={onClose}
      onSubmit={handleSubmit}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={busy} className={J_BTN_SUBTLE}>
            Cancel
          </button>
          <button type="submit" disabled={busy || !numericProjId} className={J_BTN_PRIMARY}>
            {busy ? <Spinner className="h-3.5 w-3.5" /> : <FolderKanban className="h-3.5 w-3.5" />}
            Link to project
          </button>
        </>
      }
    >
      <p className="text-[13px] text-[#42526E]">
        <span className="font-semibold text-[#172B4D]">{taskTitle}</span> will appear on the project board with the project's own issue key. You can still find it by its old code, {taskCode}.
      </p>
      {error && <JBanner>{error}</JBanner>}

      <div>
        <label className={J_LABEL}>
          Project <span className="text-[#DE350B]">*</span>
        </label>
        <SearchSelect
          aria-label="Target project"
          value={projectId}
          onChange={(v) => {
            setProjectId(v);
            setEpicId('');
            setSprintId('');
          }}
          options={projects.map((p) => ({
            value: String(p.project_id),
            label: `${p.project_no} · ${p.project_name}`,
          }))}
          placeholder={projectsLoading ? 'Loading projects…' : 'Select project'}
          searchPlaceholder="Search projects…"
          disabled={projectsLoading}
        />
      </div>

      {project && (
        <ul className="space-y-1 rounded-[3px] bg-[#DEEBFF] px-3 py-2 text-[13px] text-[#172B4D]" aria-label="What happens next">
          <li>{projectApproverNote(project)}</li>
          <li>
            {loggedMinutes > 0
              ? `The ${formatMinutesJiraCompact(loggedMinutes)} already logged moves with the task and counts in the project.`
              : 'Time you log on this task counts in the project.'}
          </li>
        </ul>
      )}

      {issueTypeLookups.length > 0 && (
        <div>
          <label className={J_LABEL}>Issue Type</label>
          <SearchSelect
            aria-label="Issue type"
            value={issueTypeId}
            onChange={setIssueTypeId}
            options={issueTypeLookups.map((opt) => ({
              value: String(opt.id),
              label: opt.label,
            }))}
            placeholder="Keep current"
            clearable
          />
        </div>
      )}

      {numericProjId && openSprints.length > 0 && (
        <div>
          <label className={J_LABEL}>Sprint</label>
          <SearchSelect
            aria-label="Sprint"
            value={sprintId}
            onChange={setSprintId}
            options={openSprints.map((s) => ({
              value: String(s.sprint_id),
              label: `${s.sprint_name} (${s.status})`,
            }))}
            placeholder="Backlog (no sprint)"
            clearable
          />
        </div>
      )}

      {numericProjId && epics.length > 0 && (
        <div>
          <label className={J_LABEL}>Epic</label>
          <SearchSelect
            aria-label="Epic"
            value={epicId}
            onChange={setEpicId}
            options={epics.map((ep) => ({
              value: String(ep.epic_id),
              label: `${ep.epic_key} · ${ep.name}`,
            }))}
            placeholder="No epic"
            clearable
          />
        </div>
      )}
    </JiraModal>
  );
};
