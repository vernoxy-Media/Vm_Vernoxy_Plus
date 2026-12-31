import React, { useState } from 'react';
import {
  Calendar,
  Plus,
  Phone,
  Mail,
  Users,
  MapPin,
  CheckCircle2,
  XCircle,
  RotateCcw,
  AlertTriangle,
  UserRoundCog,
} from 'lucide-react';
import { WhatsAppIcon } from '@/shared/ui/WhatsAppIcon';
import { customFetch, useSalesFollowUpControllerForLead } from '@vernoxy-pulse/api-client';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';

import { FollowUpFlagBadge } from '../common/FollowUpFlagBadge';
import { ScheduleFollowUpModal } from '../follow-ups/ScheduleFollowUpModal';
import { CompleteFollowUpModal } from '../follow-ups/CompleteFollowUpModal';
import { RescheduleFollowUpModal } from '../follow-ups/RescheduleFollowUpModal';
import { CancelFollowUpModal } from '../follow-ups/CancelFollowUpModal';
import { ReassignFollowUpModal } from '../follow-ups/ReassignFollowUpModal';
import { formatDateTimeIST } from '../../utils/date';
import type { FollowUpItem, SalesFollowUpItem, SalesContactItem } from '../../types/sales.types';
import { Spinner } from '@/shared/ui/Loader';

/** On Company Details: which lead a follow-up was made on (links to it), if any. */
const RelatedLead: React.FC<{ item: FollowUpItem }> = ({ item }) =>
  item.related_to.kind === 'lead' && item.related_to.lead_id ? (
    <Link to={`/sales/leads/${item.related_to.lead_id}`} className="text-2xs font-medium text-primary hover:underline">
      {item.related_to.lead_code || `Lead #${item.related_to.lead_id}`}
    </Link>
  ) : null;

/** Cache key of a company's follow-ups, so other parts of the page can refresh the list. */
export const companyFollowUpsKey = (companyId: number) => [`/api/v1/sales/companies/${companyId}/follow-ups`];

/** The page anchors of the Follow-ups section and of one follow-up in it (used by "Next follow-up"). */
export const FOLLOW_UPS_SECTION_ID = 'follow-ups-section';
export const followUpAnchorId = (followUpId: number) => `follow-up-${followUpId}`;

/** A company's follow-ups. The list and the "Next follow-up" button share this one request. */
export function useCompanyFollowUps(companyId: number | undefined, enabled = true) {
  const query = useQuery({
    queryKey: companyFollowUpsKey(companyId ?? 0),
    queryFn: () => customFetch<unknown>(`/api/v1/sales/companies/${companyId}/follow-ups`),
    enabled: enabled && Boolean(companyId),
  });
  const items: FollowUpItem[] =
    (query.data as unknown as { data?: FollowUpItem[] })?.data ?? (query.data as unknown as FollowUpItem[]) ?? [];
  return { ...query, items };
}

/** Give `leadId` for Lead Details, or `companyId` for Company Details (every follow-up of the company). */
export interface LeadFollowUpsListProps {
  leadId?: number;
  companyId?: number;
  leadCode?: string;
  companyName?: string;
  contacts?: SalesContactItem[];
}

export const LeadFollowUpsList: React.FC<LeadFollowUpsListProps> = ({
  leadId,
  companyId,
  leadCode,
  companyName,
  contacts = [],
}) => {
  const forCompany = !leadId && Boolean(companyId);
  const leadQuery = useSalesFollowUpControllerForLead(leadId ?? 0, {
    query: {
      enabled: Boolean(leadId),
    },
  });
  const companyQuery = useCompanyFollowUps(companyId, forCompany);
  const { data: rawData, isLoading, refetch } = forCompany ? companyQuery : leadQuery;

  const followUps: FollowUpItem[] = (
    (rawData as unknown as { data?: FollowUpItem[] })?.data ??
    (rawData as unknown as FollowUpItem[]) ??
    []
  );

  const toModalItem = (f: FollowUpItem): SalesFollowUpItem => ({
    id: f.follow_up_id,
    lead_id: f.related_to.lead_id,
    company_name: f.company.name,
    contact_name: f.contact?.name,
    type: f.type as SalesFollowUpItem['type'],
    due_date: f.follow_up_on,
    status: f.status,
    purpose: f.purpose,
    assigned_to_name: f.assigned_to.name,
    rescheduled_count: f.rescheduled_count,
  });
  const todayStart = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };

  // Modals state
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [completeTarget, setCompleteTarget] = useState<SalesFollowUpItem | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<SalesFollowUpItem | null>(null);
  const [cancelTarget, setCancelTarget] = useState<SalesFollowUpItem | null>(null);
  const [reassignTarget, setReassignTarget] = useState<SalesFollowUpItem | null>(null);

  const getChannelIcon = (type: string) => {
    switch (type?.toLowerCase()) {
      case 'call':
        return <Phone className="w-4 h-4 text-blue-600" />;
      case 'email':
        return <Mail className="w-4 h-4 text-purple-600" />;
      case 'whatsapp':
        return <WhatsAppIcon className="w-4 h-4" />;
      case 'meeting':
        return <Users className="w-4 h-4 text-amber-600" />;
      case 'site visit':
        return <MapPin className="w-4 h-4 text-rose-600" />;
      default:
        return <Phone className="w-4 h-4 text-gray-500" />;
    }
  };

  const pendingList = followUps.filter(
    (f) => f.status === 'Pending' || f.status === 'Overdue',
  );
  const completedList = followUps.filter(
    (f) => f.status === 'Completed' || f.status === 'Cancelled',
  );

  return (
    <div id={FOLLOW_UPS_SECTION_ID} className="scroll-mt-24 bg-white rounded-xl border border-gray-200/80 shadow-2xs p-5 sm:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-gray-100">
        <div>
          <h3 className="text-base font-semibold text-gray-900">
            Follow-ups ({followUps.length})
          </h3>
          <p className="text-xs text-gray-500">
            Open reminders, scheduled calls, meetings, and past completed outreach.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setScheduleModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 shadow-2xs transition-colors self-start sm:self-auto min-h-[38px]"
        >
          <Plus className="w-4 h-4" />
          <span>Schedule Follow-up</span>
        </button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <Spinner className="w-6 h-6 text-primary" />
        </div>
      ) : followUps.length === 0 ? (
        <div className="text-center py-10 px-4 rounded-xl border border-dashed border-gray-200">
          <Calendar className="w-8 h-8 text-gray-400 mx-auto mb-2" />
          <p className="text-sm font-semibold text-gray-800">No follow-ups scheduled</p>
          <p className="text-xs text-gray-500 max-w-sm mx-auto mt-1 mb-4">
            Keep deals active by scheduling regular check-ins and demo reminders.
          </p>
          <button
            type="button"
            onClick={() => setScheduleModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 shadow-2xs transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Schedule Follow-up</span>
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Open / Pending Follow-ups */}
          {pendingList.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                Upcoming & Overdue ({pendingList.length})
              </h4>
              <div className="space-y-2.5">
                {pendingList.map((item) => (
                  <div
                    key={item.follow_up_id}
                    id={followUpAnchorId(item.follow_up_id)}
                    className="p-4 rounded-xl border border-gray-200 bg-white hover:border-gray-300 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-lg bg-gray-50 border border-gray-200 shrink-0 mt-0.5">
                        {getChannelIcon(item.type)}
                      </div>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-gray-900">{item.purpose || item.type}</span>
                          <span className="px-2 py-0.5 rounded text-2xs font-semibold bg-gray-100 text-gray-700 uppercase">
                            {item.type}
                          </span>
                          <FollowUpFlagBadge
                            flag={item.status === 'Overdue' ? 'overdue' : new Date(item.follow_up_on).getTime() < todayStart() + 86400000 ? 'today' : 'upcoming'}
                            at={item.follow_up_on}
                          />
                          {(item.rescheduled_count ?? 0) >= 3 && (
                            <span className="inline-flex items-center gap-1 text-2xs font-medium text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                              <AlertTriangle className="w-3 h-3 text-amber-600" />
                              Rescheduled {item.rescheduled_count}x
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-2xs text-gray-500">
                          {forCompany && <RelatedLead item={item} />}
                          <span>Due: {formatDateTimeIST(item.follow_up_on)}</span>
                          {item.contact && <span>With: {item.contact.name}</span>}
                          {item.assigned_to && <span>Assigned: {item.assigned_to.name}</span>}
                        </div>
                      </div>
                    </div>

                    {item.actions.includes('complete') && (
                    <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                      <button
                        type="button"
                        onClick={() => setCompleteTarget(toModalItem(item))}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 shadow-2xs transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Complete</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setRescheduleTarget(toModalItem(item))}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 shadow-2xs transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-gray-500" />
                        <span>Reschedule</span>
                      </button>

                      {item.actions.includes('edit') && (
                        <button
                          type="button"
                          onClick={() => setReassignTarget(toModalItem(item))}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 shadow-2xs transition-colors"
                          title="Give this follow-up to a colleague"
                        >
                          <UserRoundCog className="w-3.5 h-3.5 text-gray-500" />
                          <span>Reassign</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setCancelTarget(toModalItem(item))}
                        className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="Cancel follow-up"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Past / Completed Follow-ups */}
          {completedList.length > 0 && (
            <div className="space-y-3 pt-3 border-t border-gray-100">
              <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                Completed & Past ({completedList.length})
              </h4>
              <div className="space-y-2">
                {completedList.map((item) => {
                  // Completed: the outcome and what was discussed. Cancelled: why.
                  const remark = item.status === 'Completed' ? item.what_happened : item.reason;
                  return (
                    <div
                      key={item.follow_up_id}
                      className="p-3.5 rounded-xl border border-gray-200 bg-gray-50/60 flex items-start gap-3 text-xs"
                    >
                      <div className="p-1.5 rounded-lg bg-white border border-gray-200 shrink-0">
                        {getChannelIcon(item.type)}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-gray-800">{item.purpose || item.type}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-2xs font-semibold ${
                              item.status === 'Completed'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-gray-200 text-gray-600'
                            }`}
                          >
                            {item.status}
                          </span>
                          {item.status === 'Completed' && item.outcome && (
                            <span className="px-2 py-0.5 rounded text-2xs font-medium bg-blue-50 text-blue-700 border border-blue-100">
                              {item.outcome}
                            </span>
                          )}
                          {forCompany && <RelatedLead item={item} />}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-2xs text-gray-500">
                          <span>{formatDateTimeIST(item.done_on || item.follow_up_on)}</span>
                          {item.contact && <span>With: {item.contact.name}</span>}
                          {item.assigned_to && <span>By: {item.assigned_to.name}</span>}
                        </div>
                        {remark && (
                          <p className="whitespace-pre-line break-words rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-700">
                            <span className="font-semibold text-gray-500">
                              {item.status === 'Completed' ? 'Remarks: ' : 'Reason: '}
                            </span>
                            {remark}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Schedule Modal */}
      <ScheduleFollowUpModal
        isOpen={scheduleModalOpen}
        onClose={() => setScheduleModalOpen(false)}
        leadId={leadId}
        companyId={forCompany ? companyId : undefined}
        leadCode={leadCode}
        companyName={companyName}
        contacts={contacts}
        addContactHref={leadId ? `/sales/leads/${leadId}?tab=contacts` : undefined}
        onSuccess={() => refetch()}
      />

      {/* Complete Modal */}
      <CompleteFollowUpModal
        isOpen={Boolean(completeTarget)}
        onClose={() => setCompleteTarget(null)}
        followUp={completeTarget}
        onSuccess={() => refetch()}
      />

      {/* Reschedule Modal */}
      <RescheduleFollowUpModal
        isOpen={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        followUp={rescheduleTarget}
        onSuccess={() => refetch()}
      />

      {/* Reassign Modal */}
      <ReassignFollowUpModal
        isOpen={Boolean(reassignTarget)}
        onClose={() => setReassignTarget(null)}
        followUp={reassignTarget}
        onSuccess={() => refetch()}
      />

      {/* Cancel Modal */}
      <CancelFollowUpModal
        isOpen={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        followUp={cancelTarget}
        onSuccess={() => refetch()}
      />
    </div>
  );
};
