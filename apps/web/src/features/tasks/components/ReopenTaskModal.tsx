import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { J_BTN_PRIMARY, J_BTN_SUBTLE, J_INPUT, J_LABEL, JBanner, JiraModal } from '@/shared/ui/JiraModal';
import { parseApiError } from '@/shared/utils/api-error';
import { Spinner } from '@/shared/ui/Loader';

export interface ReopenTaskModalProps {
  isOpen: boolean;
  taskCode: string;
  taskTitle: string;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}

export const ReopenTaskModal: React.FC<ReopenTaskModalProps> = ({
  isOpen,
  taskCode,
  taskTitle,
  onClose,
  onConfirm,
}) => {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) {
      setError('Please enter a reason for reopening this issue.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onConfirm(trimmed);
      setReason('');
      onClose();
    } catch (err) {
      setError(parseApiError(err, 'Could not reopen this issue').message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <JiraModal
      title={`Reopen ${taskCode}`}
      size="md"
      zIndex={70}
      onClose={onClose}
      onSubmit={handleSubmit}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={busy} className={J_BTN_SUBTLE}>
            Cancel
          </button>
          <button type="submit" disabled={busy || !reason.trim()} className={J_BTN_PRIMARY}>
            {busy ? <Spinner className="h-3.5 w-3.5" /> : <RotateCcw className="h-3.5 w-3.5" />}
            Reopen issue
          </button>
        </>
      }
    >
      <p className="text-[13px] text-[#42526E]">
        Reopen <span className="font-semibold text-[#172B4D]">{taskTitle}</span> back to{' '}
        <span className="font-semibold text-[#0052CC]">In Progress</span>. Assignees and watchers will be notified.
      </p>
      {error && <JBanner>{error}</JBanner>}
      <div>
        <label htmlFor="reopen-reason-input" className={J_LABEL}>
          Reason <span className="text-[#DE350B]">*</span>
        </label>
        <textarea
          id="reopen-reason-input"
          autoFocus
          rows={3}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Explain why this issue needs further work…"
          className={J_INPUT}
        />
        <p className="mt-1 text-[11px] text-[#5E6C84]">{reason.length}/500 characters</p>
      </div>
    </JiraModal>
  );
};
