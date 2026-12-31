import React, { useState } from 'react';
import { FileText, Image as ImageIcon, Paperclip, Video, X } from 'lucide-react';
import type { MediaKind, WhatsAppDocumentRef } from '../../types/whatsapp.types';
import { formatBytes } from '../../utils/document-file';
import { secondaryBtn } from '../campaigns/campaign-ui';
import { DocumentPicker } from '../emails/Attachments';

export const TEXT_MAX = 1024;

/** "919825012345" -> "+91 98250 12345" */
export const showNumber = (digits: string): string => (/^91\d{10}$/.test(digits) ? `+91 ${digits.slice(2, 7)} ${digits.slice(7)}` : `+${digits}`);

/** Puts the values in the text. A field without a value stays visible. */
export const fillFields = (body: string, values: Record<string, string>): string =>
  body.replace(/\{\{\s*([A-Za-z]+)\s*\}\}/g, (all, k: string) => Object.entries(values).find(([key]) => key.toLowerCase() === k.toLowerCase())?.[1]?.trim() || all);

/** *bold*, _italic_ and ~struck out~, as WhatsApp shows them. */
function styled(text: string): React.ReactNode[] {
  return text.split(/(\*[^*\s](?:[^*\n]*[^*\s])?\*|_[^_\s](?:[^_\n]*[^_\s])?_|~[^~\s](?:[^~\n]*[^~\s])?~)/g).map((part, i) => {
    if (i % 2 === 0) return part;
    const inner = part.slice(1, -1);
    return part[0] === '*' ? <strong key={i}>{inner}</strong> : part[0] === '_' ? <em key={i}>{inner}</em> : <s key={i}>{inner}</s>;
  });
}

const KIND_ICON = { image: ImageIcon, video: Video, document: FileText } as const;
const KIND_NAME = { image: 'Image', video: 'Video', document: 'File' } as const;
export const kindOf = (fileName: string): MediaKind => (/\.(jpe?g|png|webp|gif)$/i.test(fileName) ? 'image' : /\.(mp4|3gp|mov|webm)$/i.test(fileName) ? 'video' : 'document');

/** A message as the customer sees it. */
export const Bubble: React.FC<{ text: string; file?: { name: string; file_name: string } | null; empty?: string }> = ({ text, file, empty = 'The message appears here.' }) => {
  const kind = file ? kindOf(file.file_name) : null;
  const Icon = kind ? KIND_ICON[kind] : null;
  return (
    <div className="rounded-[3px] bg-[#EFEAE2] p-3" data-testid="whatsapp-preview">
      <div className="ml-auto w-fit min-w-24 max-w-[22rem] rounded-lg rounded-tr-none bg-[#D9FDD3] p-2 text-sm leading-5 text-[#111B21] shadow-sm">
        {file && kind && Icon && (
          <p className={`mb-1.5 flex items-center gap-2 rounded bg-[rgba(9,30,66,0.06)] px-2 ${kind === 'document' ? 'py-2' : 'justify-center py-8'}`}>
            <Icon className="h-5 w-5 shrink-0" aria-hidden="true" /> <span className="min-w-0 break-words text-xs">{kind === 'document' ? file.file_name : `${KIND_NAME[kind]}: ${file.name}`}</span>
          </p>
        )}
        {text ? <p className="whitespace-pre-line break-words">{styled(text)}</p> : !file && <p className="text-[#54656F]">{empty}</p>}
      </div>
    </div>
  );
};

/** The one file a WhatsApp message can carry. */
export const FileField: React.FC<{ value: WhatsAppDocumentRef | null; onChange: (d: WhatsAppDocumentRef | null) => void; kind?: MediaKind | null; template?: boolean }> = ({ value, onChange, kind = null, template = false }) => {
  const [open, setOpen] = useState(false);
  // What the server refuses is not offered
  const problem = (fileName: string): string | null => {
    if (template && !/\.(pdf|jpe?g|png|mp4)$/i.test(fileName)) return 'A template can hold a PDF, a JPG or PNG image, or an MP4 video.';
    if (kind && kindOf(fileName) !== kind) return `This template needs ${kind === 'document' ? 'a PDF' : kind === 'image' ? 'an image' : 'a video'}.`;
    return null;
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {value && (
        <span className="flex max-w-full items-center gap-1.5 rounded-[3px] bg-[#F4F5F7] pl-2 text-sm text-[#42526E]">
          <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate">{value.name}</span>
          <span className="shrink-0 text-xs text-[#5E6C84]">{formatBytes(value.file_size)}</span>
          <button type="button" aria-label={`Remove ${value.name}`} onClick={() => onChange(null)} className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[3px] hover:bg-[#DFE1E6] sm:h-7 sm:w-7"><X className="h-3.5 w-3.5" /></button>
        </span>
      )}
      <button type="button" className={secondaryBtn} onClick={() => setOpen(true)}><Paperclip className="h-4 w-4" /> {value ? 'Change file' : 'Add from Document Catalogue'}</button>
      {open && <DocumentPicker single channel="WhatsApp" problem={problem} chosen={value ? [value] : []} onClose={() => setOpen(false)} onPick={(d) => { onChange(d[0] ?? null); setOpen(false); }} />}
    </div>
  );
};
