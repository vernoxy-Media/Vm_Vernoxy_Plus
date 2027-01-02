import React, { useState } from 'react';
import { Clock, Pause, Pencil, Play, Trash2, TriangleAlert } from 'lucide-react';
import { JiraAvatar } from '@/shared/ui/JiraAvatar';
import type { BugWorkLogItem, BugWorkLogPayload } from '../types';
import { bugWorkState, toLocalInput, workDuration, type BugWorkFields } from '../utils/bug-work';
import { Spinner } from '@/shared/ui/Loader';

const BTN = 'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[3px] px-3 text-[14px] font-medium transition disabled:cursor-not-allowed disabled:opacity-50';
const PRIMARY = `${BTN} bg-[color:var(--ac-main,#0052CC)] text-white hover:bg-[color:var(--ac-hover,#0065FF)]`;
const SUBTLE = `${BTN} bg-[rgba(9,30,66,0.04)] text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]`;
const FIELD = 'w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D] placeholder:text-[#7A869A] focus:border-[color:var(--ac-400,#4C9AFF)] focus:bg-white focus:outline-none';
const LABEL = 'mb-1 block text-[12px] font-semibold text-[#5E6C84]';

const BADGE = {
  running: { label: 'Running', cls: 'bg-[#E3FCEF] text-[#006644]', Icon: Play },
  paused: { label: 'Paused', cls: 'bg-[#FFF0B3] text-[#172B4D]', Icon: Pause },
  on_hold: { label: 'On hold', cls: 'bg-[#FFEBE6] text-[#BF2600]', Icon: TriangleAlert },
} as const;

/** "Running", "Paused" or "On hold" next to a bug's status; nothing when no work is going on. */
export const BugWorkBadge: React.FC<{ bug: BugWorkFields & { on_hold_reason?: string | null } }> = ({ bug }) => {
  const state = bugWorkState(bug);
  if (!state) return null;
  const { label, cls, Icon } = BADGE[state];
  return (
    <span title={state === 'on_hold' ? (bug.on_hold_reason ?? undefined) : undefined} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-[3px] px-1.5 py-px text-[11px] font-bold ${cls}`}>
      <Icon className="h-2.5 w-2.5" /> {label}
    </span>
  );
};

/** Why the bug has to wait. */
export const BugHoldForm: React.FC<{ busy: boolean; onSubmit: (reason: string) => void; onCancel: () => void }> = ({ busy, onSubmit, onCancel }) => {
  const [reason, setReason] = useState('');
  return (
    <form
      className="space-y-2 rounded-[3px] bg-[#F4F5F7] p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (reason.trim()) onSubmit(reason.trim());
      }}
    >
      <label className={LABEL} htmlFor="bug-hold-reason">
        Why is this bug on hold?
      </label>
      <textarea id="bug-hold-reason" autoFocus rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: waiting for the client's answer" className={`${FIELD} resize-none py-1.5`} />
      <p className="text-[12px] text-[#5E6C84]">The timer stops. The project manager and the others on this bug are told.</p>
      <div className="flex gap-2">
        <button type="submit" disabled={busy || !reason.trim()} className={PRIMARY}>
          Put on hold
        </button>
        <button type="button" onClick={onCancel} className={SUBTLE}>
          Cancel
        </button>
      </div>
    </form>
  );
};

interface LogFormProps {
  initial?: BugWorkLogItem | null;
  defaultCategory: 'development' | 'qa';
  onSave: (p: BugWorkLogPayload) => Promise<void>;
  onClose: () => void;
}

const LogWorkForm: React.FC<LogFormProps> = ({ initial, defaultCategory, onSave, onClose }) => {
  const [spent, setSpent] = useState(initial ? workDuration(initial.duration_seconds) : '');
  const [started, setStarted] = useState(initial ? toLocalInput(new Date(initial.started_at)) : '');
  const [category, setCategory] = useState(initial?.category ?? defaultCategory);
  const [note, setNote] = useState(initial?.description ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave({ time_spent: spent.trim(), started_at: started ? new Date(started).toISOString() : undefined, category, description: note.trim() });
      onClose();
    } catch (err) {
      const x = err as { detail?: string; message?: string } | null;
      setError(x?.detail || x?.message || 'Could not save the work log');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} aria-label={initial ? 'Edit work log' : 'Log work'} className="space-y-3 rounded-[3px] bg-[#F4F5F7] p-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className={LABEL} htmlFor="bug-log-spent">
            Time spent
          </label>
          <input id="bug-log-spent" autoFocus required value={spent} onChange={(e) => setSpent(e.target.value)} placeholder="1h 30m" className={`${FIELD} h-8`} />
        </div>
        <div>
          <label className={LABEL} htmlFor="bug-log-started">
            Date started
          </label>
          <input id="bug-log-started" type="datetime-local" value={started} max={toLocalInput(new Date())} onChange={(e) => setStarted(e.target.value)} className={`${FIELD} h-8`} />
        </div>
        <div>
          <label className={LABEL} htmlFor="bug-log-category">
            Work type
          </label>
          <select id="bug-log-category" value={category} onChange={(e) => setCategory(e.target.value as typeof category)} className={`${FIELD} h-8`}>
            <option value="development">Development</option>
            <option value="qa">QA testing</option>
          </select>
        </div>
      </div>
      <div>
        <label className={LABEL} htmlFor="bug-log-note">
          Work description
        </label>
        <textarea id="bug-log-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you do? (optional)" className={`${FIELD} resize-none py-1.5`} />
      </div>
      {error && (
        <p role="alert" className="text-[13px] text-[#BF2600]">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || !spent.trim()} className={PRIMARY}>
          {busy && <Spinner className="h-3.5 w-3.5" />} Save
        </button>
        <button type="button" onClick={onClose} className={SUBTLE}>
          Cancel
        </button>
      </div>
    </form>
  );
};

interface WorkLogProps {
  logs: BugWorkLogItem[];
  currentEmpId?: number;
  canModerate: boolean;
  defaultCategory: 'development' | 'qa';
  onSave: (p: BugWorkLogPayload, workLogId?: number) => Promise<void>;
  onDelete: (workLogId: number) => Promise<void>;
}

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** The "Work log" tab: every timed stretch and the work people logged by hand. */
export const BugWorkLog: React.FC<WorkLogProps> = ({ logs, currentEmpId, canModerate, defaultCategory, onSave, onDelete }) => {
  const [form, setForm] = useState<'new' | number | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const remove = async (id: number) => {
    setError(null);
    try {
      await onDelete(id);
      setConfirming(null);
    } catch (err) {
      const x = err as { detail?: string; message?: string } | null;
      setError(x?.detail || x?.message || 'Could not delete the work log');
    }
  };

  return (
    <div className="space-y-4">
      {form === 'new' ? (
        <LogWorkForm defaultCategory={defaultCategory} onSave={(p) => onSave(p)} onClose={() => setForm(null)} />
      ) : (
        <button type="button" onClick={() => setForm('new')} className={SUBTLE}>
          <Clock className="h-3.5 w-3.5" /> Log work
        </button>
      )}
      {error && (
        <p role="alert" className="text-[13px] text-[#BF2600]">
          {error}
        </p>
      )}
      {logs.length === 0 ? (
        <p className="py-4 text-center text-[14px] text-[#7A869A]">No work logged yet.</p>
      ) : (
        <ul className="space-y-3">
          {logs.map((w) => {
            const id = w.work_log_id;
            if (id !== null && form === id) {
              return (
                <li key={`m${id}`}>
                  <LogWorkForm initial={w} defaultCategory={defaultCategory} onSave={(p) => onSave(p, id)} onClose={() => setForm(null)} />
                </li>
              );
            }
            const mine = id !== null && (canModerate || w.employee_id === currentEmpId);
            return (
              <li key={id !== null ? `m${id}` : `t${w.started_at}${w.employee_id}`} className="flex gap-3">
                <JiraAvatar name={w.employee_name} id={w.employee_id ?? 0} size={32} />
                <div className="min-w-0 flex-1 text-[14px]">
                  <p>
                    <b className="font-semibold text-[#172B4D]">{w.employee_name}</b> <span className="text-[#5E6C84]">logged</span> <b className="font-semibold tabular-nums">{workDuration(w.duration_seconds)}</b>
                    <span className="ml-2 text-[12px] text-[#5E6C84]">{when(w.started_at)}</span>
                  </p>
                  <p className="mt-0.5 text-[12px] text-[#5E6C84]">
                    {w.category === 'qa' ? 'QA testing' : w.rework ? 'Rework' : 'Development'} · {w.source === 'timer' ? 'Timer' : 'Logged by hand'}
                  </p>
                  {w.description && <p className="mt-1 whitespace-pre-wrap text-[#172B4D]">{w.description}</p>}
                  {mine &&
                    (confirming === id ? (
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px]">
                        Delete this work log?
                        <button type="button" onClick={() => remove(id)} className="cursor-pointer font-semibold text-[#BF2600] hover:underline">
                          Delete
                        </button>
                        <button type="button" onClick={() => setConfirming(null)} className="cursor-pointer text-[#42526E] hover:underline">
                          Cancel
                        </button>
                      </p>
                    ) : (
                      <p className="mt-1 flex gap-3 text-[12px] text-[#5E6C84]">
                        <button type="button" onClick={() => setForm(id)} className="inline-flex cursor-pointer items-center gap-1 hover:text-[#172B4D] hover:underline">
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                        <button type="button" onClick={() => setConfirming(id)} className="inline-flex cursor-pointer items-center gap-1 hover:text-[#172B4D] hover:underline">
                          <Trash2 className="h-3 w-3" /> Delete
                        </button>
                      </p>
                    ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
