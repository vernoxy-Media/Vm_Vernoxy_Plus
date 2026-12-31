import React from 'react';
import { SectionLoader } from '@/shared/ui/Loader';
import { WhatsAppIcon } from '@/shared/ui/WhatsAppIcon';
import { useCampaignWhatsApp } from '../../hooks/useWhatsApp';
import { LoadError, Lozenge, Notice, fmtDateTime } from '../campaigns/campaign-ui';
import { Modal } from '../common/Modal';
import { Bubble, showNumber } from './whatsapp-ui';

/** A WhatsApp message from the history with its status, and what the customer answered. */
export const WhatsAppViewModal: React.FC<{ campaignId: number; campaignCompanyId: number; messageId: number; onClose: () => void }> = ({ campaignId, campaignCompanyId, messageId, onClose }) => {
  const { data: m, isLoading, isError, error, refetch } = useCampaignWhatsApp(campaignId, campaignCompanyId, messageId);
  const number = m ? showNumber(m.to_phone) : '';
  const rows: [string, React.ReactNode][] = m
    ? [
        ['Status', <Lozenge key="s" status={m.status} />],
        ['To', m.contact_name ? `${m.contact_name} (${number})` : number],
        ['Sent by', m.sent_by_name ?? '-'],
        [m.status === 'Failed' || m.status === 'Sending' ? 'Tried' : 'Sent', fmtDateTime(m.at)],
        ...(m.delivered_at ? [['Delivered', fmtDateTime(m.delivered_at)] as [string, string]] : []),
        ...(m.read_at ? [['Read', fmtDateTime(m.read_at)] as [string, string]] : []),
        ['Template', m.template_name ?? 'No template'],
        ['Campaign', m.campaign_name],
        ...(m.document ? [['File', `${m.document.name}, version ${m.document.version_no}`] as [string, string]] : []),
        ...(m.provider_message_id ? [['Message ID', <span key="i" className="text-xs [overflow-wrap:anywhere]">{m.provider_message_id}</span>] as [string, React.ReactNode]] : []),
      ]
    : [];
  return (
    <Modal isOpen onClose={onClose} size="lg" title={<span className="inline-flex items-center gap-2"><WhatsAppIcon className="h-5 w-5 shrink-0" aria-hidden="true" /> WhatsApp message</span>} subtitle={m?.company_name}>
      {isLoading ? <SectionLoader /> : isError || !m ? <LoadError error={error} onRetry={() => void refetch()} /> : (
        <>
          {m.error && <Notice tone={m.status === 'Failed' ? 'error' : 'info'}>{m.error}</Notice>}
          <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-2 gap-y-1.5 text-sm">
            {rows.map(([k, v]) => (
              <React.Fragment key={k}>
                <dt className="text-xs font-semibold leading-5 text-[#5E6C84]">{k}</dt>
                <dd className="break-words leading-5 text-[#172B4D]">{v}</dd>
              </React.Fragment>
            ))}
          </dl>
          <Bubble text={m.body} file={m.document} />
          {m.replies.length > 0 && (
            <section aria-label="Replies">
              <h3 className="mb-2 text-sm font-semibold text-[#172B4D]">Replies</h3>
              <ul className="space-y-2">
                {m.replies.map((r) => (
                  <li key={r.reply_id} className="rounded-[3px] border border-[#DFE1E6] px-3 py-2 text-sm">
                    <p className="text-xs text-[#5E6C84]"><span className="font-semibold text-[#42526E]">{r.from_name ?? number}</span> · {fmtDateTime(r.received_at)}</p>
                    <p className="mt-0.5 whitespace-pre-line break-words text-[#172B4D]">{r.body}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </Modal>
  );
};
