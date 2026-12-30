import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, SkipForward } from 'lucide-react';
import { useLookupsQuery } from '@/features/organization/hooks/use-master-data';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import {
  JiraModal,
  JBanner,
  J_BTN_DANGER,
  J_BTN_PRIMARY,
  J_BTN_SUBTLE,
  J_INPUT,
  J_LABEL,
} from '@/shared/ui/JiraModal';
import { parseApiError } from '@/shared/utils/api-error';
import {
  applyBulkTasks,
  previewBulkTasks,
  type BulkTasksResponse,
  type BulkTaskUpdatesPayload,
} from '../api/bulk-tasks.api';
import type { TaskLabel } from '../api/task-labels.api';
import type { TaskStage } from '../types';
import { Spinner } from '@/shared/ui/Loader';

export interface BulkEditModalProps {
  taskIds: number[];
  initialAction?: 'update' | 'delete';
  canDelete?: boolean;
  sprints?: Array<{ sprint_id: number; sprint_name: string; status: string }>;
  epics?: Array<{ epic_id: number; epic_key: string; name: string }>;
  versions?: Array<{ version_id: number; name: string }>;
  components?: Array<{ component_id: number; name: string }>;
  labels?: TaskLabel[];
  employees?: Array<{ emp_id: number; name: string }>;
  onClose: () => void;
  onCompleted: () => void;
}

const NO_CHANGE = '__keep__';
const CLEAR_VAL = '__clear__';

export const BulkEditModal: React.FC<BulkEditModalProps> = ({
  taskIds,
  initialAction = 'update',
  canDelete = true,
  sprints = [],
  epics = [],
  versions = [],
  components = [],
  labels = [],
  employees = [],
  onClose,
  onCompleted,
}) => {
  const { data: issueTypeLookups = [] } = useLookupsQuery('issue_type');

  const [action, setAction] = useState<'update' | 'delete'>(initialAction);
  const [priority, setPriority] = useState<string>(NO_CHANGE);
  const [stage, setStage] = useState<string>(NO_CHANGE);
  const [holdReason, setHoldReason] = useState('');
  const [note, setNote] = useState('');
  const [sprintId, setSprintId] = useState<string>(NO_CHANGE);
  const [epicId, setEpicId] = useState<string>(NO_CHANGE);
  const [fixVersionId, setFixVersionId] = useState<string>(NO_CHANGE);
  const [issueTypeId, setIssueTypeId] = useState<string>(NO_CHANGE);
  const [assigneeId, setAssigneeId] = useState<string>(NO_CHANGE);
  const [storyPointsMode, setStoryPointsMode] = useState<'keep' | 'clear' | 'set'>('keep');
  const [storyPointsVal, setStoryPointsVal] = useState('');
  const [addLabelIds, setAddLabelIds] = useState<number[]>([]);
  const [removeLabelIds, setRemoveLabelIds] = useState<number[]>([]);
  const [addComponentIds, setAddComponentIds] = useState<number[]>([]);
  const [removeComponentIds, setRemoveComponentIds] = useState<number[]>([]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewResult, setPreviewResult] = useState<BulkTasksResponse | null>(null);
  const [finalResult, setFinalResult] = useState<BulkTasksResponse | null>(null);

  const issueTypeOptions = useMemo(() => {
    const base = [
      { value: NO_CHANGE, label: 'Leave unchanged' },
      { value: CLEAR_VAL, label: 'Reset to default (Task)' },
    ];
    issueTypeLookups
      .filter((l) => l.code !== 'subtask')
      .forEach((l) => base.push({ value: String(l.id), label: l.label }));
    return base;
  }, [issueTypeLookups]);

  const buildPayload = (): BulkTaskUpdatesPayload | null => {
    const updates: BulkTaskUpdatesPayload = {};
    let hasAny = false;

    if (priority !== NO_CHANGE) {
      updates.priority = priority as 'low' | 'medium' | 'high';
      hasAny = true;
    }
    if (stage !== NO_CHANGE) {
      updates.stage = stage as TaskStage;
      if (stage === 'hold') updates.hold_reason = holdReason.trim();
      if (note.trim()) updates.note = note.trim();
      hasAny = true;
    }
    if (sprintId !== NO_CHANGE) {
      updates.sprint_id = sprintId === CLEAR_VAL ? null : Number(sprintId);
      hasAny = true;
    }
    if (epicId !== NO_CHANGE) {
      updates.epic_id = epicId === CLEAR_VAL ? null : Number(epicId);
      hasAny = true;
    }
    if (fixVersionId !== NO_CHANGE) {
      updates.fix_version_id = fixVersionId === CLEAR_VAL ? null : Number(fixVersionId);
      hasAny = true;
    }
    if (issueTypeId !== NO_CHANGE) {
      updates.issue_type_id = issueTypeId === CLEAR_VAL ? null : Number(issueTypeId);
      hasAny = true;
    }
    if (assigneeId !== NO_CHANGE) {
      updates.assignee_ids = [Number(assigneeId)];
      hasAny = true;
    }
    if (storyPointsMode === 'clear') {
      updates.story_points = null;
      hasAny = true;
    } else if (storyPointsMode === 'set') {
      const parsed = Number(storyPointsVal);
      if (!storyPointsVal.trim() || !Number.isFinite(parsed) || parsed < 0 || parsed > 999.9) {
        setError('Story points must be a number between 0 and 999.9.');
        return null;
      }
      updates.story_points = Math.round(parsed * 10) / 10;
      hasAny = true;
    }
    if (addLabelIds.length > 0) {
      updates.add_label_ids = addLabelIds;
      hasAny = true;
    }
    if (removeLabelIds.length > 0) {
      updates.remove_label_ids = removeLabelIds;
      hasAny = true;
    }
    if (addComponentIds.length > 0) {
      updates.add_component_ids = addComponentIds;
      hasAny = true;
    }
    if (removeComponentIds.length > 0) {
      updates.remove_component_ids = removeComponentIds;
      hasAny = true;
    }

    if (!hasAny) {
      setError('Choose at least one field to update.');
      return null;
    }
    if (updates.stage === 'hold' && !updates.hold_reason) {
      setError('Hold reason is mandatory when moving tasks to Hold.');
      return null;
    }
    return updates;
  };

  const handlePreview = async () => {
    setError(null);
    const updates = action === 'update' ? buildPayload() : undefined;
    if (action === 'update' && !updates) return;

    setBusy(true);
    try {
      const res = await previewBulkTasks({
        task_ids: taskIds,
        action,
        updates: updates ?? undefined,
      });
      setPreviewResult(res);
    } catch (err) {
      setError(parseApiError(err, 'Could not preview bulk changes').message);
    } finally {
      setBusy(false);
    }
  };

  const handleApply = async () => {
    setError(null);
    const updates = action === 'update' ? buildPayload() : undefined;
    if (action === 'update' && !updates) return;

    setBusy(true);
    try {
      const res = await applyBulkTasks({
        task_ids: taskIds,
        action,
        updates: updates ?? undefined,
      });
      setFinalResult(res);
      onCompleted();
    } catch (err) {
      setError(parseApiError(err, 'Bulk operation failed').message);
    } finally {
      setBusy(false);
    }
  };

  const resetPreview = () => setPreviewResult(null);

  const renderResultsList = (res: BulkTasksResponse, isFinal: boolean) => (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] px-3 py-2">
          <p className="text-[11px] font-bold uppercase text-[#5E6C84]">Selected</p>
          <p className="text-[18px] font-semibold text-[#172B4D]">{res.total}</p>
        </div>
        <div className="rounded-[3px] border border-[#ABF5D1] bg-[#E3FCEF]/60 px-3 py-2">
          <p className="text-[11px] font-bold uppercase text-[#006644]">
            {isFinal ? 'Updated' : 'Will update'}
          </p>
          <p className="text-[18px] font-semibold text-[#006644]">{res.updated_count}</p>
        </div>
        <div className="rounded-[3px] border border-[#FFE380] bg-[#FFFAE6]/70 px-3 py-2">
          <p className="text-[11px] font-bold uppercase text-[#974F0C]">
            {isFinal ? 'Skipped' : 'Will skip'}
          </p>
          <p className="text-[18px] font-semibold text-[#974F0C]">{res.skipped_count}</p>
        </div>
      </div>

      <div className="max-h-60 divide-y divide-[#DFE1E6] overflow-y-auto rounded-[3px] border border-[#DFE1E6] bg-white">
        {res.results.map((item) => {
          const ok = item.status === 'updated' || item.status === 'will_update';
          return (
            <div key={item.task_id} className="flex items-start justify-between gap-2 px-3 py-2 text-[12px]">
              <div className="min-w-0">
                <p className="truncate font-medium text-[#172B4D]">
                  {item.task_code ? `${item.task_code} · ` : `#${item.task_id} · `}
                  {item.title || 'Restricted issue'}
                </p>
                {item.reason && <p className="mt-0.5 text-[11px] text-[#974F0C]">{item.reason}</p>}
              </div>
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-[3px] px-1.5 py-0.5 text-[11px] font-semibold ${
                  ok ? 'bg-[#E3FCEF] text-[#006644]' : 'bg-[#FFFAE6] text-[#974F0C]'
                }`}
              >
                {ok ? <CheckCircle2 className="h-3 w-3" /> : <SkipForward className="h-3 w-3" />}
                {ok ? (isFinal ? 'Updated' : 'Ready') : 'Skipped'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );

  const footer = finalResult ? (
    <button type="button" onClick={onClose} className={J_BTN_PRIMARY}>
      Done
    </button>
  ) : previewResult ? (
    <>
      <button type="button" onClick={resetPreview} disabled={busy} className={J_BTN_SUBTLE}>
        Back
      </button>
      <button
        type="button"
        onClick={handleApply}
        disabled={busy || previewResult.updated_count === 0}
        className={action === 'delete' ? J_BTN_DANGER : J_BTN_PRIMARY}
      >
        {busy && <Spinner className="h-3.5 w-3.5" />}
        {action === 'delete'
          ? `Delete ${previewResult.updated_count} issue${previewResult.updated_count === 1 ? '' : 's'}`
          : `Apply to ${previewResult.updated_count} issue${previewResult.updated_count === 1 ? '' : 's'}`}
      </button>
    </>
  ) : (
    <>
      <button type="button" onClick={onClose} disabled={busy} className={J_BTN_SUBTLE}>
        Cancel
      </button>
      <button
        type="button"
        onClick={handlePreview}
        disabled={busy}
        className={action === 'delete' ? J_BTN_DANGER : J_BTN_PRIMARY}
      >
        {busy && <Spinner className="h-3.5 w-3.5" />}
        Preview changes
      </button>
    </>
  );

  return (
    <JiraModal
      title={`Bulk ${action === 'delete' ? 'delete' : 'edit'} (${taskIds.length} issue${taskIds.length === 1 ? '' : 's'})`}
      onClose={onClose}
      footer={footer}
      size="md"
    >
      <div className="space-y-4">
        {error && <JBanner tone="error">{error}</JBanner>}

        {finalResult ? (
          renderResultsList(finalResult, true)
        ) : previewResult ? (
          renderResultsList(previewResult, false)
        ) : (
          <>
            {canDelete && (
              <div className="inline-flex rounded-[3px] border border-[#DFE1E6] bg-[#F4F5F7] p-0.5 text-[12px]">
                <button
                  type="button"
                  onClick={() => setAction('update')}
                  className={`cursor-pointer rounded-[2px] px-3 py-1 font-medium transition ${
                    action === 'update' ? 'bg-white text-[#172B4D] shadow-xs' : 'text-[#5E6C84]'
                  }`}
                >
                  Edit fields
                </button>
                <button
                  type="button"
                  onClick={() => setAction('delete')}
                  className={`cursor-pointer rounded-[2px] px-3 py-1 font-medium transition ${
                    action === 'delete' ? 'bg-white text-[#DE350B] shadow-xs' : 'text-[#5E6C84]'
                  }`}
                >
                  Delete issues
                </button>
              </div>
            )}

            {action === 'delete' ? (
              <div className="flex items-start gap-2.5 rounded-[3px] border border-[#FFBDAD] bg-[#FFEBE6] p-3 text-[13px] text-[#BF2600]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">Soft-delete selected issues</p>
                  <p className="mt-0.5">
                    Completed tasks and items without delete permission will be automatically skipped. Click Preview to inspect affected issues before deleting.
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={J_LABEL}>Priority</label>
                  <SearchSelect
                    aria-label="Bulk priority"
                    value={priority}
                    onChange={setPriority}
                    options={[
                      { value: NO_CHANGE, label: 'Leave unchanged' },
                      { value: 'low', label: 'Low' },
                      { value: 'medium', label: 'Medium' },
                      { value: 'high', label: 'High' },
                    ]}
                  />
                </div>

                <div>
                  <label className={J_LABEL}>Stage</label>
                  <SearchSelect
                    aria-label="Bulk stage"
                    value={stage}
                    onChange={setStage}
                    options={[
                      { value: NO_CHANGE, label: 'Leave unchanged' },
                      { value: 'assigned', label: 'To Do' },
                      { value: 'in_progress', label: 'In Progress' },
                      { value: 'hold', label: 'On Hold' },
                      { value: 'in_qa', label: 'In QA' },
                      { value: 'requested', label: 'In Review' },
                      { value: 'completed', label: 'Done' },
                    ]}
                  />
                </div>

                {stage === 'hold' && (
                  <div className="sm:col-span-2">
                    <label className={J_LABEL}>Hold reason *</label>
                    <input
                      type="text"
                      value={holdReason}
                      onChange={(e) => setHoldReason(e.target.value)}
                      placeholder="Explain why selected issues are placed on hold"
                      className={J_INPUT}
                    />
                  </div>
                )}

                {stage !== NO_CHANGE && stage !== 'hold' && (
                  <div className="sm:col-span-2">
                    <label className={J_LABEL}>Transition note (optional)</label>
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Optional note added to task history"
                      className={J_INPUT}
                    />
                  </div>
                )}

                <div>
                  <label className={J_LABEL}>Issue Type</label>
                  <SearchSelect
                    aria-label="Bulk issue type"
                    value={issueTypeId}
                    onChange={setIssueTypeId}
                    options={issueTypeOptions}
                  />
                </div>

                {sprints.length > 0 && (
                  <div>
                    <label className={J_LABEL}>Sprint</label>
                    <SearchSelect
                      aria-label="Bulk sprint"
                      value={sprintId}
                      onChange={setSprintId}
                      options={[
                        { value: NO_CHANGE, label: 'Leave unchanged' },
                        { value: CLEAR_VAL, label: 'Move to Backlog' },
                        ...sprints
                          .filter((s) => s.status !== 'completed')
                          .map((s) => ({ value: String(s.sprint_id), label: s.sprint_name })),
                      ]}
                    />
                  </div>
                )}

                {epics.length > 0 && (
                  <div>
                    <label className={J_LABEL}>Epic</label>
                    <SearchSelect
                      aria-label="Bulk epic"
                      value={epicId}
                      onChange={setEpicId}
                      options={[
                        { value: NO_CHANGE, label: 'Leave unchanged' },
                        { value: CLEAR_VAL, label: 'Clear epic' },
                        ...epics.map((ep) => ({
                          value: String(ep.epic_id),
                          label: `${ep.epic_key} · ${ep.name}`,
                        })),
                      ]}
                    />
                  </div>
                )}

                {versions.length > 0 && (
                  <div>
                    <label className={J_LABEL}>Fix version</label>
                    <SearchSelect
                      aria-label="Bulk fix version"
                      value={fixVersionId}
                      onChange={setFixVersionId}
                      options={[
                        { value: NO_CHANGE, label: 'Leave unchanged' },
                        { value: CLEAR_VAL, label: 'Clear fix version' },
                        ...versions.map((v) => ({
                          value: String(v.version_id),
                          label: v.name,
                        })),
                      ]}
                    />
                  </div>
                )}

                {employees.length > 0 && (
                  <div>
                    <label className={J_LABEL}>Assignee</label>
                    <SearchSelect
                      aria-label="Bulk assignee"
                      value={assigneeId}
                      onChange={setAssigneeId}
                      options={[
                        { value: NO_CHANGE, label: 'Leave unchanged' },
                        ...employees.map((e) => ({ value: String(e.emp_id), label: e.name })),
                      ]}
                    />
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className={J_LABEL}>Story Points</label>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="w-48">
                      <SearchSelect
                        aria-label="Story points action"
                        value={storyPointsMode}
                        onChange={(v) => setStoryPointsMode(v as 'keep' | 'clear' | 'set')}
                        options={[
                          { value: 'keep', label: 'Leave unchanged' },
                          { value: 'set', label: 'Set story points' },
                          { value: 'clear', label: 'Clear estimate' },
                        ]}
                      />
                    </div>
                    {storyPointsMode === 'set' && (
                      <input
                        type="number"
                        min={0}
                        max={999.9}
                        step={0.5}
                        value={storyPointsVal}
                        onChange={(e) => setStoryPointsVal(e.target.value)}
                        placeholder="e.g. 3"
                        className={`${J_INPUT} !w-28`}
                      />
                    )}
                  </div>
                </div>

                {labels.length > 0 && (
                  <div className="space-y-2 sm:col-span-2">
                    <div>
                      <label className={J_LABEL}>Add Labels</label>
                      <div className="flex flex-wrap gap-1.5">
                        {labels.map((lbl) => {
                          const active = addLabelIds.includes(lbl.label_id);
                          return (
                            <button
                              key={`add-${lbl.label_id}`}
                              type="button"
                              onClick={() =>
                                setAddLabelIds((cur) =>
                                  cur.includes(lbl.label_id)
                                    ? cur.filter((id) => id !== lbl.label_id)
                                    : [...cur, lbl.label_id],
                                )
                              }
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-[3px] border px-2 py-0.5 text-[12px] font-medium transition ${
                                active
                                  ? 'border-[#0052CC] bg-[#DEEBFF] text-[#0747A6]'
                                  : 'border-[#DFE1E6] bg-white text-[#42526E] hover:bg-[#F4F5F7]'
                              }`}
                            >
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: lbl.color }}
                              />
                              {lbl.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className={J_LABEL}>Remove Labels</label>
                      <div className="flex flex-wrap gap-1.5">
                        {labels.map((lbl) => {
                          const active = removeLabelIds.includes(lbl.label_id);
                          return (
                            <button
                              key={`rm-${lbl.label_id}`}
                              type="button"
                              onClick={() =>
                                setRemoveLabelIds((cur) =>
                                  cur.includes(lbl.label_id)
                                    ? cur.filter((id) => id !== lbl.label_id)
                                    : [...cur, lbl.label_id],
                                )
                              }
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-[3px] border px-2 py-0.5 text-[12px] font-medium transition ${
                                active
                                  ? 'border-[#DE350B] bg-[#FFEBE6] text-[#BF2600]'
                                  : 'border-[#DFE1E6] bg-white text-[#42526E] hover:bg-[#F4F5F7]'
                              }`}
                            >
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: lbl.color }}
                              />
                              {lbl.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {components.length > 0 && (
                  <div className="space-y-2 sm:col-span-2">
                    <div>
                      <label className={J_LABEL}>Add Components</label>
                      <div className="flex flex-wrap gap-1.5">
                        {components.map((comp) => {
                          const active = addComponentIds.includes(comp.component_id);
                          return (
                            <button
                              key={`add-c-${comp.component_id}`}
                              type="button"
                              onClick={() =>
                                setAddComponentIds((cur) =>
                                  cur.includes(comp.component_id)
                                    ? cur.filter((id) => id !== comp.component_id)
                                    : [...cur, comp.component_id],
                                )
                              }
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-[3px] border px-2 py-0.5 text-[12px] font-medium transition ${
                                active
                                  ? 'border-[#403294] bg-[#EAE6FF] text-[#403294]'
                                  : 'border-[#DFE1E6] bg-white text-[#42526E] hover:bg-[#F4F5F7]'
                              }`}
                            >
                              {comp.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className={J_LABEL}>Remove Components</label>
                      <div className="flex flex-wrap gap-1.5">
                        {components.map((comp) => {
                          const active = removeComponentIds.includes(comp.component_id);
                          return (
                            <button
                              key={`rm-c-${comp.component_id}`}
                              type="button"
                              onClick={() =>
                                setRemoveComponentIds((cur) =>
                                  cur.includes(comp.component_id)
                                    ? cur.filter((id) => id !== comp.component_id)
                                    : [...cur, comp.component_id],
                                )
                              }
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-[3px] border px-2 py-0.5 text-[12px] font-medium transition ${
                                active
                                  ? 'border-[#DE350B] bg-[#FFEBE6] text-[#BF2600]'
                                  : 'border-[#DFE1E6] bg-white text-[#42526E] hover:bg-[#F4F5F7]'
                              }`}
                            >
                              {comp.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </JiraModal>
  );
};
