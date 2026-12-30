import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, UserRoundCog } from 'lucide-react';
import { useSalesFollowUpControllerEdit, useSalesLeadControllerMasters } from '@vernoxy-pulse/api-client';

import { Modal } from '../common/Modal';
import { useAuth } from '@/features/auth/context/AuthContext';
import { parseApiError } from '../../utils/error';
import type { SalesFollowUpItem, SalesLeadMastersResponse } from '../../types/sales.types';
import { Spinner } from '@/shared/ui/Loader';

export interface ReassignFollowUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  followUp: SalesFollowUpItem | null;
  onSuccess?: () => void;
}

/**
 * Hand an open follow-up to another Sales user or Admin. The server checks the person may work it,
 * moves the calendar entry to them and tells them (in the app and as a browser notification).
 */
const ReassignForm: React.FC<ReassignFollowUpModalProps> = ({ isOpen, onClose, followUp, onSuccess }) => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [assignee, setAssignee] = useState<number | ''>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const editMutation = useSalesFollowUpControllerEdit();

  const { data: mastersRaw, isLoading } = useSalesLeadControllerMasters({ query: { enabled: isOpen } });
  const people =
    ((mastersRaw as unknown as { data?: SalesLeadMastersResponse })?.data ??
      (mastersRaw as unknown as SalesLeadMastersResponse | undefined))?.lead_by_users ?? [];

  if (!followUp) return null;
  const current = followUp.assigned_to_name;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    if (!assignee) {
      setErrorMessage('Please choose who should do this follow-up.');
      return;
    }
    try {
      await editMutation.mutateAsync({ id: followUp.id, data: { assigned_to: Number(assignee) } as never });
      queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('/api/v1/sales/') });
      onSuccess?.();
      onClose();
    } catch (err: unknown) {
      const parsed = parseApiError(err);
      setErrorMessage(parsed.fieldErrors.assigned_to || parsed.message || 'Failed to reassign the follow-up');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !editMutation.isPending && onClose()}
      title="Reassign Follow-up"
      subtitle={`${followUp.type} with ${followUp.company_name || 'Lead'}${current ? ` • now with ${current}` : ''}`}
      size="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMessage && (
          <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Unable to reassign</p>
              <p className="mt-0.5">{errorMessage}</p>
            </div>
          </div>
        )}

        <div>
          <label htmlFor="reassign-to" className="block text-xs font-semibold text-gray-700 mb-1">
            Assign to <span className="text-red-500">*</span>
          </label>
          <select
            id="reassign-to"
            value={assignee}
            onChange={(e) => setAssignee(e.target.value ? Number(e.target.value) : '')}
            disabled={isLoading}
            className="w-full px-3.5 py-2 text-sm rounded-lg border border-gray-300 bg-white focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary min-h-[44px]"
          >
            <option value="">{isLoading ? 'Loading people…' : 'Choose a Sales user or Admin…'}</option>
            {people
              .filter((p) => p.name !== current)
              .map((p) => (
                <option key={p.emp_id} value={p.emp_id}>
                  {p.name}
                  {p.emp_id === user?.emp_id ? ' (me)' : p.is_admin ? ' (Admin)' : ''}
                </option>
              ))}
          </select>
          <p className="mt-1.5 text-xs text-gray-500">They get a notification, and the follow-up moves to their calendar.</p>
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 min-h-[44px]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={editMutation.isPending || !assignee}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 shadow-sm transition-colors min-h-[44px]"
          >
            {editMutation.isPending ? <Spinner className="w-4 h-4" /> : <UserRoundCog className="w-4 h-4" />}
            <span>Reassign</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};

/** A fresh form for every follow-up. */
export const ReassignFollowUpModal: React.FC<ReassignFollowUpModalProps> = (props) => (
  <ReassignForm key={props.followUp?.id ?? 'none'} {...props} />
);
