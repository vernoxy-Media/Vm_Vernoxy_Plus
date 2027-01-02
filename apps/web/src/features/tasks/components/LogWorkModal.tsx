import React, { useMemo, useState } from 'react';
import { JBanner, JField, JiraModal, J_BTN_DANGER, J_BTN_PRIMARY, J_BTN_SUBTLE, J_INPUT } from '@/shared/ui/JiraModal';
import { parseApiError } from '@/shared/utils/api-error';
import { useTimeTrackingSettings } from '../api/time-tracking-settings.api';
import {
  createWorkLog,
  deleteWorkLog,
  updateWorkLog,
  type RemainingMode,
  type TaskWorkLogEntry,
  type WorkLogCategory,
} from '../api/task-work-logs.api';
import { formatMinutesJiraCompact, parseQuickDurationMinutes } from './time-tracking-bar.utils';

export const WORK_LOG_CATEGORY_META: Record<WorkLogCategory, { label: string; chip: string; dot: string }> = {
  development: { label: 'Development', chip: 'bg-[#DEEBFF] text-[#0747A6]', dot: 'bg-[#0052CC]' },
  qa: { label: 'QA', chip: 'bg-[#FFF0B3] text-[#974F0C]', dot: 'bg-[#FF991F]' },
  bug_fix: { label: 'Rework / bug-fix', chip: 'bg-[#FFEBE6] text-[#BF2600]', dot: 'bg-[#DE350B]' },
};

export interface LogWorkModalProps {
  taskId: number;
  taskCode?: string;
  /** Set to edit an existing log instead of creating one. */
  entry?: TaskWorkLogEntry | null;
  defaultCategory?: WorkLogCategory;
  /** Pre-fill "Date started" (e.g. a timesheet cell). */
  defaultStartedAt?: Date;
  /** Current remaining estimate in minutes, shown next to "Adjust automatically". */
  remainingMinutes?: number | null;
  /** The issue is Done: a reason is required (PM / Admin only). */
  isCompleted?: boolean;
  onClose: () => void;
  onSaved: () => void;
}

/** "YYYY-MM-DDTHH:mm" in local time, for <input type="datetime-local">. */
function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Jira's "Time tracking" (Log work) dialog: time spent, date started, category, remaining
 * estimate (adjust automatically / leave / set to) and a description.
 */
export const LogWorkModal: React.FC<LogWorkModalProps> = ({
  taskId,
  taskCode,
  entry,
  defaultCategory = 'development',
  defaultStartedAt,
  remainingMinutes,
  isCompleted = false,
  onClose,
  onSaved,
}) => {
  const { config } = useTimeTrackingSettings();
  const fmt = (m: number) => formatMinutesJiraCompact(m, config.working_hours_per_day, config.working_days_per_week);
  const editing = Boolean(entry);

  const [spent, setSpent] = useState(entry ? fmt(entry.duration_minutes) : '');
  const [startedAt, setStartedAt] = useState(toLocalInput(entry ? new Date(entry.started_at) : defaultStartedAt ?? new Date()));
  const [category, setCategory] = useState<WorkLogCategory>(entry?.category ?? defaultCategory);
  const [mode, setMode] = useState<RemainingMode>('auto');
  const [setTo, setSetTo] = useState('');
  const [description, setDescription] = useState(entry?.description ?? '');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const maxStart = useMemo(() => toLocalInput(new Date()), []);

  const parse = (raw: string, allowZero: boolean) =>
    parseQuickDurationMinutes(raw, {
      allowZero,
      maxMinutes: allowZero ? 144000 : 14400,
      hoursPerDay: config.working_hours_per_day,
      daysPerWeek: config.working_days_per_week,
    });

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const next: Record<string, string> = {};
    const spentParsed = parse(spent, false);
    if (!spentParsed.valid || !spentParsed.minutes) next.spent = spentParsed.error ?? 'Enter the time spent, e.g. 2h 30m.';
    const start = new Date(startedAt);
    if (Number.isNaN(start.getTime())) next.startedAt = 'Choose when the work started.';
    else if (start.getTime() > Date.now() + 60_000) next.startedAt = 'Date started cannot be in the future.';
    if (mode === 'set') {
      const r = parse(setTo, true);
      if (!r.valid || r.minutes === null) next.setTo = r.error ?? 'Enter the new remaining estimate, e.g. 3h.';
    }
    if (isCompleted && !reason.trim()) next.reason = 'A reason is required because this issue is Done.';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    setBanner(null);
    const payload = {
      duration: spent.trim(),
      started_at: start.toISOString(),
      category,
      description: description.trim() || null,
      remaining_mode: mode,
      ...(mode === 'set' ? { remaining_duration: setTo.trim() } : {}),
      ...(isCompleted ? { reason: reason.trim() } : {}),
    };
    try {
      if (entry) await updateWorkLog(taskId, entry.work_log_id, payload);
      else await createWorkLog(taskId, payload);
      onSaved();
      onClose();
    } catch (err) {
      setBanner(parseApiError(err, 'Could not save the work log.').message);
    } finally {
      setSaving(false);
    }
  };

  const remainingHint = remainingMinutes != null ? ` (now ${fmt(remainingMinutes)})` : '';

  return (
    <JiraModal
      title={`${editing ? 'Edit work log' : 'Log work'}${taskCode ? `: ${taskCode}` : ''}`}
      size="sm"
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <button type="button" className={J_BTN_SUBTLE} onClick={onClose}>Cancel</button>
          <button type="submit" className={J_BTN_PRIMARY} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
        </>
      }
    >
      <div className="space-y-4">
        {banner && <JBanner>{banner}</JBanner>}
        <div className="grid gap-4 sm:grid-cols-2">
          <JField label="Time spent" required htmlFor="lw-spent" error={errors.spent} hint="Use w d h m, e.g. 2h 30m">
            <input id="lw-spent" autoFocus className={J_INPUT} value={spent} onChange={(e) => setSpent(e.target.value)} placeholder="2h 30m" />
          </JField>
          <JField label="Date started" required htmlFor="lw-start" error={errors.startedAt}>
            <input id="lw-start" type="datetime-local" max={maxStart} className={J_INPUT} value={startedAt} onChange={(e) => setStartedAt(e.target.value)} />
          </JField>
        </div>

        <div>
          <span className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">Category</span>
          <div role="radiogroup" aria-label="Category" className="inline-flex rounded-[3px] bg-[#F4F5F7] p-0.5">
            {(Object.keys(WORK_LOG_CATEGORY_META) as WorkLogCategory[]).map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={category === c}
                onClick={() => setCategory(c)}
                className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[3px] px-3 text-[13px] font-medium transition ${
                  category === c ? 'bg-white text-[#172B4D] shadow-[0_1px_2px_rgba(9,30,66,0.25)]' : 'text-[#42526E] hover:text-[#172B4D]'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${WORK_LOG_CATEGORY_META[c].dot}`} />
                {WORK_LOG_CATEGORY_META[c].label}
              </button>
            ))}
          </div>
        </div>

        <fieldset>
          <legend className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">Remaining estimate</legend>
          <div className="space-y-1.5 text-[14px] text-[#172B4D]">
            {([
              ['auto', `Adjust automatically${remainingHint}`],
              ['leave', 'Leave estimate unchanged'],
              ['set', 'Set to'],
            ] as const).map(([value, label]) => (
              <label key={value} className="flex cursor-pointer items-center gap-2">
                <input type="radio" name="lw-remaining" checked={mode === value} onChange={() => setMode(value)} className="h-4 w-4 accent-[#0052CC]" />
                {label}
                {value === 'set' && mode === 'set' && (
                  <input
                    aria-label="New remaining estimate"
                    className={`${J_INPUT} ml-1 !w-28`}
                    value={setTo}
                    onChange={(e) => setSetTo(e.target.value)}
                    placeholder="3h"
                  />
                )}
              </label>
            ))}
            {errors.setTo && <p role="alert" className="text-[12px] text-[#BF2600]">{errors.setTo}</p>}
          </div>
        </fieldset>

        <JField label="Work description" optional htmlFor="lw-desc">
          <textarea id="lw-desc" rows={3} maxLength={2000} className={J_INPUT} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What did you work on?" />
        </JField>

        {isCompleted && (
          <JField label="Reason" required htmlFor="lw-reason" error={errors.reason} hint="This issue is Done, so the change is recorded in its history.">
            <input id="lw-reason" maxLength={500} className={J_INPUT} value={reason} onChange={(e) => setReason(e.target.value)} />
          </JField>
        )}
      </div>
    </JiraModal>
  );
};

/** Jira's "Delete work log" confirmation. A Done issue needs a reason (PM / Admin only). */
export const DeleteWorkLogModal: React.FC<{
  taskId: number;
  entry: TaskWorkLogEntry;
  isCompleted?: boolean;
  onClose: () => void;
  onDeleted: () => void;
}> = ({ taskId, entry, isCompleted = false, onClose, onDeleted }) => {
  const { config } = useTimeTrackingSettings();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const spent = formatMinutesJiraCompact(entry.duration_minutes, config.working_hours_per_day, config.working_days_per_week);

  const confirm = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isCompleted && !reason.trim()) {
      setError('A reason is required because this issue is Done.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await deleteWorkLog(taskId, entry.work_log_id, isCompleted ? { reason: reason.trim() } : {});
      onDeleted();
      onClose();
    } catch (err) {
      setError(parseApiError(err, 'Could not delete the work log.').message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <JiraModal
      title="Delete work log?"
      size="sm"
      onClose={onClose}
      onSubmit={confirm}
      footer={
        <>
          <button type="button" className={J_BTN_SUBTLE} onClick={onClose}>Cancel</button>
          <button type="submit" className={J_BTN_DANGER} disabled={saving}>{saving ? 'Deleting…' : 'Delete'}</button>
        </>
      }
    >
      <div className="space-y-3 text-[14px] text-[#172B4D]">
        {error && <JBanner>{error}</JBanner>}
        <p>
          <b>{spent}</b> logged by <b>{entry.employee_name}</b> will be removed and the time spent on this issue goes down. The remaining
          estimate is adjusted automatically.
        </p>
        {isCompleted && (
          <JField label="Reason" required htmlFor="dw-reason">
            <input id="dw-reason" autoFocus maxLength={500} className={J_INPUT} value={reason} onChange={(e) => setReason(e.target.value)} />
          </JField>
        )}
      </div>
    </JiraModal>
  );
};
