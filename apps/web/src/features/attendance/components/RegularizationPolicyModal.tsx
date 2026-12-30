import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useRegularizationPolicy } from '../hooks/use-attendance';
import { formatClock, resolveShift, type ShiftConfig } from '../utils/attendance-metrics';
import { APPROVAL_FLOW_LABEL } from './regularization-ui';
import { Spinner } from '@/shared/ui/Loader';

/** The rules an employee needs to know: the shift, the grace time and how a wrong punch is corrected. */
export const RegularizationPolicyModal: React.FC<{ shift?: ShiftConfig & { shift_name?: string }; onClose: () => void }> = ({ shift, onClose }) => {
  const { data, isLoading, isError } = useRegularizationPolicy();
  const s = resolveShift(shift);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const hours = (m: number) => `${+(m / 60).toFixed(2)} hours`;
  const rows: Array<[string, string]> = [
    ['Shift', `${shift?.shift_name ? `${shift.shift_name}, ` : ''}${formatClock(s.start)} – ${formatClock(s.end)}`],
    ['Late after', formatClock(s.start + s.lateGrace)],
    ['Early exit before', formatClock(s.end - s.earlyGrace)],
    ['Full day', hours(s.full)],
    ['Half day', hours(s.half)],
  ];
  if (data) {
    const p = data.policy;
    rows.push(
      ['Regularization requests', p.monthly_limit ? `${p.monthly_limit} a month, ${data.remaining} left` : 'No limit'],
      ['Days you can correct', p.past_days_limit ? `The last ${p.past_days_limit} days` : 'No limit'],
      ['Who approves', APPROVAL_FLOW_LABEL[p.approval_flow]],
      ['Note', p.note_required ? 'Required' : 'Optional'],
      ['Proof', p.attachment_required ? 'Required' : 'Optional'],
    );
  }

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Attendance policy" className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className="relative max-h-[90dvh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-2xl sm:max-w-md sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">Attendance policy</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"><X className="h-4 w-4" /></button>
        </div>
        <dl className="divide-y divide-slate-100 px-5 py-2 text-[13px]">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-4 py-2.5">
              <dt className="text-slate-500">{k}</dt>
              <dd className="text-right font-medium text-slate-900">{v}</dd>
            </div>
          ))}
        </dl>
        {isLoading && <p className="flex items-center gap-2 px-5 pb-4 text-xs text-slate-500"><Spinner className="h-3.5 w-3.5" />Loading the regularization rules…</p>}
        {isError && <p className="px-5 pb-4 text-xs text-rose-600">The regularization rules could not be loaded.</p>}
      </div>
    </div>,
    document.body,
  );
};
