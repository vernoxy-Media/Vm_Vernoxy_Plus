import React, { useRef, useState } from 'react';
import { File as FileIcon, FileText, Film, Image as ImageIcon, Mail, Upload, type LucideIcon } from 'lucide-react';
import { WhatsAppIcon } from '@/shared/ui/WhatsAppIcon';
import { useDocumentFile } from '../../hooks/useDocuments';
import type { DocumentAvailability, DocumentFileType, DocumentMasters, SalesDocument } from '../../types/document.types';
import { formatBytes } from '../../utils/document-file';
import { inputCls } from '../campaigns/campaign-ui';

const FILE_ICON: Record<DocumentFileType, { icon: LucideIcon; cls: string }> = {
  PDF: { icon: FileText, cls: 'bg-[#FFEBE6] text-[#BF2600]' },
  Image: { icon: ImageIcon, cls: 'bg-[#E3FCEF] text-[#006644]' },
  Video: { icon: Film, cls: 'bg-[#EAE6FF] text-[#403294]' },
  Other: { icon: FileIcon, cls: 'bg-[#DEEBFF] text-[#0747A6]' },
};

/** The small picture of an image, or an icon for the other kinds. */
export const DocumentThumb: React.FC<{ doc: SalesDocument }> = ({ doc }) => {
  const { current } = doc;
  const { url } = useDocumentFile(doc.document_id, current.version_id, current.version_id, 'thumbnail', current.has_thumbnail);
  const { icon: Icon, cls } = FILE_ICON[current.file_type];
  return url ? (
    <img src={url} alt="" className="h-10 w-10 shrink-0 rounded-[3px] border border-[#DFE1E6] object-cover" />
  ) : (
    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[3px] ${cls}`} aria-hidden="true"><Icon className="h-5 w-5" /></span>
  );
};

export const AvailableFor: React.FC<{ value: DocumentAvailability }> = ({ value }) => (
  <span className="inline-flex flex-wrap gap-1">
    {([['Email', Mail], ['WhatsApp', WhatsAppIcon]] as const).filter(([c]) => value === 'Both' || value === c).map(([c, Icon]) => (
      <span key={c} className="inline-flex items-center gap-1 rounded-[3px] bg-[#F4F5F7] px-1.5 py-0.5 text-xs text-[#42526E]">
        <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {c}
      </span>
    ))}
  </span>
);

export const AvailabilitySelect: React.FC<{ id: string; value: DocumentAvailability; onChange: (v: DocumentAvailability) => void; disabled?: boolean }> = ({ id, value, onChange, disabled }) => (
  <select id={id} className={inputCls} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as DocumentAvailability)}>
    <option value="Both">Email and WhatsApp</option>
    <option value="Email">Email only</option>
    <option value="WhatsApp">WhatsApp only</option>
  </select>
);

/** Drop files here, or press to choose them. */
export const FileDrop: React.FC<{ masters: DocumentMasters; multiple?: boolean; disabled?: boolean; onFiles: (files: File[]) => void }> = ({ masters, multiple = false, disabled, onFiles }) => {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (files.length > 0 && !disabled) onFiles(multiple ? files : files.slice(0, 1));
  };
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}
        className={`flex w-full cursor-pointer flex-col items-center gap-1 rounded-[3px] border-2 border-dashed px-4 py-6 text-center transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${over ? 'border-[color:var(--ac-main,#0052CC)] bg-[#DEEBFF]' : 'border-[#C1C7D0] bg-[#FAFBFC] hover:bg-[#F4F5F7]'}`}
      >
        <Upload className="h-5 w-5 text-[#5E6C84]" aria-hidden="true" />
        <span className="text-sm font-semibold text-[#172B4D]">{multiple ? 'Choose files' : 'Choose a file'}<span className="hidden font-normal text-[#5E6C84] sm:inline"> or drop {multiple ? 'them' : 'it'} here</span></span>
        <span className="text-xs text-[#5E6C84]">PDF, images, videos and Office files, up to {formatBytes(masters.max_bytes)} each</span>
      </button>
      <input
        ref={input}
        type="file"
        className="hidden"
        data-testid="document-file-input"
        multiple={multiple}
        accept={Object.keys(masters.formats).map((e) => `.${e}`).join(',')}
        onChange={(e) => { take(e.target.files); e.target.value = ''; }}
      />
    </>
  );
};
