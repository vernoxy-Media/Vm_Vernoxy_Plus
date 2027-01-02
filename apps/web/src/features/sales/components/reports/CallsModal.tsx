import React from 'react';
import { Link } from 'react-router-dom';
import { Modal } from '../common/Modal';
import { useReportCalls, type ReportCallStatus, type SalesReportFilters } from '../../hooks/useSalesReport';
import { parseApiError } from '../../utils/error';
import { secondaryBtn } from '../campaigns/campaign-ui';
import { fmtCallDate } from './format';
import { LoadingText } from '@/shared/ui/Loader';

const TITLE: Record<ReportCallStatus, string> = {
  not_received: 'Calls not received',
  without_status: 'Calls without status',
};

interface Props {
  /** Which calls to list, or null when the popup is closed. */
  status: ReportCallStatus | null;
  filters: SalesReportFilters;
  canChooseUser: boolean;
  onClose: () => void;
}

/** Exactly the calls a card of the report counts: same period, sales user and campaign. */
export const CallsModal: React.FC<Props> = ({ status, filters, canChooseUser, onClose }) => {
  const { data, isLoading, isError, error } = useReportCalls(filters, canChooseUser, status);
  if (status === null) return null;
  const calls = data?.items ?? [];

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="4xl"
      title={TITLE[status]}
      subtitle={data ? `${calls.length} ${calls.length === 1 ? 'call' : 'calls'}, newest first` : undefined}
      footer={
        <div className="flex w-full justify-end">
          <button type="button" className={secondaryBtn} onClick={onClose}>
            Close
          </button>
        </div>
      }
    >
      {isLoading ? (
        <p className="py-6 text-center text-sm text-gray-500"><LoadingText>Loading…</LoadingText></p>
      ) : isError ? (
        <p role="alert" className="py-6 text-center text-sm text-rose-600">{parseApiError(error).message}</p>
      ) : calls.length === 0 ? (
        <p className="py-6 text-center text-sm text-gray-500">No calls found.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                <th className="py-2 pr-3">Call date</th>
                <th className="px-3 py-2">Company</th>
                <th className="px-3 py-2">Contact</th>
                <th className="px-3 py-2">Sales user</th>
                <th className="py-2 pl-3">{status === 'not_received' ? 'Reason / remarks' : 'Remarks'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 align-top">
              {calls.map((c) => (
                <tr key={c.communication_id}>
                  <td className="whitespace-nowrap py-2.5 pr-3">{fmtCallDate(c.call_date)}</td>
                  <td className="px-3 py-2.5 font-semibold">
                    {c.lead_id || c.company_id ? (
                      <Link to={c.lead_id ? `/sales/leads/${c.lead_id}` : `/sales/companies/${c.company_id}`} className="text-blue-700 hover:underline">
                        {c.company_name ?? 'Open'}
                      </Link>
                    ) : (
                      (c.company_name ?? 'No company')
                    )}
                  </td>
                  <td className="px-3 py-2.5">{c.call_contact ?? c.company_contact ?? '-'}</td>
                  <td className="px-3 py-2.5">{c.called_by ?? '-'}</td>
                  <td className="whitespace-pre-wrap break-words py-2.5 pl-3 text-slate-700">{[c.not_received_reason, c.remark].filter(Boolean).join('. ') || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
};
