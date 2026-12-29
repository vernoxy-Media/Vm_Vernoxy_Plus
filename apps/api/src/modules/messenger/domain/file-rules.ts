/**
 * Types a browser can show, by extension. Windows and phones often send no type (or a generic one) for these, and
 * without the right one a video or PDF would only ever download.
 */
const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  heic: 'image/heic',
  heif: 'image/heif',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  pdf: 'application/pdf',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  aac: 'audio/aac',
  flac: 'audio/flac',
  apk: 'application/vnd.android.package-archive',
};

const GENERIC = 'application/octet-stream';
const MAX_NAME = 255;
const MAX_MIME = 150;

export const fileExtension = (name: string): string => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
};

/** The type to store and serve: what the browser said, or the one its extension stands for when it said nothing useful. */
export function resolveMime(name: string, given?: string | null): string {
  const mime = (given ?? '').trim().toLowerCase();
  const usable = mime.length <= MAX_MIME && /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(mime) && mime !== GENERIC;
  return usable ? mime : (MIME_BY_EXTENSION[fileExtension(name)] ?? GENERIC);
}

/** A name that fits the column and is safe to save anywhere, always with its extension. */
export function cleanFileName(raw: string): string {
  // eslint-disable-next-line no-control-regex
  const name = raw.replace(/[\u0000-\u001f\u007f]/g, '').replace(/[\\/]/g, '_').trim() || 'file';
  if (name.length <= MAX_NAME) return name;
  const ext = fileExtension(name);
  const tail = ext && ext.length <= 20 ? name.slice(-(ext.length + 1)) : '';
  // Never cut an emoji in half: a lone surrogate cannot be stored.
  return name.slice(0, MAX_NAME - tail.length).replace(/[\ud800-\udbff]$/, '') + tail;
}

/** Content-Disposition with a plain fallback name and the real (Hindi, emoji, spaces...) one, per RFC 6266. */
export function contentDisposition(name: string, download: boolean): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\%]/g, '_');
  const encoded = encodeURIComponent(name.replace(/[\ud800-\udfff]/g, (c, i: number) => (isPaired(name, i) ? c : '_'))).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${download ? 'attachment' : 'inline'}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

function isPaired(s: string, i: number): boolean {
  const c = s.charCodeAt(i);
  const high = (x: number) => x >= 0xd800 && x <= 0xdbff;
  const low = (x: number) => x >= 0xdc00 && x <= 0xdfff;
  return high(c) ? low(s.charCodeAt(i + 1)) : high(s.charCodeAt(i - 1));
}
