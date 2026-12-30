import React from 'react';
import { MapPin, Video } from 'lucide-react';
import type { CampaignMeeting, MeetingAction } from '../../types/campaign.types';
import { MEETING_ACTION_LABEL } from './MeetingModals';
import { Lozenge, fmtDateTime, linkCls, secondaryBtn } from './campaign-ui';

const isWebLink = (v: string) => /^https?:\/\//i.test(v);
const OPEN_ACTIONS: MeetingAction[] = ['complete', 'reschedule', 'no_show', 'cancel'];

/** One meeting with what can still be done with it. Used in the company panel, the Meetings tab and My work. */
export const MeetingCard: React.FC<{
  meeting: CampaignMeeting;
  onAction: (m: CampaignMeeting, a: MeetingAction) => void;
  /** Shows the company, with a click that opens its panel. */
  onOpenCompany?: (m: CampaignMeeting) => void;
  showCampaign?: boolean;
}> = ({ meeting: m, onAction, onOpenCompany, showCampaign = false }) => {
  const open = m.status === 'Scheduled' || m.status === 'Rescheduled';
  const late = open && new Date(m.meeting_at).getTime() < Date.now();
  const actions = m.actions ?? (open ? OPEN_ACTIONS : []);

  return (
    <article className="p-3" aria-label={m.title}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <h4 className="break-words text-sm font-semibold text-[#172B4D]">{m.title}</h4>
          {onOpenCompany && (
            <button type="button" className={`${linkCls} cursor-pointer text-left text-sm`} onClick={() => onOpenCompany(m)}>
              {m.company_name}
            </button>
          )}
          {showCampaign && <p className="text-xs text-[#5E6C84]">{m.campaign_name}</p>}
        </div>
        <Lozenge status={m.status} />
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5E6C84]">
        <span className={late ? 'font-semibold text-[#BF2600]' : 'font-semibold text-[#42526E]'}>
          {fmtDateTime(m.meeting_at)}
          {late && ' · time is over'}
        </span>
        {m.contact_name && <span>With {m.contact_name}</span>}
        {m.assigned_to_name && <span>Attended by {m.assigned_to_name}</span>}
        {m.location && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {m.location}</span>}
        {m.meeting_link && isWebLink(m.meeting_link) && (
          <a href={m.meeting_link} target="_blank" rel="noopener noreferrer" className={`${linkCls} inline-flex items-center gap-1`}>
            <Video className="h-3.5 w-3.5" /> Join
          </a>
        )}
      </p>
      {m.description && <p className="mt-1.5 whitespace-pre-line break-words text-sm text-[#42526E]">{m.description}</p>}
      {m.outcome && <p className="mt-1.5 whitespace-pre-line break-words text-sm text-[#172B4D]"><span className="font-semibold">Result:</span> {m.outcome}</p>}
      {m.remarks && <p className="mt-1 whitespace-pre-line break-words text-sm text-[#42526E]"><span className="font-semibold">Remarks:</span> {m.remarks}</p>}
      {actions.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {OPEN_ACTIONS.filter((a) => actions.includes(a)).map((a) => (
            <button key={a} type="button" className={secondaryBtn} onClick={() => onAction(m, a)}>
              {MEETING_ACTION_LABEL[a]}
            </button>
          ))}
        </div>
      )}
    </article>
  );
};
