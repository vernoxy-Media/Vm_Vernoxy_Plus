import React from 'react';
import { Paperclip } from 'lucide-react';
import { SectionLoader } from '@/shared/ui/Loader';
import { useCampaignEmail } from '../../hooks/useEmails';
import { formatBytes } from '../../utils/document-file';
import { LoadError, Lozenge, Notice, fmtDateTime } from '../campaigns/campaign-ui';
import { Modal } from '../common/Modal';
import { emailTextCls } from './EmailEditor';

/** An email from the history, exactly as it was sent. */
export const EmailViewModal: React.FC<{ campaignId: number; campaignCompanyId: number; emailId: number; onClose: () => void }> = ({ campaignId, campaignCompanyId, emailId, onClose }) => {
  const { data: m, isLoading, isError, error, refetch } = useCampaignEmail(campaignId, campaignCompanyId, emailId);
  const rows: [string, React.ReactNode][] = m
    ? [
        ['Status', <Lozenge key="s" status={m.status} />],
        ['From', `${m.sent_by_name ?? ''} (${m.from_email})`],
        ['To', m.contact_name ? `${m.contact_name} (${m.to_email})` : m.to_email],
        ...(m.cc.length > 0 ? [['CC', m.cc.join(', ')] as [string, string]] : []),
        ...(m.bcc.length > 0 ? [['BCC', m.bcc.join(', ')] as [string, string]] : []),
        ['Date', fmtDateTime(m.at)],
        ['Template', m.template_name ?? 'No template'],
        ['Campaign', m.campaign_name],
      ]
    : [];
  return (
    <Modal isOpen onClose={onClose} size="lg" title={m?.subject ?? 'Email'} subtitle={m?.company_name}>
      {isLoading ? <SectionLoader /> : isError || !m ? <LoadError error={error} onRetry={() => void refetch()} /> : (
        <>
          {m.error && <Notice tone="error">{m.error}</Notice>}
          <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-2 gap-y-1.5 text-sm">
            {rows.map(([k, v]) => (
              <React.Fragment key={k}>
                <dt className="text-xs font-semibold leading-5 text-[#5E6C84]">{k}</dt>
                <dd className="break-words leading-5 text-[#172B4D]">{v}</dd>
              </React.Fragment>
            ))}
          </dl>
          {/* The server keeps only simple formatting and safe links in this text */}
          <div className={`${emailTextCls} rounded-[3px] border border-[#DFE1E6] p-3`} data-testid="email-text" dangerouslySetInnerHTML={{ __html: m.body_html }} />
          {m.documents.length > 0 && (
            <ul className="space-y-1.5" aria-label="Attachments">
              {m.documents.map((d) => (
                <li key={`${d.document_id}-${d.version_no}`} className="flex items-center gap-2 text-sm text-[#42526E]">
                  <Paperclip className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 break-words">{d.name} <span className="text-xs text-[#5E6C84]">{d.file_name} · version {d.version_no} · {formatBytes(d.file_size)}</span></span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Modal>
  );
};
