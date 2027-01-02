import React, { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@vernoxy-pulse/api-client';
import { AlertCircle } from 'lucide-react';
import { Modal } from '../common/Modal';
import { Spinner } from '@/shared/ui/Loader';
import { parseApiError } from '../../utils/error';
import { parseDealValue } from '../../utils/deal';

const INPUT = 'h-11 w-full rounded-xl border border-gray-200 bg-white px-3.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-blue-500/50 focus:outline-hidden focus:ring-4 focus:ring-blue-500/10';

export const DealFields: React.FC<{
  value: string;
  closeDate: string;
  onValue: (v: string) => void;
  onCloseDate: (v: string) => void;
}> = ({ value, closeDate, onValue, onCloseDate }) => (
  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
    <label className="block text-sm font-semibold text-gray-800">
      Deal value (₹)
      <input type="text" inputMode="decimal" value={value} onChange={(e) => onValue(e.target.value)} placeholder="e.g. 2,50,000" className={`${INPUT} mt-2 font-normal`} />
    </label>
    <label className="block text-sm font-semibold text-gray-800">
      Expected close date
      <input type="date" value={closeDate} onChange={(e) => onCloseDate(e.target.value)} className={`${INPUT} mt-2 font-normal`} />
    </label>
  </div>
);

interface Props {
  isOpen: boolean;
  onClose: () => void;
  leadId: number;
  value: number | null;
  closeDate: string | null;
  onSuccess?: () => void;
}

export const EditDealModal: React.FC<Props> = ({ isOpen, onClose, leadId, value, closeDate, onSuccess }) => {
  const queryClient = useQueryClient();
  const [valueText, setValueText] = useState('');
  const [date, setDate] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setValueText(value === null ? '' : String(value));
    setDate(closeDate ?? '');
    setError(null);
  }, [isOpen, value, closeDate]);

  const save = useMutation({
    mutationFn: (body: { expected_value: number | null; expected_close_date: string | null }) =>
      customFetch<unknown>(`/api/v1/sales/leads/${leadId}/deal`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('/api/v1/sales/leads') });
      onSuccess?.();
      onClose();
    },
    onError: (err: unknown) => setError(parseApiError(err).message || 'The deal could not be saved.'),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseDealValue(valueText);
    if (parsed === undefined) {
      setError('Deal value must be a number, 0 or more.');
      return;
    }
    setError(null);
    save.mutate({ expected_value: parsed, expected_close_date: date || null });
  };

  return (
    <Modal isOpen={isOpen} onClose={() => !save.isPending && onClose()} title="Deal" subtitle="What this lead is worth and when you expect to win it." size="md">
      <form onSubmit={submit} className="space-y-4">
        {error && (
          <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
            <span>{error}</span>
          </div>
        )}
        <DealFields value={valueText} closeDate={date} onValue={setValueText} onCloseDate={setDate} />
        <div className="flex items-center justify-end gap-3 border-t border-gray-100 pt-3">
          <button type="button" onClick={onClose} disabled={save.isPending} className="min-h-[44px] rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
            Cancel
          </button>
          <button type="submit" disabled={save.isPending} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
            {save.isPending && <Spinner className="h-4 w-4" />}
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
};
