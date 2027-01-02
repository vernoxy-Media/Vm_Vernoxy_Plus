import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Archive,
  Check,
  Copy,
  Download,
  FileText,
  Package,
  Pencil,
  Plus,
  Rocket,
  Trash2,
} from 'lucide-react';
import {
  JBanner,
  JField,
  J_BTN_DANGER,
  J_BTN_PRIMARY,
  J_BTN_SUBTLE,
  J_INPUT,
  JiraModal,
} from '@/shared/ui/JiraModal';
import { RowActionsMenu, type RowAction } from '@/shared/ui/RowActionsMenu';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { parseApiError } from '@/shared/utils/api-error';
import {
  computeProgressSegments,
  isAfterDeadline,
  VERSION_STATUS_META,
  type ProjectVersionItem,
  type VersionStatus,
} from '@/features/tasks/utils/release-notes';
import { IssueTypeIcon } from '@/features/tasks/components/IssueTypeIcon';
import {
  createProjectVersion,
  deleteProjectVersion,
  exportReleaseNotesXlsx,
  fetchProjectVersions,
  fetchVersionReleaseNotes,
  releaseProjectVersion,
  updateProjectVersion,
} from '../api/versions.api';
import { SectionLoader } from '@/shared/ui/Loader';

/** Jira shows version dates as "1 Feb 2027"; the API sends plain YYYY-MM-DD. */
const fmtVersionDate = (d?: string | null) =>
  d
    ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : null;

interface ProjectReleasesViewProps {
  projectId: number;
  /** The project's own deadline: a release planned after it is allowed, but pointed out. */
  projectDeadline?: string | null;
  projectName: string;
  canManage: boolean;
  onOpenIssue?: (taskId: number) => void;
}

/** A reminder, not a rule: a date can be moved on purpose, and the deadline may still change. */
const DeadlineNote: React.FC<{ releaseDate: string; deadline?: string | null }> = ({ releaseDate, deadline }) =>
  isAfterDeadline(releaseDate, deadline) ? (
    <div role="status" className="flex items-start gap-2 rounded-[3px] border border-[#FFE380] bg-[#FFFAE6] px-3 py-2 text-[13px] text-[#172B4D]">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF8B00]" />
      <span>This release date is after the project deadline ({fmtVersionDate(deadline)}).</span>
    </div>
  ) : null;

const VersionFormModal: React.FC<{
  projectId: number;
  projectDeadline?: string | null;
  initial?: ProjectVersionItem | null;
  onClose: () => void;
  onSaved: () => void;
}> = ({ projectId, projectDeadline, initial, onClose, onSaved }) => {
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [startDate, setStartDate] = useState(initial?.start_date ?? '');
  const [releaseDate, setReleaseDate] = useState(initial?.release_date ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Version name is required.');
      return;
    }
    if (startDate && releaseDate && startDate > releaseDate) {
      setError('Start date cannot be after release date.');
      return;
    }

    setSaving(true);
    try {
      if (initial) {
        await updateProjectVersion(projectId, initial.version_id, {
          name: trimmed,
          description: description.trim() || null,
          start_date: startDate || null,
          release_date: releaseDate || null,
        });
      } else {
        await createProjectVersion(projectId, {
          name: trimmed,
          description: description.trim() || null,
          start_date: startDate || null,
          release_date: releaseDate || null,
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(parseApiError(err, 'Could not save version.').message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <JiraModal
      title={initial ? `Edit ${initial.name}` : 'Create version'}
      onClose={onClose}
      onSubmit={handleSubmit}
      size="sm"
      footer={
        <>
          <button type="button" onClick={onClose} className={J_BTN_SUBTLE} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className={J_BTN_PRIMARY} disabled={saving}>
            {saving ? 'Saving…' : initial ? 'Save changes' : 'Create version'}
          </button>
        </>
      }
    >
      {error && <JBanner tone="error">{error}</JBanner>}
      <JField label="Name" required htmlFor="version-name-input">
        <input
          id="version-name-input"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. v1.2.0"
          maxLength={100}
          className={J_INPUT}
          autoFocus
        />
      </JField>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <JField label="Start date" optional htmlFor="version-start-date">
          <input
            id="version-start-date"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className={J_INPUT}
          />
        </JField>
        <JField label="Release date" optional htmlFor="version-release-date">
          <input
            id="version-release-date"
            type="date"
            value={releaseDate}
            onChange={(e) => setReleaseDate(e.target.value)}
            className={J_INPUT}
          />
        </JField>
      </div>
      <DeadlineNote releaseDate={releaseDate} deadline={projectDeadline} />
      <JField label="Description" optional htmlFor="version-desc">
        <textarea
          id="version-desc"
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Scope summary or release highlights…"
          className={J_INPUT}
        />
      </JField>
    </JiraModal>
  );
};

const ReleaseVersionModal: React.FC<{
  projectId: number;
  projectDeadline?: string | null;
  version: ProjectVersionItem;
  otherVersions: ProjectVersionItem[];
  onClose: () => void;
  onReleased: (movedCount: number) => void;
}> = ({ projectId, projectDeadline, version, otherVersions, onClose, onReleased }) => {
  const unresolvedCount = version.progress.unresolved_issues;
  const availableTargets = otherVersions.filter(
    (v) => v.version_id !== version.version_id && v.status !== 'archived',
  );
  const [releaseDate, setReleaseDate] = useState(
    version.release_date ?? new Date().toISOString().slice(0, 10),
  );
  const [action, setAction] = useState<'move' | 'leave'>(
    unresolvedCount > 0 && availableTargets.length > 0 ? 'move' : 'leave',
  );
  const [targetVersionId, setTargetVersionId] = useState(
    availableTargets[0] ? String(availableTargets[0].version_id) : '',
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (unresolvedCount > 0 && action === 'move' && !targetVersionId) {
      setError('Select a target version to move unresolved issues into.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await releaseProjectVersion(projectId, version.version_id, {
        release_date: releaseDate || null,
        unresolved_action: unresolvedCount > 0 ? action : 'leave',
        move_to_version_id:
          unresolvedCount > 0 && action === 'move' ? Number(targetVersionId) : null,
      });
      onReleased(res.moved_count);
      onClose();
    } catch (err) {
      setError(parseApiError(err, 'Failed to release version.').message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <JiraModal
      title={`Release ${version.name}`}
      onClose={onClose}
      onSubmit={handleSubmit}
      size="sm"
      footer={
        <>
          <button type="button" onClick={onClose} className={J_BTN_SUBTLE} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" className={J_BTN_PRIMARY} disabled={submitting}>
            <Rocket className="h-3.5 w-3.5" />
            <span>{submitting ? 'Releasing…' : 'Release'}</span>
          </button>
        </>
      }
    >
      {error && <JBanner tone="error">{error}</JBanner>}
      <JField label="Release date" htmlFor="rel-modal-date">
        <input
          id="rel-modal-date"
          type="date"
          value={releaseDate}
          onChange={(e) => setReleaseDate(e.target.value)}
          className={J_INPUT}
        />
      </JField>
      <DeadlineNote releaseDate={releaseDate} deadline={projectDeadline} />

      {unresolvedCount > 0 ? (
        <div className="space-y-3 rounded-[3px] border border-[#FFE380] bg-[#FFFAE6] p-3">
          <div className="flex items-start gap-2 text-[13px] text-[#172B4D]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF8B00]" />
            <span>
              <strong>{unresolvedCount}</strong> unresolved issue
              {unresolvedCount === 1 ? ' remains' : 's remain'} in{' '}
              <strong>{version.name}</strong>. What would you like to do?
            </span>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[#172B4D]">
            <input
              type="radio"
              name="unresolved-action"
              checked={action === 'move'}
              disabled={availableTargets.length === 0}
              onChange={() => setAction('move')}
            />
            <span>Move unresolved issues to another version</span>
          </label>

          {action === 'move' && availableTargets.length > 0 && (
            <div className="pl-6">
              <SearchSelect
                value={targetVersionId}
                onChange={setTargetVersionId}
                placeholder="Choose destination version…"
                options={availableTargets.map((v) => ({
                  value: String(v.version_id),
                  label: `${v.name} (${v.status})`,
                }))}
              />
            </div>
          )}

          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[#172B4D]">
            <input
              type="radio"
              name="unresolved-action"
              checked={action === 'leave'}
              onChange={() => setAction('leave')}
            />
            <span>Leave them in this version</span>
          </label>
        </div>
      ) : (
        <JBanner tone="info">
          All issues in <strong>{version.name}</strong> are completed. Ready to release!
        </JBanner>
      )}
    </JiraModal>
  );
};

const ReleaseNotesModal: React.FC<{
  projectId: number;
  version: ProjectVersionItem;
  onClose: () => void;
  onOpenIssue?: (taskId: number) => void;
}> = ({ projectId, version, onClose, onOpenIssue }) => {
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ['release-notes', projectId, version.version_id],
    queryFn: () => fetchVersionReleaseNotes(projectId, version.version_id),
  });

  const handleCopyMarkdown = async () => {
    if (!data?.markdown) return;
    await navigator.clipboard.writeText(data.markdown);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportReleaseNotesXlsx(projectId, version.version_id, version.name);
    } finally {
      setExporting(false);
    }
  };

  const sections: Array<{ key: string; title: string; items: NonNullable<typeof data>['groups']['story'] }> =
    data
      ? [
          { key: 'story', title: 'Stories', items: data.groups.story },
          { key: 'task', title: 'Tasks', items: data.groups.task },
          { key: 'bug', title: 'Bugs', items: data.groups.bug },
        ].filter((s) => s.items.length > 0)
      : [];

  return (
    <JiraModal
      title={`Release notes — ${version.name}`}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button
            type="button"
            disabled={!data}
            onClick={() => void handleCopyMarkdown()}
            className={J_BTN_SUBTLE}
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#00875A]" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copied Markdown' : 'Copy as Markdown'}</span>
          </button>
          <button
            type="button"
            disabled={!data || exporting}
            onClick={() => void handleExport()}
            className={J_BTN_PRIMARY}
          >
            <Download className="h-3.5 w-3.5" />
            <span>{exporting ? 'Exporting…' : 'Export Excel'}</span>
          </button>
        </>
      }
    >
      {isLoading ? (
        <SectionLoader />
      ) : error ? (
        <JBanner tone="error">{parseApiError(error, 'Failed to load release notes.').message}</JBanner>
      ) : !data || sections.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-[#5E6C84]">
          No issues are linked to {version.name} yet.
        </p>
      ) : (
        <div className="space-y-5">
          {data.version.description && (
            <p className="rounded-[3px] bg-[#FAFBFC] p-3 text-[13px] text-[#42526E]">
              {data.version.description}
            </p>
          )}
          {sections.map((sec) => (
            <div key={sec.key} className="space-y-1.5">
              <h3 className="text-[12px] font-bold uppercase tracking-wide text-[#5E6C84]">
                {sec.title} ({sec.items.length})
              </h3>
              <div className="divide-y divide-[#EBECF0] rounded-[3px] border border-[#DFE1E6]">
                {sec.items.map((item) => (
                  <div
                    key={item.task_id}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <IssueTypeIcon
                        code={item.issue_type_code}
                        label={item.issue_type_label}
                        size={14}
                      />
                      <button
                        type="button"
                        onClick={() => onOpenIssue?.(item.task_id)}
                        className="shrink-0 cursor-pointer font-mono text-[12px] font-medium text-[color:var(--ac-main,#0052CC)] hover:underline"
                      >
                        {item.task_code}
                      </button>
                      <span className="truncate text-[#172B4D]">{item.title}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-[11px] text-[#5E6C84]">
                      {item.story_points !== null && (
                        <span className="rounded-full bg-[#EBECF0] px-1.5 py-0.5 font-semibold text-[#172B4D]">
                          {item.story_points}
                        </span>
                      )}
                      <span className="uppercase">{item.stage.replace('_', ' ')}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </JiraModal>
  );
};

export const ProjectReleasesView: React.FC<ProjectReleasesViewProps> = ({
  projectId,
  projectDeadline,
  projectName,
  canManage,
  onOpenIssue,
}) => {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<'all' | VersionStatus>('all');
  const [progressMode, setProgressMode] = useState<'issues' | 'points'>('issues');
  const [formModal, setFormModal] = useState<{ open: boolean; item?: ProjectVersionItem }>({ open: false });
  const [releaseModal, setReleaseModal] = useState<ProjectVersionItem | null>(null);
  const [notesModal, setNotesModal] = useState<ProjectVersionItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectVersionItem | null>(null);
  const [banner, setBanner] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  const { data: versions = [], isLoading, error } = useQuery({
    queryKey: ['project-versions', projectId],
    queryFn: () => fetchProjectVersions(projectId),
    // Progress bars change whenever issues change: always load fresh numbers when the page opens.
    refetchOnMount: 'always',
  });

  const filtered = useMemo(
    () =>
      statusFilter === 'all'
        ? versions
        : versions.filter((v) => v.status === statusFilter),
    [versions, statusFilter],
  );

  const refreshVersions = () => {
    void Promise.all([
      qc.invalidateQueries({ queryKey: ['project-versions', projectId] }),
      qc.invalidateQueries({ queryKey: ['issues-search'] }),
      qc.invalidateQueries({ queryKey: ['sprint-tasks'] }),
    ]);
  };

  const handleToggleArchive = async (v: ProjectVersionItem) => {
    try {
      const nextStatus: VersionStatus = v.status === 'archived' ? 'unreleased' : 'archived';
      await updateProjectVersion(projectId, v.version_id, { status: nextStatus });
      refreshVersions();
    } catch (err) {
      setBanner({ tone: 'error', text: parseApiError(err, 'Failed to update status.').message });
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteProjectVersion(projectId, deleteTarget.version_id);
      setDeleteTarget(null);
      refreshVersions();
      setBanner({ tone: 'success', text: 'Version deleted.' });
    } catch (err) {
      setBanner({ tone: 'error', text: parseApiError(err, 'Failed to delete version.').message });
    }
  };

  const renderProgressBar = (v: ProjectVersionItem) => {
    const seg = computeProgressSegments(v.progress, progressMode);
    if (seg.total === 0) {
      return <span className="text-[12px] text-[#7A869A]">No issues</span>;
    }
    const label =
      progressMode === 'points'
        ? `${v.progress.done_points}/${v.progress.total_points} pts`
        : `${v.progress.done_issues}/${v.progress.total_issues} done`;

    return (
      <div className="min-w-[140px] space-y-1">
        <div
          className="flex h-2 w-full overflow-hidden rounded-full bg-[#DFE1E6]"
          title={`Done: ${seg.donePct}% · In Progress: ${seg.inProgressPct}% · To Do: ${seg.todoPct}%`}
        >
          {seg.donePct > 0 && (
            <div style={{ width: `${seg.donePct}%` }} className="bg-[#00875A]" />
          )}
          {seg.inProgressPct > 0 && (
            <div style={{ width: `${seg.inProgressPct}%` }} className="bg-[#0052CC]" />
          )}
        </div>
        <div className="text-[11px] text-[#5E6C84]">{label}</div>
      </div>
    );
  };

  const rowActionsFor = (v: ProjectVersionItem): RowAction[] => {
    const actions: RowAction[] = [
      {
        label: 'Release notes',
        icon: FileText,
        onClick: () => setNotesModal(v),
      },
    ];
    if (canManage) {
      if (v.status === 'unreleased') {
        actions.push({
          label: 'Release…',
          icon: Rocket,
          onClick: () => setReleaseModal(v),
        });
      }
      actions.push({
        label: 'Edit',
        icon: Pencil,
        onClick: () => setFormModal({ open: true, item: v }),
      });
      actions.push({
        label: v.status === 'archived' ? 'Unarchive' : 'Archive',
        icon: Archive,
        onClick: () => void handleToggleArchive(v),
      });
      actions.push({
        label: 'Delete',
        icon: Trash2,
        danger: true,
        onClick: () => setDeleteTarget(v),
      });
    }
    return actions;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-semibold text-[#172B4D]">Releases</h2>
          <p className="text-[12px] text-[#5E6C84]">
            Track versions, release readiness, and generated release notes for {projectName}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] p-0.5 text-[12px]">
            {(['issues', 'points'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setProgressMode(m)}
                className={`cursor-pointer rounded-[2px] px-2.5 py-1 font-medium capitalize ${
                  progressMode === m
                    ? 'bg-white text-[#172B4D] shadow-xs'
                    : 'text-[#5E6C84] hover:text-[#172B4D]'
                }`}
              >
                By {m}
              </button>
            ))}
          </div>

          {canManage && (
            <button
              type="button"
              onClick={() => setFormModal({ open: true })}
              className={J_BTN_PRIMARY}
            >
              <Plus className="h-4 w-4" />
              <span>Create version</span>
            </button>
          )}
        </div>
      </div>

      {/* Status tabs */}
      <div className="flex flex-wrap gap-1.5">
        {(['all', 'unreleased', 'released', 'archived'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`cursor-pointer rounded-[3px] px-2.5 py-1 text-[12px] font-medium capitalize ${
              statusFilter === st
                ? 'bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-dark,#0747A6)]'
                : 'bg-[#F4F5F7] text-[#42526E] hover:bg-[#EBECF0]'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {banner && <JBanner tone={banner.tone}>{banner.text}</JBanner>}
      {error && <JBanner tone="error">{parseApiError(error, 'Could not load versions.').message}</JBanner>}

      {isLoading ? (
        <SectionLoader />
      ) : filtered.length === 0 ? (
        <div className="rounded-[3px] border border-[#DFE1E6] bg-white p-10 text-center">
          <Package className="mx-auto mb-2 h-8 w-8 text-[#97A0AF]" />
          <p className="text-[14px] font-semibold text-[#172B4D]">No versions yet</p>
          <p className="mt-1 text-[12px] text-[#5E6C84]">
            Versions group issues into shippable releases with progress tracking and release notes.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-hidden rounded-[3px] border border-[#DFE1E6] bg-white md:block">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#DFE1E6] bg-[#FAFBFC] text-[11px] font-semibold uppercase tracking-wide text-[#5E6C84]">
                  <th className="px-3 py-2.5">Version</th>
                  <th className="w-[125px] px-3 py-2.5">Status</th>
                  <th className="w-[190px] px-3 py-2.5">Progress</th>
                  <th className="w-[115px] px-3 py-2.5">Start date</th>
                  <th className="w-[130px] px-3 py-2.5">Release date</th>
                  <th className="w-[180px] px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBECF0]">
                {filtered.map((v) => {
                  const meta = VERSION_STATUS_META[v.status];
                  return (
                    <tr key={v.version_id} className="hover:bg-[#FAFBFC]">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-[#172B4D]">{v.name}</div>
                        {v.description && (
                          <p className="line-clamp-1 text-[12px] text-[#5E6C84]">{v.description}</p>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className={`rounded-[3px] px-1.5 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                          {v.is_overdue && (
                            <span className="rounded-[3px] bg-[#FFEBE6] px-1.5 py-0.5 text-[10px] font-bold text-[#BF2600]">
                              OVERDUE
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">{renderProgressBar(v)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-[12px] text-[#5E6C84]">{fmtVersionDate(v.start_date) ?? '—'}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-[12px] text-[#5E6C84]">
                        {fmtVersionDate(v.release_date) ?? '—'}
                        {v.status === 'unreleased' && isAfterDeadline(v.release_date, projectDeadline) && (
                          <div className="text-[11px] font-medium text-[#974F0C]">After deadline</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          {canManage && v.status === 'unreleased' && (
                            <button
                              type="button"
                              onClick={() => setReleaseModal(v)}
                              className="cursor-pointer rounded-[3px] bg-[#F4F5F7] px-2 py-1 text-[12px] font-medium text-[#172B4D] hover:bg-[#EBECF0]"
                            >
                              Release
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setNotesModal(v)}
                            className="cursor-pointer rounded-[3px] px-2 py-1 text-[12px] font-medium text-[color:var(--ac-main,#0052CC)] hover:bg-[#F4F5F7]"
                          >
                            Notes
                          </button>
                          <RowActionsMenu actions={rowActionsFor(v)} label={`Actions for ${v.name}`} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile stacked cards */}
          <div className="space-y-2.5 md:hidden">
            {filtered.map((v) => {
              const meta = VERSION_STATUS_META[v.status];
              return (
                <div
                  key={v.version_id}
                  className="space-y-2 rounded-[3px] border border-[#DFE1E6] bg-white p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[#172B4D]">{v.name}</span>
                        <span className={`rounded-[3px] px-1.5 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                        {v.is_overdue && (
                          <span className="rounded-[3px] bg-[#FFEBE6] px-1.5 py-0.5 text-[10px] font-bold text-[#BF2600]">
                            OVERDUE
                          </span>
                        )}
                      </div>
                      {v.description && (
                        <p className="mt-1 text-[12px] text-[#5E6C84]">{v.description}</p>
                      )}
                    </div>
                    <RowActionsMenu actions={rowActionsFor(v)} label={`Actions for ${v.name}`} />
                  </div>
                  {renderProgressBar(v)}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[12px] text-[#5E6C84]">
                    <span>
                      {fmtVersionDate(v.start_date) ?? '—'} → {fmtVersionDate(v.release_date) ?? 'Unscheduled'}
                    </span>
                    <div className="flex items-center gap-2">
                      {canManage && v.status === 'unreleased' && (
                        <button
                          type="button"
                          onClick={() => setReleaseModal(v)}
                          className="cursor-pointer rounded-[3px] bg-[color:var(--ac-50,#DEEBFF)] px-2 py-0.5 text-[12px] font-medium text-[color:var(--ac-dark,#0747A6)]"
                        >
                          Release
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotesModal(v)}
                        className="cursor-pointer text-[12px] font-medium text-[color:var(--ac-main,#0052CC)]"
                      >
                        Notes
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {formModal.open && (
        <VersionFormModal
          projectId={projectId}
          projectDeadline={projectDeadline}
          initial={formModal.item}
          onClose={() => setFormModal({ open: false })}
          onSaved={refreshVersions}
        />
      )}

      {releaseModal && (
        <ReleaseVersionModal
          projectId={projectId}
          projectDeadline={projectDeadline}
          version={releaseModal}
          otherVersions={versions}
          onClose={() => setReleaseModal(null)}
          onReleased={(movedCount) => {
            refreshVersions();
            setBanner({
              tone: 'success',
              text:
                movedCount > 0
                  ? `Released ${releaseModal.name} and moved ${movedCount} unresolved issue(s).`
                  : `Released ${releaseModal.name}.`,
            });
          }}
        />
      )}

      {notesModal && (
        <ReleaseNotesModal
          projectId={projectId}
          version={notesModal}
          onClose={() => setNotesModal(null)}
          onOpenIssue={onOpenIssue}
        />
      )}

      {deleteTarget && (
        <JiraModal
          title="Delete version"
          size="sm"
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <button type="button" onClick={() => setDeleteTarget(null)} className={J_BTN_SUBTLE}>
                Cancel
              </button>
              <button type="button" onClick={() => void handleDelete()} className={J_BTN_DANGER}>
                Delete
              </button>
            </>
          }
        >
          <p className="text-[14px] text-[#172B4D]">
            Delete <strong>{deleteTarget.name}</strong>? Issues currently targeting it will remain active with no fix version.
          </p>
        </JiraModal>
      )}
    </div>
  );
};
