import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Pencil, Power, Upload, X } from 'lucide-react';
import { SectionLoader } from '@/shared/ui/Loader';
import { useDocument, useDocumentDownload, useUpdateDocument } from '../../hooks/useDocuments';
import type { DocumentMasters, SalesDocumentDetail } from '../../types/document.types';
import { formatBytes } from '../../utils/document-file';
import { parseApiError } from '../../utils/error';
import { LoadError, Lozenge, Notice, cardCls, fmtDateTime, linkCls, primaryBtn, secondaryBtn } from '../campaigns/campaign-ui';
import { EditDocumentModal, NewVersionModal } from './DocumentModals';
import { DocumentPreview } from './DocumentPreview';
import { AvailableFor } from './document-ui';

/** One document over the list: preview on the left, details and versions on the right. Whole screen on a phone. */
export const DocumentPanel: React.FC<{ documentId: number; masters: DocumentMasters; onClose: () => void }> = ({ documentId, masters, onClose }) => {
  const { data: doc, isLoading, isError, error, refetch } = useDocument(documentId);
  const [doing, setDoing] = useState<'edit' | 'version' | null>(null);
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

  return (
    <>
      {createPortal(
        <div className="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-label={doc?.name ?? 'Document'} data-testid="document-panel">
          <div className="absolute inset-0 bg-[rgba(9,30,66,0.54)] animate-in fade-in duration-200" onClick={onClose} aria-hidden="true" />
          <div ref={panel} tabIndex={-1} className="absolute inset-y-0 right-0 flex w-full flex-col bg-white shadow-2xl outline-none animate-in slide-in-from-right duration-200 md:max-w-[min(94vw,64rem)]">
            <header className="flex items-start gap-3 border-b border-[#DFE1E6] px-4 py-3 sm:px-6">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs text-[#5E6C84]">{doc?.category ?? 'Document'}</p>
                <h2 className="mt-0.5 break-words text-lg font-semibold leading-6 text-[#172B4D] sm:text-xl">{doc?.name ?? 'Document'}</h2>
              </div>
              <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[3px] text-[#42526E] hover:bg-[#EBECF0] sm:h-8 sm:w-8">
                <X className="h-5 w-5" />
              </button>
            </header>
            {isLoading ? <SectionLoader /> : isError || !doc ? <div className="p-4"><LoadError error={error} onRetry={() => void refetch()} /></div> : <Body doc={doc} onDo={setDoing} />}
          </div>
        </div>,
        document.body,
      )}
      {doc && doing === 'edit' && <EditDocumentModal doc={doc} masters={masters} onClose={() => setDoing(null)} />}
      {doc && doing === 'version' && <NewVersionModal doc={doc} masters={masters} onClose={() => setDoing(null)} />}
    </>
  );
};

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-start gap-2 py-1.5">
    <dt className="text-xs font-semibold leading-5 text-[#5E6C84]">{label}</dt>
    <dd className="break-words text-sm leading-5 text-[#172B4D]">{children}</dd>
  </div>
);
const headCls = 'border-b border-[#DFE1E6] px-3 py-2 text-sm font-semibold text-[#172B4D]';

const Body: React.FC<{ doc: SalesDocumentDetail; onDo: (what: 'edit' | 'version') => void }> = ({ doc, onDo }) => {
  const update = useUpdateDocument(doc.document_id);
  const { download, busy: downloading, problem } = useDocumentDownload();
  const [chosen, setChosen] = useState<number | null>(null);
  // Follows the current file, unless an earlier one was opened
  const shown = doc.versions.find((v) => v.version_id === chosen) ?? doc.current;
  const old = shown.version_id !== doc.current.version_id;
  const failure = problem ?? (update.isError ? parseApiError(update.error).message : null);
  // "Not offered" is already said by "Available for"; only a real limit is worth a line
  const limits = [doc.email_problem, doc.whatsapp_problem].filter((p): p is string => p !== null && !p.startsWith('Not offered'));

  return (
    <>
      <div className="order-last flex shrink-0 gap-2 border-t border-[#DFE1E6] bg-white px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:order-none md:border-b md:border-t-0 md:px-6 md:pb-2.5">
        <button type="button" className={`${primaryBtn} max-md:min-w-0 max-md:flex-1 max-md:px-2`} disabled={downloading} onClick={() => void download(doc, shown)}>
          <Download className="h-4 w-4 max-[400px]:hidden" /> {downloading ? 'Downloading…' : 'Download'}
        </button>
        {doc.can_manage && (
          <>
            <button type="button" className={`${secondaryBtn} max-md:min-w-0 max-md:flex-1 max-md:px-2`} onClick={() => onDo('version')} aria-label="New version">
              <Upload className="h-4 w-4" /> <span className="md:hidden">Version</span><span className="hidden md:inline">New version</span>
            </button>
            <button type="button" className={`${secondaryBtn} max-md:w-11 max-md:px-0`} onClick={() => onDo('edit')} aria-label="Edit details">
              <Pencil className="h-4 w-4" /> <span className="hidden md:inline">Edit</span>
            </button>
            <button type="button" className={`${secondaryBtn} max-md:w-11 max-md:px-0 md:ml-auto`} disabled={update.isPending} onClick={() => update.mutate({ is_active: !doc.is_active })} aria-label={doc.is_active ? 'Make inactive' : 'Make active'}>
              <Power className="h-4 w-4" /> <span className="hidden md:inline">{doc.is_active ? 'Make inactive' : 'Make active'}</span>
            </button>
          </>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="grid gap-5 px-4 py-4 sm:px-6 md:grid-cols-[minmax(0,1fr)_minmax(15rem,19rem)]">
          <div className="min-w-0 space-y-3">
            {failure && <Notice tone="error">{failure}</Notice>}
            {!doc.is_active && <Notice tone="info">This document is inactive. Your team cannot see or share it.</Notice>}
            {old && (
              <Notice tone="info">
                You are looking at version {shown.version_no}.{' '}
                <button type="button" className={`${linkCls} cursor-pointer`} onClick={() => setChosen(null)}>Back to the current version</button>
              </Notice>
            )}
            <DocumentPreview key={shown.version_id} doc={doc} version={shown} />
            {doc.description && <p className="whitespace-pre-line break-words text-sm text-[#42526E]">{doc.description}</p>}
          </div>

          <div className="min-w-0 space-y-4">
            <section aria-label="Details" className={cardCls}>
              <h3 className={headCls}>Details</h3>
              <dl className="px-3 py-1.5">
                <Row label="Status"><Lozenge status={doc.is_active ? 'Active' : 'Inactive'} /></Row>
                <Row label="Available for"><AvailableFor value={doc.available_for} /></Row>
                <Row label="File">{shown.file_name}</Row>
                <Row label="Type and size">{shown.file_type} · {formatBytes(shown.file_size)}</Row>
                <Row label="Uploaded by">{shown.uploaded_by ?? '-'}</Row>
                <Row label="Uploaded on">{fmtDateTime(shown.uploaded_at)}</Row>
                <Row label="Version">{shown.version_no}</Row>
              </dl>
              {limits.map((l) => <p key={l} className="border-t border-[#DFE1E6] px-3 py-2 text-xs text-[#974F0C]">{l}</p>)}
            </section>

            {doc.versions.length > 1 && (
              <section aria-label="Versions" className={cardCls}>
                <h3 className={headCls}>Versions</h3>
                <ul className="divide-y divide-[#EBECF0]">
                  {doc.versions.map((v) => (
                    <li key={v.version_id}>
                      <button type="button" aria-pressed={v.version_id === shown.version_id} onClick={() => setChosen(v.version_id)} className={`block w-full cursor-pointer px-3 py-2.5 text-left text-sm hover:bg-[#F4F5F7] ${v.version_id === shown.version_id ? 'bg-[#F4F5F7]' : ''}`}>
                        <span className="flex items-center gap-2 font-semibold text-[#172B4D]">Version {v.version_no}{v.version_id === doc.current.version_id && <Lozenge status="Current" tone="blue" />}</span>
                        <span className="block text-xs text-[#5E6C84]">{fmtDateTime(v.uploaded_at)} · {v.uploaded_by ?? '-'} · {formatBytes(v.file_size)}</span>
                        {v.note && <span className="block break-words text-xs text-[#42526E]">{v.note}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {doc.history.length > 0 && (
              <section aria-label="History" className={cardCls}>
                <h3 className={headCls}>History</h3>
                <ul className="divide-y divide-[#EBECF0]">
                  {doc.history.map((h) => (
                    <li key={h.log_id} className="px-3 py-2 text-sm text-[#42526E]">
                      <p className="break-words">{h.summary}</p>
                      <p className="text-xs text-[#5E6C84]">{fmtDateTime(h.at)}{h.by && ` · ${h.by}`}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </div>
    </>
  );
};
