import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { CalendarCheck, CalendarClock, Check, ExternalLink, Mail, Phone, PhoneCall, X } from 'lucide-react';
import { WhatsAppIcon } from '@/shared/ui/WhatsAppIcon';
import { SectionLoader } from '@/shared/ui/Loader';
import { useAssignCompanies, useCampaignCompany, useCampaignFollowUp } from '../../hooks/useCampaigns';
import { useCampaignAccess } from '../../hooks/useCampaignAccess';
import { parseApiError } from '../../utils/error';
import { ACTIVITY_TYPES, type CampaignCompanyDetail, type CampaignMeeting, type MeetingAction } from '../../types/campaign.types';
import { ComposeEmailModal } from '../emails/ComposeEmailModal';
import { EmailViewModal } from '../emails/EmailViewModal';
import { ComposeWhatsAppModal } from '../whatsapp/ComposeWhatsAppModal';
import { WhatsAppViewModal } from '../whatsapp/WhatsAppViewModal';
import { ActivityList } from './ActivityList';
import { LogCallModal } from './LogCallModal';
import { MeetingCard } from './MeetingCard';
import { FollowUpModal, ScheduleMeetingModal, UpdateMeetingModal } from './MeetingModals';
import { CallingStatusPill, LoadError, Notice, Tabs, cardCls, fmtDateTime, inputCls, isDueByToday, linkCls, primaryBtn, secondaryBtn } from './campaign-ui';

type Doing = { kind: 'call' | 'email' | 'whatsapp' | 'meeting' | 'follow-up' } | { kind: 'view-email'; emailId: number } | { kind: 'view-whatsapp'; messageId: number } | { kind: 'update'; meeting: CampaignMeeting; action: MeetingAction } | null;

interface Props {
  campaignId: number;
  campaignCompanyId: number;
  employees: { emp_id: number; name: string }[];
  reasons: string[];
  onClose: () => void;
}

/**
 * One company of a campaign, opened the way Jira opens an issue: history on the left, details on the right.
 * Desktop: a wide panel over the page. Phone: the whole screen, with the actions in reach of the thumb.
 */
export const CompanyPanel: React.FC<Props> = ({ campaignId, campaignCompanyId, employees, reasons, onClose }) => {
  const { data, isLoading, isError, error, refetch } = useCampaignCompany(campaignId, campaignCompanyId);
  const [doing, setDoing] = useState<Doing>(null);
  const [sent, setSent] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const busy = doing !== null;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    return () => before?.focus?.();
  }, []);

  // While a form is open on top, Escape belongs to the form.
  useEffect(() => {
    if (busy) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [busy, onClose]);

  const done = () => setDoing(null);
  const c = data?.company;
  const active = data?.campaign.status === 'Active';
  const canCall = active && c != null && c.assigned_to !== null;

  return (
    <>
      {createPortal(
        <div className="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-label={c?.company_name ?? 'Company'} data-testid="company-panel">
          <div className="absolute inset-0 bg-[rgba(9,30,66,0.54)] animate-in fade-in duration-200" onClick={onClose} aria-hidden="true" />
          <div ref={panel} tabIndex={-1} className="absolute inset-y-0 right-0 flex w-full flex-col bg-white shadow-2xl outline-none animate-in slide-in-from-right duration-200 md:max-w-[min(94vw,64rem)]">
            <header className="flex items-start gap-3 border-b border-[#DFE1E6] px-4 py-3 sm:px-6">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs text-[#5E6C84]">
                  {data?.campaign.name ?? 'Campaign'}
                  {c?.company_code && ` / ${c.company_code}`}
                </p>
                <h2 className="mt-0.5 break-words text-lg font-semibold leading-6 text-[#172B4D] sm:text-xl">{c?.company_name ?? 'Company'}</h2>
              </div>
              <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[3px] text-[#42526E] hover:bg-[#EBECF0] sm:h-8 sm:w-8">
                <X className="h-5 w-5" />
              </button>
            </header>

            {isLoading ? (
              <SectionLoader />
            ) : isError || !data || !c ? (
              <div className="p-4"><LoadError error={error} onRetry={() => refetch()} /></div>
            ) : (
              <>
                <div className="order-last flex shrink-0 gap-2 border-t border-[#DFE1E6] bg-white px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:order-none md:border-b md:border-t-0 md:px-6 md:pb-2.5">
                  <button type="button" className={`${primaryBtn} max-md:h-12 max-md:min-w-0 max-md:flex-1 max-md:flex-col max-md:gap-0.5 max-md:px-1 max-md:text-xs`} disabled={!canCall} onClick={() => setDoing({ kind: 'call' })}>
                    <PhoneCall className="h-4 w-4" /> Log call
                  </button>
                  <button type="button" className={`${secondaryBtn} max-md:h-12 max-md:min-w-0 max-md:flex-1 max-md:flex-col max-md:gap-0.5 max-md:px-1 max-md:text-xs`} disabled={!active} onClick={() => { setSent(null); setDoing({ kind: 'email' }); }} aria-label="Send email">
                    <Mail className="h-4 w-4" /> <span className="md:hidden">Email</span><span className="hidden md:inline">Send email</span>
                  </button>
                  <button type="button" className={`${secondaryBtn} max-md:h-12 max-md:min-w-0 max-md:flex-1 max-md:flex-col max-md:gap-0.5 max-md:px-1 max-md:text-xs`} disabled={!active} onClick={() => { setSent(null); setDoing({ kind: 'whatsapp' }); }}>
                    <WhatsAppIcon className="h-4 w-4" aria-hidden="true" /> WhatsApp
                  </button>
                  <button type="button" className={`${secondaryBtn} max-md:h-12 max-md:min-w-0 max-md:flex-1 max-md:flex-col max-md:gap-0.5 max-md:px-1 max-md:text-xs`} disabled={!active} onClick={() => setDoing({ kind: 'meeting' })} aria-label="Schedule meeting">
                    <CalendarCheck className="h-4 w-4" /> <span className="md:hidden">Meeting</span><span className="hidden md:inline">Schedule meeting</span>
                  </button>
                  <button type="button" className={`${secondaryBtn} max-md:h-12 max-md:min-w-0 max-md:flex-1 max-md:flex-col max-md:gap-0.5 max-md:px-1 max-md:text-xs`} disabled={!active} onClick={() => setDoing({ kind: 'follow-up' })}>
                    <CalendarClock className="h-4 w-4" /> Follow-up
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                  <div className="grid gap-5 px-4 py-4 sm:px-6 md:grid-cols-[minmax(0,1fr)_minmax(15rem,19rem)]">
                    <div className="space-y-4 md:order-last">
                      {!active && <Notice tone="info">The campaign is {data.campaign.status.toLowerCase()}, so new calls, emails, WhatsApp messages, meetings and follow-ups are off.</Notice>}
                      <Details data={data} campaignId={campaignId} employees={employees} />
                    </div>
                    <div className="min-w-0 space-y-4">
                      {sent && <Notice tone="ok">{sent}</Notice>}
                      <History data={data} onMeeting={(meeting, action) => setDoing({ kind: 'update', meeting, action })} onEmail={(emailId) => setDoing({ kind: 'view-email', emailId })} onWhatsApp={(messageId) => setDoing({ kind: 'view-whatsapp', messageId })} />
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>,
        document.body,
      )}
      {data && c && (
        <>
          <LogCallModal isOpen={doing?.kind === 'call'} onClose={done} campaignId={campaignId} company={c} reasons={reasons} />
          {doing?.kind === 'email' && <ComposeEmailModal campaignId={campaignId} campaignCompanyId={c.campaign_company_id} companyName={c.company_name} onClose={done} onSent={setSent} />}
          {doing?.kind === 'view-email' && <EmailViewModal campaignId={campaignId} campaignCompanyId={c.campaign_company_id} emailId={doing.emailId} onClose={done} />}
          {doing?.kind === 'whatsapp' && <ComposeWhatsAppModal campaignId={campaignId} campaignCompanyId={c.campaign_company_id} companyName={c.company_name} onClose={done} onSent={setSent} />}
          {doing?.kind === 'view-whatsapp' && <WhatsAppViewModal campaignId={campaignId} campaignCompanyId={c.campaign_company_id} messageId={doing.messageId} onClose={done} />}
          {doing?.kind === 'meeting' && <ScheduleMeetingModal campaignId={campaignId} company={c} contacts={data.contacts} employees={data.can_manage ? employees : []} onClose={done} />}
          {doing?.kind === 'follow-up' && <FollowUpModal campaignId={campaignId} company={c} onClose={done} />}
          {doing?.kind === 'update' && <UpdateMeetingModal meeting={doing.meeting} action={doing.action} onClose={done} />}
        </>
      )}
    </>
  );
};

// ---------------------------------------------------------- left side ----

const History: React.FC<{ data: CampaignCompanyDetail; onMeeting: (m: CampaignMeeting, a: MeetingAction) => void; onEmail: (emailId: number) => void; onWhatsApp: (messageId: number) => void }> = ({ data, onMeeting, onEmail, onWhatsApp }) => {
  const [show, setShow] = useState<string>('All');
  const others = data.other_interactions;
  const activities = show === 'All' ? data.activities : data.activities.filter((a) => a.type === show);
  // Only the kinds that exist, so the row of tabs stays short
  const tabs = ['All', ...ACTIVITY_TYPES.filter((t) => data.activities.some((a) => a.type === t))].map((t) => ({ id: t, label: t }));

  return (
    <div className="min-w-0 space-y-5">
      {data.meetings.length > 0 && (
        <section aria-label="Meetings">
          <h3 className="mb-2 text-sm font-semibold text-[#172B4D]">Meetings</h3>
          <div className={`${cardCls} divide-y divide-[#EBECF0]`}>
            {data.meetings.map((m) => (
              <MeetingCard key={m.meeting_id} meeting={m} onAction={onMeeting} />
            ))}
          </div>
        </section>
      )}
      <section aria-label="Activity">
        <h3 className="mb-1 text-sm font-semibold text-[#172B4D]">Activity</h3>
        {data.activities.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#5E6C84]">Nothing has happened yet. Log a call, or send an email or a WhatsApp message, to start the history.</p>
        ) : (
          <>
            <Tabs label="Kind of activity" tabs={tabs} value={show} onChange={setShow} />
            <div className="pt-4"><ActivityList items={activities} onOpenEmail={onEmail} onOpenWhatsApp={onWhatsApp} /></div>
          </>
        )}
      </section>
      {others.length > 0 && (
        <details className={`${cardCls} group`}>
          <summary className="cursor-pointer px-3 py-3 text-sm font-semibold text-[#172B4D]">Outside this campaign ({others.length})</summary>
          <ul className="divide-y divide-[#EBECF0] border-t border-[#EBECF0]">
            {others.map((o) => (
              <li key={o.communication_id} className="px-3 py-2.5 text-sm">
                <p className="text-xs text-[#5E6C84]">
                  <span className="font-semibold text-[#42526E]">{o.type}</span> · {fmtDateTime(o.at)}
                  {o.emp_name && ` · ${o.emp_name}`}
                  {o.campaign_name && ` · ${o.campaign_name}`}
                </p>
                <p className="mt-0.5 whitespace-pre-line break-words text-[#42526E]">{o.what_discussed}</p>
                {o.outcome && <p className="text-xs text-[#5E6C84]">Result: {o.outcome}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
};

// --------------------------------------------------------- right side ----

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="grid grid-cols-[7rem_minmax(0,1fr)] items-start gap-2 py-1.5">
    <dt className="text-xs font-semibold leading-5 text-[#5E6C84]">{label}</dt>
    <dd className="break-words text-sm leading-5 text-[#172B4D]">{children}</dd>
  </div>
);

/** "www.site.com" gets https:// in front; anything that is not a web address stays plain text. */
function websiteHref(site: string): string | null {
  const url = /^[a-z][a-z0-9+.-]*:/i.test(site) ? site : `https://${site}`;
  return /^https?:\/\/[^\s]+\.[^\s]+$/i.test(url) ? url : null;
}

const Details: React.FC<{ data: CampaignCompanyDetail; campaignId: number; employees: { emp_id: number; name: string }[] }> = ({ data, campaignId, employees }) => {
  const { company: c, profile: p, contacts, can_manage } = data;
  const { canAccessSales } = useCampaignAccess();
  const assign = useAssignCompanies(campaignId);
  const followUp = useCampaignFollowUp(campaignId, c.campaign_company_id);
  const [problem, setProblem] = useState<string | null>(null);
  const fail = (e: unknown) => setProblem(parseApiError(e).message);
  const site = p.website ? websiteHref(p.website) : null;
  const due = isDueByToday(c.next_follow_up_on);
  // Someone who left Sales can still hold the company; keep their name in the list
  const people = c.assigned_to !== null && !employees.some((e) => e.emp_id === c.assigned_to) ? [{ emp_id: c.assigned_to, name: c.assigned_to_name ?? 'Unknown' }, ...employees] : employees;

  const reassign = (value: string) => {
    setProblem(null);
    assign.mutate({ mode: 'manual', campaign_company_ids: [c.campaign_company_id], emp_id: value ? Number(value) : null }, { onError: fail });
  };

  return (
    <>
      {problem && <Notice tone="error">{problem}</Notice>}
      <section aria-label="Details" className={cardCls}>
        <h3 className="border-b border-[#DFE1E6] px-3 py-2 text-sm font-semibold text-[#172B4D]">Details</h3>
        <dl className="px-3 py-1.5">
          <Row label="Status"><CallingStatusPill status={c.calling_status} /></Row>
          <Row label="Assigned to">
            {can_manage ? (
              <select className={inputCls} aria-label="Assigned to" value={c.assigned_to ?? ''} disabled={assign.isPending || data.campaign.status === 'Completed'} onChange={(e) => reassign(e.target.value)}>
                <option value="">Not assigned</option>
                {people.map((e) => (
                  <option key={e.emp_id} value={e.emp_id}>{e.name}</option>
                ))}
              </select>
            ) : (
              c.assigned_to_name ?? 'Not assigned'
            )}
          </Row>
          <Row label="Next follow-up">
            {c.next_follow_up_on ? (
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className={due ? 'font-semibold text-[#BF2600]' : ''}>{fmtDateTime(c.next_follow_up_on)}</span>
                {data.campaign.status === 'Active' && (
                  <button type="button" className={`${linkCls} inline-flex cursor-pointer items-center gap-1 max-sm:py-2`} disabled={followUp.isPending} onClick={() => { setProblem(null); followUp.mutate({ action: 'complete' }, { onError: fail }); }}>
                    <Check className="h-4 w-4" /> Mark done
                  </button>
                )}
              </span>
            ) : (
              'Not set'
            )}
          </Row>
          <Row label="Calls">{c.call_attempts > 0 ? `${c.call_attempts} · last ${fmtDateTime(c.last_called_at)}` : 'None yet'}</Row>
          {c.last_outcome && <Row label="Last result">{c.last_outcome}</Row>}
          <Row label="Lead status">{p.lead_status}</Row>
          <Row label="Industry">{p.industry ?? '-'}</Row>
          <Row label="City">{[c.city, c.state].filter(Boolean).join(', ') || '-'}</Row>
          {p.address && <Row label="Address">{p.address}</Row>}
          {p.website && <Row label="Website">{site ? <a href={site} target="_blank" rel="noopener noreferrer" className={linkCls}>{p.website}</a> : p.website}</Row>}
        </dl>
        {canAccessSales && (
          <Link to={`/sales/companies/${c.company_id}`} className={`${linkCls} flex items-center gap-1.5 border-t border-[#DFE1E6] px-3 py-2.5 text-sm`}>
            <ExternalLink className="h-4 w-4" /> Open the company record
          </Link>
        )}
      </section>

      <section aria-label="Contacts" className={cardCls}>
        <h3 className="border-b border-[#DFE1E6] px-3 py-2 text-sm font-semibold text-[#172B4D]">Contacts</h3>
        <ul className="divide-y divide-[#EBECF0]">
          {contacts.length === 0 && (c.mobile || p.email) && <Contact name={c.contact_person ?? c.company_name} mobile={c.mobile} email={p.email} />}
          {contacts.length === 0 && !c.mobile && !p.email && <li className="px-3 py-4 text-sm text-[#5E6C84]">No contact details in the Company Database.</li>}
          {contacts.map((x) => (
            <Contact key={x.person_id} name={x.name} note={[x.designation, x.is_primary && 'Main contact'].filter(Boolean).join(' · ')} mobile={x.mobile} email={x.email} />
          ))}
        </ul>
      </section>
    </>
  );
};

const Contact: React.FC<{ name: string; note?: string; mobile: string | null; email: string | null }> = ({ name, note, mobile, email }) => (
  <li className="px-3 py-2.5 text-sm">
    <p className="font-semibold text-[#172B4D]">{name}</p>
    {note && <p className="text-xs text-[#5E6C84]">{note}</p>}
    {mobile && <a href={`tel:${mobile}`} className={`${linkCls} mt-0.5 flex items-center gap-1.5 max-sm:py-1.5`}><Phone className="h-3.5 w-3.5" /> {mobile}</a>}
    {email && <a href={`mailto:${email}`} className={`${linkCls} mt-0.5 flex items-center gap-1.5 break-all max-sm:py-1.5`}><Mail className="h-3.5 w-3.5 shrink-0" /> {email}</a>}
  </li>
);
