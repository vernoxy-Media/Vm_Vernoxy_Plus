import React from 'react';
import type { CampaignActivity } from '../../types/campaign.types';
import { ACTIVITY_ICON, Lozenge, fmtDateTime, linkCls } from './campaign-ui';

/** The history as a timeline, newest first. */
export const ActivityList: React.FC<{ items: CampaignActivity[]; onOpenCompany?: (campaignCompanyId: number) => void; onOpenEmail?: (emailId: number) => void; onOpenWhatsApp?: (messageId: number) => void }> = ({ items, onOpenCompany, onOpenEmail, onOpenWhatsApp }) => (
  <ol>
    {items.map((a, i) => {
      const { icon: Icon, cls } = ACTIVITY_ICON[a.type];
      const ccid = a.campaign_company_id;
      // "whatsapp-12" is our message 12, "reply-12-3" an answer to it
      const message = a.type === 'WhatsApp' ? Number(a.key.split('-')[1]) : 0;
      return (
        <li key={a.key} className="relative flex gap-3 pb-4 last:pb-0">
          {i < items.length - 1 && <span className="absolute bottom-0 left-[15px] top-8 w-px bg-[#DFE1E6]" aria-hidden="true" />}
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${cls}`} title={a.type}>
            <Icon className="h-4 w-4" aria-label={a.type} />
          </span>
          <div className="min-w-0 flex-1 text-sm">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-semibold text-[#172B4D]">{a.emp_name ?? 'Someone'}</span>
              {a.status && <Lozenge status={a.status} />}
              <time dateTime={a.at} className="text-xs text-[#5E6C84]">{fmtDateTime(a.at)}</time>
            </p>
            {onOpenCompany && ccid !== null && a.company_name && (
              <button type="button" className={`${linkCls} cursor-pointer text-left`} onClick={() => onOpenCompany(ccid)}>
                {a.company_name}
              </button>
            )}
            <p className="whitespace-pre-line break-words text-[#42526E]">{a.description}</p>
            {onOpenEmail && a.type === 'Email' && (
              <button type="button" className={`${linkCls} cursor-pointer max-sm:py-2`} onClick={() => onOpenEmail(Number(a.key.replace('email-', '')))}>View email</button>
            )}
            {onOpenWhatsApp && message > 0 && (
              <button type="button" className={`${linkCls} cursor-pointer max-sm:py-2`} onClick={() => onOpenWhatsApp(message)}>View message</button>
            )}
          </div>
        </li>
      );
    })}
  </ol>
);
