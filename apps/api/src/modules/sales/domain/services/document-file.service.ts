/** File rules of the Document Catalogue: what may be uploaded, and through which channel it can be sent. */

export const DOCUMENT_FILE_TYPES = ['PDF', 'Image', 'Video', 'Other'] as const;
export type DocumentFileType = (typeof DOCUMENT_FILE_TYPES)[number];
export const DOCUMENT_CHANNELS = ['Email', 'WhatsApp', 'Both'] as const;
export type DocumentAvailability = (typeof DOCUMENT_CHANNELS)[number];
export type SendChannel = 'Email' | 'WhatsApp';

const MB = 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 25 * MB;
/** Mail providers stop a message at 25 MB, and a file grows by about a third when it is put into a mail. */
export const EMAIL_MAX_BYTES = 18 * MB;

type Magic = 'pdf' | 'jpeg' | 'png' | 'webp' | 'gif' | 'mp4' | 'webm' | 'zip' | 'ole' | 'text';
interface FormatRule {
  mime: string;
  type: DocumentFileType;
  magic: Magic;
  /** WhatsApp Cloud API: the biggest file of this kind, or null when it does not take the format at all. */
  whatsapp: number | null;
}

const office = (mime: string, magic: Magic): FormatRule => ({ mime, type: 'Other', magic, whatsapp: 100 * MB });
export const DOCUMENT_FORMATS: Record<string, FormatRule> = {
  pdf: { mime: 'application/pdf', type: 'PDF', magic: 'pdf', whatsapp: 100 * MB },
  jpg: { mime: 'image/jpeg', type: 'Image', magic: 'jpeg', whatsapp: 5 * MB },
  jpeg: { mime: 'image/jpeg', type: 'Image', magic: 'jpeg', whatsapp: 5 * MB },
  png: { mime: 'image/png', type: 'Image', magic: 'png', whatsapp: 5 * MB },
  webp: { mime: 'image/webp', type: 'Image', magic: 'webp', whatsapp: null },
  gif: { mime: 'image/gif', type: 'Image', magic: 'gif', whatsapp: null },
  mp4: { mime: 'video/mp4', type: 'Video', magic: 'mp4', whatsapp: 16 * MB },
  '3gp': { mime: 'video/3gpp', type: 'Video', magic: 'mp4', whatsapp: 16 * MB },
  mov: { mime: 'video/quicktime', type: 'Video', magic: 'mp4', whatsapp: null },
  webm: { mime: 'video/webm', type: 'Video', magic: 'webm', whatsapp: null },
  doc: office('application/msword', 'ole'),
  docx: office('application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'zip'),
  xls: office('application/vnd.ms-excel', 'ole'),
  xlsx: office('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'zip'),
  ppt: office('application/vnd.ms-powerpoint', 'ole'),
  pptx: office('application/vnd.openxmlformats-officedocument.presentationml.presentation', 'zip'),
  txt: office('text/plain', 'text'),
};

const at = (b: Buffer, offset: number, text: string) => b.length >= offset + text.length && b.toString('latin1', offset, offset + text.length) === text;
const MAGIC: Record<Magic, (b: Buffer) => boolean> = {
  pdf: (b) => b.subarray(0, 1024).includes('%PDF-'),
  jpeg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  png: (b) => at(b, 0, '\x89PNG\r\n\x1a\n'),
  webp: (b) => at(b, 0, 'RIFF') && at(b, 8, 'WEBP'),
  gif: (b) => at(b, 0, 'GIF8'),
  mp4: (b) => at(b, 4, 'ftyp'),
  webm: (b) => at(b, 0, '\x1a\x45\xdf\xa3'),
  zip: (b) => at(b, 0, 'PK\x03\x04'),
  ole: (b) => at(b, 0, '\xd0\xcf\x11\xe0'),
  text: (b) => !b.subarray(0, 4096).includes(0),
};

export const extensionOf = (fileName: string): string => (/\.([a-z0-9]+)$/i.exec(fileName.trim())?.[1] ?? '').toLowerCase();
export const formatBytes = (n: number): string => (n >= MB ? `${Number((n / MB).toFixed(1))} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export interface InspectedFile {
  file_name: string;
  mime_type: string;
  file_type: DocumentFileType;
  file_size: number;
}

/** Reads the real type from the content, never from what the browser said. Returns the message to show when it is not allowed. */
export function inspectDocumentFile(fileName: string, buffer: Buffer): InspectedFile | { error: string } {
  if (buffer.length === 0) return { error: 'The file is empty.' };
  if (buffer.length > MAX_DOCUMENT_BYTES) return { error: `The file is ${formatBytes(buffer.length)}. The biggest allowed size is ${formatBytes(MAX_DOCUMENT_BYTES)}.` };
  const ext = extensionOf(fileName);
  const rule = Object.prototype.hasOwnProperty.call(DOCUMENT_FORMATS, ext) ? DOCUMENT_FORMATS[ext] : undefined;
  if (!rule) return { error: 'This file type is not allowed. Use a PDF, an image, a video, or a Word, Excel, PowerPoint or text file.' };
  if (!MAGIC[rule.magic](buffer)) return { error: `This is not a real .${ext} file. Open it on your computer, save it again and upload that copy.` };
  // The end of a long name is kept, because the extension is there
  return { file_name: fileName.trim().slice(-255), mime_type: rule.mime, file_type: rule.type, file_size: buffer.length };
}

/** Why a file cannot be sent through a channel, or null when it can. */
export function channelProblem(file: { file_name: string; file_size: number }, channel: SendChannel): string | null {
  if (channel === 'Email') {
    return file.file_size > EMAIL_MAX_BYTES ? `Too big for an email (${formatBytes(file.file_size)}, the limit is ${formatBytes(EMAIL_MAX_BYTES)}).` : null;
  }
  const ext = extensionOf(file.file_name);
  const max = DOCUMENT_FORMATS[ext]?.whatsapp ?? null;
  if (max === null) return `WhatsApp does not accept .${ext} files.`;
  return file.file_size > max ? `Too big for WhatsApp (${formatBytes(file.file_size)}, the limit for this type is ${formatBytes(max)}).` : null;
}

/** The message when a document is offered for a channel its file cannot use. */
export function availabilityProblem(file: { file_name: string; file_size: number }, availableFor: DocumentAvailability): string | null {
  const channels: SendChannel[] = availableFor === 'Both' ? ['Email', 'WhatsApp'] : [availableFor];
  for (const c of channels) {
    const problem = channelProblem(file, c);
    if (problem) return problem;
  }
  return null;
}
