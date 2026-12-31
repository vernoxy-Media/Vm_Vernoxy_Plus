import React, { useState } from 'react';
import { Paperclip, Search, X } from 'lucide-react';
import { SectionLoader } from '@/shared/ui/Loader';
import { useDebounce } from '../../hooks/useDebounce';
import { useDocumentList } from '../../hooks/useDocuments';
import type { SalesDocument } from '../../types/document.types';
import type { EmailDocumentRef } from '../../types/email.types';
import { formatBytes } from '../../utils/document-file';
import { LoadError, inputCls, primaryBtn, secondaryBtn } from '../campaigns/campaign-ui';
import { Modal } from '../common/Modal';
import { Pagination } from '../common/Pagination';
import { DocumentThumb } from '../documents/document-ui';

/** The files of an email, chosen from the Document Catalogue. */
export const Attachments: React.FC<{ value: EmailDocumentRef[]; onChange: (docs: EmailDocumentRef[]) => void }> = ({ value, onChange }) => {
  const [open, setOpen] = useState(false);
  const total = value.reduce((n, d) => n + d.file_size, 0);
  return (
    <div>
      {value.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2" aria-label="Attachments">
          {value.map((d) => (
            <li key={d.document_id} className="flex max-w-full items-center gap-1.5 rounded-[3px] bg-[#F4F5F7] pl-2 text-sm text-[#42526E]">
              <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 truncate">{d.name}</span>
              <span className="shrink-0 text-xs text-[#5E6C84]">{formatBytes(d.file_size)}</span>
              <button type="button" aria-label={`Remove ${d.name}`} onClick={() => onChange(value.filter((x) => x.document_id !== d.document_id))} className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[3px] hover:bg-[#DFE1E6] sm:h-7 sm:w-7"><X className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={secondaryBtn} onClick={() => setOpen(true)}><Paperclip className="h-4 w-4" /> Add from Document Catalogue</button>
        {value.length > 1 && <span className="text-xs text-[#5E6C84]">Together {formatBytes(total)}</span>}
      </div>
      {open && <DocumentPicker chosen={value} onClose={() => setOpen(false)} onPick={(docs) => { onChange(docs); setOpen(false); }} />}
    </div>
  );
};

interface PickerProps {
  chosen: EmailDocumentRef[];
  onPick: (docs: EmailDocumentRef[]) => void;
  onClose: () => void;
  channel?: 'Email' | 'WhatsApp';
  /** Only one document, as on WhatsApp. */
  single?: boolean;
  /** Another reason why a file cannot be chosen here. */
  problem?: (fileName: string) => string | null;
}

export const DocumentPicker: React.FC<PickerProps> = ({ chosen, onPick, onClose, channel = 'Email', single = false, problem }) => {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState(chosen);
  const q = useDebounce(search.trim(), 300);
  const { data, isLoading, isError, error, refetch } = useDocumentList({ q: q || undefined, channel, is_active: true, page, limit: 10 });
  const items = data?.items ?? [];
  const toggle = (d: EmailDocumentRef) => setPicked((l) => (l.some((x) => x.document_id === d.document_id) ? l.filter((x) => x.document_id !== d.document_id) : single ? [d] : [...l, d]));
  const refused = (d: SalesDocument) => (channel === 'Email' ? d.email_problem : d.whatsapp_problem) ?? problem?.(d.current.file_name) ?? null;

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="lg"
      title="Document Catalogue"
      subtitle={single ? 'Choose one document to attach.' : 'Choose one or more documents to attach.'}
      footer={
        <>
          <button type="button" className={secondaryBtn} onClick={onClose}>Cancel</button>
          <button type="button" className={primaryBtn} onClick={() => onPick(picked)}>Attach{picked.length > 0 && ` (${picked.length})`}</button>
        </>
      }
    >
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5E6C84]" />
        <input className={`${inputCls} !pl-8`} placeholder="Search name or category" aria-label="Search the catalogue" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      </div>
      {isLoading ? <SectionLoader /> : isError ? <LoadError error={error} onRetry={() => void refetch()} /> : items.length === 0 ? (
        <p className="py-8 text-center text-sm text-[#5E6C84]">{q ? 'No documents match.' : `There are no documents for ${channel === 'Email' ? 'email' : 'WhatsApp'} in the catalogue yet.`}</p>
      ) : (
        <ul className="divide-y divide-[#EBECF0] rounded-[3px] border border-[#DFE1E6]">
          {items.map((d) => (
            <li key={d.document_id}>
              <label className={`flex items-center gap-3 px-3 py-2.5 ${refused(d) ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-[#F4F5F7]'}`}>
                <input type="checkbox" className="h-4 w-4 shrink-0" aria-label={d.name} disabled={refused(d) !== null} checked={picked.some((x) => x.document_id === d.document_id)} onChange={() => toggle({ document_id: d.document_id, name: d.name, file_name: d.current.file_name, file_size: d.current.file_size })} />
                <DocumentThumb doc={d} />
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-sm font-medium text-[#172B4D]">{d.name}</span>
                  <span className="block text-xs text-[#5E6C84]">{d.category} · {d.current.file_type} · {formatBytes(d.current.file_size)}</span>
                  {refused(d) && <span className="block text-xs text-[#974F0C]">{refused(d)}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {(data?.total ?? 0) > 10 && <Pagination currentPage={page} totalPages={Math.ceil((data?.total ?? 0) / 10)} totalItems={data?.total ?? 0} pageSize={10} onPageChange={setPage} />}
    </Modal>
  );
};
