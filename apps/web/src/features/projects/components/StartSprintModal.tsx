import React, { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import { JiraModal } from '@/shared/ui/JiraModal';
import { parseApiError } from '@/shared/utils/api-error';
import type { SprintItem, StartSprintPayload } from '../types';
import { Spinner } from '@/shared/ui/Loader';

interface StartSprintModalProps {
  open: boolean;
  sprint: SprintItem | null;
  issueCount: number;
  pointsTotal: number;
  onClose: () => void;
  onConfirm: (sprintId: number, payload: StartSprintPayload) => Promise<void>;
}

export const StartSprintModal: React.FC<StartSprintModalProps> = ({
  open,
  sprint,
  issueCount,
  pointsTotal,
  onClose,
  onConfirm,
}) => {
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [goal, setGoal] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !sprint) return;
    setName(sprint.sprint_name || '');
    setStartDate(sprint.start_date?.slice(0, 10) || '');
    setEndDate(sprint.end_date?.slice(0, 10) || '');
    setGoal(sprint.sprint_goal || '');
    setError(null);
  }, [open, sprint]);

  if (!open || !sprint) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Sprint name is required.');
      return;
    }
    if (!startDate || !endDate || startDate > endDate) {
      setError('End date must be on or after the start date.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onConfirm(sprint.sprint_id, {
        sprint_name: name.trim(),
        start_date: startDate,
        end_date: endDate,
        sprint_goal: goal.trim(),
      });
      onClose();
    } catch (err) {
      setError(parseApiError(err, 'Could not start this sprint').message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <JiraModal
      title="Start sprint"
      onClose={onClose}
      onSubmit={submit}
      size="sm"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 cursor-pointer items-center rounded-[3px] px-3 text-[14px] font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[3px] bg-[color:var(--ac-main,#0052CC)] px-3.5 text-[14px] font-medium text-white hover:bg-[color:var(--ac-hover,#0065FF)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? <Spinner className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            Start
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[13px] text-[#5E6C84]">
          {issueCount} issue{issueCount === 1 ? '' : 's'}
          {pointsTotal > 0 ? ` · ${Number.isInteger(pointsTotal) ? pointsTotal : pointsTotal.toFixed(1)} SP` : ''} will be committed as the starting scope.
        </p>

        {error && (
          <div className="rounded-[3px] border border-[#FFBDAD] bg-[#FFEBE6] px-3 py-2 text-[13px] text-[#BF2600]">
            {error}
          </div>
        )}

        <div>
          <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">Sprint name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            className="h-9 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-white px-2.5 text-[14px] text-[#172B4D] focus:border-[color:var(--ac-400,#4C9AFF)] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">Start date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-white px-2.5 text-[14px] text-[#172B4D] focus:border-[color:var(--ac-400,#4C9AFF)] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">End date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-white px-2.5 text-[14px] text-[#172B4D] focus:border-[color:var(--ac-400,#4C9AFF)] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">Sprint goal</label>
          <textarea
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            rows={3}
            placeholder="What does the team aim to achieve in this sprint?"
            className="w-full rounded-[3px] border-2 border-[#DFE1E6] bg-white px-2.5 py-2 text-[14px] text-[#172B4D] placeholder:text-[#7A869A] focus:border-[color:var(--ac-400,#4C9AFF)] focus:outline-none"
          />
        </div>
      </div>
    </JiraModal>
  );
};
