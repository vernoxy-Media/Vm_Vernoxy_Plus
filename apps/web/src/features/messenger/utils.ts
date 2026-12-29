import type { Conversation, Message, PresenceState } from './types';

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const dateFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const weekdayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long' });

export const formatTime = (iso: string | Date) => timeFmt.format(new Date(iso));

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const daysAgo = (iso: string | Date) => Math.round((startOfDay(new Date()) - startOfDay(new Date(iso))) / 86_400_000);

export function dayLabel(iso: string | Date): string {
  const n = daysAgo(iso);
  if (n === 0) return 'Today';
  if (n === 1) return 'Yesterday';
  if (n < 7) return weekdayFmt.format(new Date(iso));
  return dateFmt.format(new Date(iso));
}

/** Time for today, "Yesterday", weekday or date in the conversation list. */
export function listTime(iso: string | Date): string {
  const n = daysAgo(iso);
  if (n === 0) return formatTime(iso);
  return dayLabel(iso);
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Long enough to fold behind "Read more", so one message does not fill the whole chat. */
export const isLongText = (body: string | null) => !!body && (body.length > 1200 || body.split('\n').length > 20);

export function isMuted(c: Pick<Conversation, 'muted_until'>): boolean {
  return !!c.muted_until && new Date(c.muted_until).getTime() > Date.now();
}

export function conversationTitle(c: Conversation): string {
  return c.kind === 'direct' ? (c.peer?.name ?? 'Unknown') + (c.peer && !c.peer.is_active ? ' (Inactive)' : '') : (c.name ?? 'Group');
}

export function messagePreview(m: { kind: string; body: string | null; file_name?: string | null; deleted?: string | null }): string {
  if (m.deleted === 'admin') return 'Removed by group admin';
  if (m.deleted) return 'This message was deleted';
  if (m.kind === 'file') return `📎 ${m.body?.trim() || m.file_name || 'File'}`;
  return m.body ?? '';
}

interface FileLike {
  name: string;
  mime: string;
}

export const fileExt = (name: string) => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
};

// Only what every current browser can draw or play. HEIC, TIFF, PSD, MKV... are files to download, not broken previews.
const PREVIEW_EXT: Record<'image' | 'video' | 'audio' | 'pdf', string[]> = {
  image: ['jpg', 'jpeg', 'jfif', 'png', 'gif', 'webp', 'avif', 'bmp', 'svg', 'ico'],
  video: ['mp4', 'm4v', 'webm', 'mov'],
  audio: ['mp3', 'm4a', 'wav', 'ogg', 'opus', 'aac', 'flac'],
  pdf: ['pdf'],
};
const PREVIEW_MIME = /^(image\/(jpeg|png|gif|webp|avif|bmp|svg\+xml|x-icon|vnd\.microsoft\.icon)|video\/(mp4|webm|quicktime)|audio\/.+|application\/pdf)$/;

/** How the chat can show a file itself, or null when it can only be downloaded. */
export function previewKind(f: FileLike | null | undefined): 'image' | 'video' | 'audio' | 'pdf' | null {
  if (!f) return null;
  if (PREVIEW_MIME.test(f.mime)) return f.mime === 'application/pdf' ? 'pdf' : (f.mime.split('/')[0] as 'image' | 'video' | 'audio');
  // Phones and Windows often send no type at all: go by the extension then.
  if (f.mime && f.mime !== 'application/octet-stream') return null;
  const ext = fileExt(f.name);
  return (Object.keys(PREVIEW_EXT) as Array<keyof typeof PREVIEW_EXT>).find((k) => PREVIEW_EXT[k].includes(ext)) ?? null;
}

export type FileGroup = 'pdf' | 'word' | 'sheet' | 'slides' | 'image' | 'video' | 'audio' | 'archive' | 'code' | 'app' | 'file';
const GROUP_EXT: Array<[FileGroup, string[]]> = [
  ['pdf', ['pdf']],
  ['word', ['doc', 'docx', 'odt', 'rtf', 'txt', 'md', 'pages']],
  ['sheet', ['xls', 'xlsx', 'xlsm', 'csv', 'ods', 'numbers']],
  ['slides', ['ppt', 'pptx', 'odp', 'key']],
  ['image', [...PREVIEW_EXT.image, 'heic', 'heif', 'tif', 'tiff', 'psd', 'ai', 'eps', 'raw', 'cr2', 'nef']],
  ['video', [...PREVIEW_EXT.video, 'mkv', 'avi', 'wmv', 'flv', '3gp', 'mpg', 'mpeg']],
  ['audio', [...PREVIEW_EXT.audio, 'wma', 'amr', 'mid']],
  ['archive', ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2']],
  ['code', ['js', 'ts', 'tsx', 'jsx', 'json', 'xml', 'html', 'css', 'sql', 'py', 'java', 'php', 'yml', 'yaml', 'log']],
  ['app', ['apk', 'aab', 'ipa']],
];

/** Which icon and colour a file card gets. */
export function fileGroup(f: FileLike): FileGroup {
  const ext = fileExt(f.name);
  const byExt = GROUP_EXT.find(([, list]) => list.includes(ext))?.[0];
  if (byExt) return byExt;
  const top = f.mime.split('/')[0];
  return top === 'image' || top === 'video' || top === 'audio' ? top : 'file';
}

/** Readable words for the address bar: "Priya Sharma" -> "priya-sharma". Empty for names without Latin letters. */
export function slugify(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
}

/** The conversation's part of the address: its name for people, its opaque id for the app. */
export function conversationSlug(c: Pick<Conversation, 'kind' | 'name' | 'peer' | 'public_id'>): string {
  const words = slugify((c.kind === 'direct' ? c.peer?.name : c.name) ?? '');
  return words ? `${words}-${c.public_id}` : c.public_id;
}

/** The opaque id inside an address. The words before it are only for reading, so a renamed group keeps its old links. */
export const conversationRef = (param: string): string => param.slice(param.lastIndexOf('-') + 1);

export type Presence = 'online' | 'away' | 'busy' | 'dnd' | 'offline';

export function presenceOf(p: PresenceState | undefined): Presence {
  if (!p || !p.online) return 'offline';
  if (p.status === 'busy') return 'busy';
  if (p.status === 'dnd') return 'dnd';
  if (p.away) return 'away';
  return 'online';
}

export function presenceLabel(p: PresenceState | undefined): string {
  if (!p) return '';
  if (p.online) {
    if (p.status === 'busy') return 'Busy';
    if (p.status === 'dnd') return 'Do not disturb';
    if (p.away) return 'Away';
    return 'Online';
  }
  if (!p.last_seen_at) return 'Offline';
  const n = daysAgo(p.last_seen_at);
  if (n === 0) return `Last seen today at ${formatTime(p.last_seen_at)}`;
  if (n === 1) return `Last seen yesterday at ${formatTime(p.last_seen_at)}`;
  return `Last seen ${dateFmt.format(new Date(p.last_seen_at))}`;
}

export const presenceDot: Record<Presence, string> = {
  online: 'bg-emerald-500',
  away: 'bg-amber-400',
  busy: 'bg-red-500',
  dnd: 'bg-red-600',
  offline: 'bg-slate-300',
};

export function withinMinutes(iso: string, minutes: number) {
  return Date.now() - new Date(iso).getTime() <= minutes * 60_000;
}

export function groupByDay(messages: Message[]): Array<{ day: string; items: Message[] }> {
  const out: Array<{ day: string; items: Message[] }> = [];
  for (const m of messages) {
    const day = dayLabel(m.created_at);
    const last = out[out.length - 1];
    if (last && last.day === day) last.items.push(m);
    else out.push({ day, items: [m] });
  }
  return out;
}

/** Stable colour for a sender's name in group chats. */
const NAME_COLOURS = ['text-indigo-700', 'text-sky-700', 'text-violet-700', 'text-rose-700', 'text-amber-700', 'text-teal-700', 'text-indigo-700', 'text-fuchsia-700'];
export const nameColour = (id: number | null) => NAME_COLOURS[Math.abs(id ?? 0) % NAME_COLOURS.length];

/** A full stop, comma or closing bracket after a link belongs to the sentence, not to the link. */
function trimLink(url: string): string {
  let out = url;
  for (;;) {
    const end = out[out.length - 1];
    const unmatched = end === ')' && out.split(')').length > out.split('(').length;
    if (!unmatched && !/[.,;:!?'"\]}*]/.test(end)) return out;
    out = out.slice(0, -1);
  }
}

export const linkHref = (value: string) => (/^https?:\/\//i.test(value) ? value : `https://${value}`);

/** A link as people read it: no "https://www.", and long ones shortened in the middle. The full address stays in href. */
export function linkLabel(value: string): string {
  let text = value.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
  try {
    text = decodeURI(text);
  } catch {
    // Not valid percent-encoding: show it as it was typed.
  }
  return text.length > 60 ? `${text.slice(0, 40)}…${text.slice(-16)}` : text;
}

/** Splits text into plain, link and @mention parts for rendering. */
export function tokenize(text: string): Array<{ type: 'text' | 'link' | 'mention'; value: string }> {
  const out: Array<{ type: 'text' | 'link' | 'mention'; value: string }> = [];
  const re = /((?:https?|HTTPS?):\/\/[^\s<]+|\bwww\.[^\s<]+\.[^\s<]+)|(@[\w.]+(?: [A-Z][\w.]*)?)/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const value = m[1] ? trimLink(m[0]) : m[0];
    if (m.index! > last) out.push({ type: 'text', value: text.slice(last, m.index) });
    out.push({ type: m[1] ? 'link' : 'mention', value });
    last = m.index! + value.length;
  }
  if (last < text.length) out.push({ type: 'text', value: text.slice(last) });
  return out;
}
