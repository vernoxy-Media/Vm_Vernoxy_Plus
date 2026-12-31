import type { DocumentAvailability, DocumentMasters } from '../types/document.types';

const MB = 1024 * 1024;

export const formatBytes = (n: number): string => (n >= MB ? `${Number((n / MB).toFixed(1))} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
export const extensionOf = (name: string): string => (/\.([a-z0-9]+)$/i.exec(name.trim())?.[1] ?? '').toLowerCase();

/** "Company_Brochure-2027.pdf" -> "Company Brochure 2027" */
export const nameFromFile = (fileName: string): string =>
  fileName.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150);

type Limits = Pick<DocumentMasters, 'formats' | 'max_bytes' | 'email_max_bytes'>;
type FileInfo = { name: string; size: number };

/** The same first checks as the server, so a wrong file is refused before it is sent. */
export function fileProblem(file: FileInfo, m: Limits): string | null {
  if (!Object.prototype.hasOwnProperty.call(m.formats, extensionOf(file.name))) return 'This file type is not allowed.';
  if (file.size === 0) return 'The file is empty.';
  if (file.size > m.max_bytes) return `The file is ${formatBytes(file.size)}. The biggest allowed size is ${formatBytes(m.max_bytes)}.`;
  return null;
}

/** Where a file can be sent, so the form starts with a choice that will be accepted. */
export function suggestedAvailability(file: FileInfo, m: Limits): DocumentAvailability {
  const max = m.formats[extensionOf(file.name)] ?? null;
  const whatsapp = max !== null && file.size <= max;
  const email = file.size <= m.email_max_bytes;
  return whatsapp && email ? 'Both' : whatsapp ? 'WhatsApp' : 'Email';
}
