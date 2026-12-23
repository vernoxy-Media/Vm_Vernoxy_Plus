export const MAX_ISSUE_ATTACHMENTS = 20;
export const MAX_ISSUE_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

const ALLOWED_PREFIXES = ['image/', 'video/', 'audio/', 'text/'];
const ALLOWED_TYPES = new Set([
  'application/pdf',
  'application/zip',
  'application/x-zip-compressed',
  'application/json',
  'application/msword',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);
const BLOCKED_TYPES = new Set(['image/svg+xml', 'text/html']);

export function isAllowedAttachmentMime(mime: string | null | undefined): boolean {
  const clean = (mime ?? '').toLowerCase().split(';')[0].trim();
  if (!clean || BLOCKED_TYPES.has(clean)) return false;
  return ALLOWED_PREFIXES.some((p) => clean.startsWith(p)) || ALLOWED_TYPES.has(clean);
}

export function isImageMime(mime: string | null | undefined): boolean {
  const clean = (mime ?? '').toLowerCase().split(';')[0].trim();
  return clean.startsWith('image/') && clean !== 'image/svg+xml';
}

export function isPdfMime(mime: string | null | undefined): boolean {
  const clean = (mime ?? '').toLowerCase().split(';')[0].trim();
  return clean === 'application/pdf';
}

export function validateAttachmentFile(
  file: { name: string; size: number; type: string },
  existingCount: number,
): { ok: true } | { ok: false; reason: string } {
  if (existingCount >= MAX_ISSUE_ATTACHMENTS) {
    return {
      ok: false,
      reason: `Maximum ${MAX_ISSUE_ATTACHMENTS} attachments allowed per issue.`,
    };
  }
  if (file.size <= 0) {
    return { ok: false, reason: `"${file.name}" is empty and cannot be uploaded.` };
  }
  if (file.size > MAX_ISSUE_FILE_BYTES) {
    return { ok: false, reason: `"${file.name}" exceeds the 25 MB limit.` };
  }
  if (!isAllowedAttachmentMime(file.type)) {
    return {
      ok: false,
      reason: `"${file.name}" is not an allowed file type (SVG and HTML are blocked).`,
    };
  }
  return { ok: true };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function normalizeLegacyBugAttachment(
  url: string | null | undefined,
): { name: string; url: string } | null {
  const clean = (url ?? '').trim();
  if (!clean) return null;
  const seg = clean.split('/').pop() || 'Legacy attachment';
  return {
    name: decodeURIComponent(seg),
    url: clean,
  };
}
