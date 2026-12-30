import React, { useEffect, useRef, useState } from 'react';
import { u } from '@/shared/utils/ui-scale';
import { createPortal } from 'react-dom';
import {
  Download,
  File as FileGeneric,
  FileArchive,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  Music,
  Presentation,
  RotateCcw,
  Smartphone,
  Video,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Avatar } from '@/shared/ui/Avatar';
import { fetchMessageFile } from '../api';
import type { Message, PresenceState } from '../types';
import { fileExt, fileGroup, formatSize, presenceDot, presenceOf, previewKind, type FileGroup } from '../utils';
import { Spinner } from '@/shared/ui/Loader';

/** Round avatar with the presence dot in the corner. */
export const PersonAvatar: React.FC<{
  name: string;
  src?: string | null;
  size?: number;
  presence?: PresenceState;
  showPresence?: boolean;
  group?: boolean;
}> = ({ name, src, size = 48, presence, showPresence = true, group }) => (
  <span className="relative inline-flex shrink-0" style={{ width: u(size), height: u(size) }}>
    {group && !src ? (
      <span
        className="flex items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-cyan-400 font-semibold text-white"
        style={{ width: u(size), height: u(size), fontSize: u(size * 0.36) }}
      >
        {name.trim().slice(0, 2).toUpperCase()}
      </span>
    ) : (
      <Avatar src={src} name={name} size={size} />
    )}
    {showPresence && !group && (
      <span
        className={`absolute bottom-0 right-0 rounded-full ring-2 ring-white ${presenceDot[presenceOf(presence)]}`}
        style={{ width: u(Math.max(10, size * 0.26)), height: u(Math.max(10, size * 0.26)) }}
        aria-hidden
      />
    )}
  </span>
);

const urlCache = new Map<number, Promise<string>>();

/** Private files need the user's token, so they are fetched and shown from an object URL. */
export function useFileUrl(messageId: number, enabled = true) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled || messageId <= 0) return;
    let cancelled = false;
    let promise = urlCache.get(messageId);
    if (!promise) {
      promise = fetchMessageFile(messageId).then((b) => URL.createObjectURL(b));
      urlCache.set(messageId, promise);
    }
    promise.then((u) => !cancelled && setUrl(u)).catch(() => {
      urlCache.delete(messageId);
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [messageId, enabled]);
  return { url, failed };
}

export async function downloadMessageFile(m: Pick<Message, 'message_id' | 'file'>) {
  const blob = await fetchMessageFile(m.message_id, true);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = m.file?.name ?? 'file';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Big files on slow disks (and Safari) still read the address for a while after the click.
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

/** One download at a time per button, with something to show while it runs and when it fails. */
export function useDownload(m: Pick<Message, 'message_id' | 'file'>) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const start = async () => {
    if (state === 'busy') return;
    setState('busy');
    try {
      await downloadMessageFile(m);
      setState('idle');
    } catch {
      setState('failed');
    }
  };
  return { state, start };
}

const GROUP_STYLE: Record<FileGroup, { Icon: React.ElementType; tone: string }> = {
  pdf: { Icon: FileText, tone: 'bg-red-50 text-red-600' },
  word: { Icon: FileText, tone: 'bg-blue-50 text-blue-600' },
  sheet: { Icon: FileSpreadsheet, tone: 'bg-emerald-50 text-emerald-600' },
  slides: { Icon: Presentation, tone: 'bg-orange-50 text-orange-600' },
  image: { Icon: FileImage, tone: 'bg-violet-50 text-violet-600' },
  video: { Icon: Video, tone: 'bg-fuchsia-50 text-fuchsia-600' },
  audio: { Icon: Music, tone: 'bg-amber-50 text-amber-600' },
  archive: { Icon: FileArchive, tone: 'bg-yellow-50 text-yellow-700' },
  code: { Icon: FileCode, tone: 'bg-slate-100 text-slate-600' },
  app: { Icon: Smartphone, tone: 'bg-green-50 text-green-600' },
  file: { Icon: FileGeneric, tone: 'bg-slate-100 text-slate-500' },
};

/** The coloured square that tells a PDF from a sheet from a zip at a glance. */
export const FileIcon: React.FC<{ file: { name: string; mime: string } }> = ({ file }) => {
  const { Icon, tone } = GROUP_STYLE[fileGroup(file)];
  return (
    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${tone}`} aria-hidden>
      <Icon className="h-5 w-5" />
    </span>
  );
};

export const ImageThumb: React.FC<{ message: Message; onOpen: () => void }> = ({ message, onOpen }) => {
  const { url, failed } = useFileUrl(message.message_id);
  const [broken, setBroken] = useState(false);
  // Damaged, or not really a picture: still offer the file.
  if (broken) return <FileCard message={message} onOpen={onOpen} mine={false} />;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="relative flex h-60 w-full items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-left"
      aria-label={`Open ${message.file?.name}`}
    >
      {url ? (
        <img src={url} alt={message.file?.name} onError={() => setBroken(true)} className="h-full w-full object-contain" />
      ) : (
        <span className="flex h-full w-full items-center justify-center text-xs text-slate-400">
          {failed ? 'Image unavailable' : <Spinner className="h-5 w-5" />}
        </span>
      )}
    </button>
  );
};

export const FileCard: React.FC<{ message: Message; onOpen: () => void; mine: boolean }> = ({ message, onOpen, mine }) => {
  const f = message.file!;
  const { state, start } = useDownload(message);
  const sent = message.message_id > 0;
  return (
    <div className={`flex min-w-[14rem] items-center gap-3 rounded-lg p-2.5 ${mine ? 'bg-indigo-200/60' : 'bg-slate-100'}`}>
      <button
        type="button"
        disabled={!sent}
        onClick={previewKind(f) === null ? start : onOpen}
        title={f.name}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <FileIcon file={f} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-slate-800">{f.name}</span>
          {state === 'failed' ? (
            <span className="block text-[11px] text-red-600">Download failed. Try again.</span>
          ) : (
            <span className="block text-[11px] uppercase text-slate-500">
              {(fileExt(f.name) || 'file').slice(0, 5)} · {formatSize(f.size)}
            </span>
          )}
        </span>
      </button>
      {sent && (
        <button
          type="button"
          aria-label={`Download ${f.name}`}
          disabled={state === 'busy'}
          onClick={start}
          className="rounded-full p-2 text-slate-500 hover:bg-white"
        >
          {state === 'busy' ? <Spinner className="h-4 w-4" /> : state === 'failed' ? <RotateCcw className="h-4 w-4" /> : <Download className="h-4 w-4" />}
        </button>
      )}
    </div>
  );
};

/** Full screen viewer for images, PDFs, video and audio, with zoom for pictures and next/previous. */
export const Lightbox: React.FC<{ items: Message[]; index: number; onIndex: (i: number) => void; onClose: () => void }> = ({
  items,
  index,
  onIndex,
  onClose,
}) => {
  const m = items[index];
  const [zoom, setZoom] = useState(1);
  const { url, failed } = useFileUrl(m.message_id);
  const closeRef = useRef<HTMLButtonElement>(null);
  const touchX = useRef<number | null>(null);

  const [broken, setBroken] = useState(false);
  const { state: downloadState, start: download } = useDownload(m);

  useEffect(() => {
    setZoom(1);
    setBroken(false);
  }, [index]);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && index < items.length - 1) onIndex(index + 1);
      if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, items.length, onIndex, onClose]);

  const kind = previewKind(m.file);
  // Portal to <body> so a transformed / overflow-clipped parent (e.g. the info side panel) cannot trap or hide the viewer.
  return createPortal(
    <div className="fixed inset-0 z-[90] flex flex-col bg-slate-950/95" role="dialog" aria-modal="true" aria-label={m.file?.name}>
      <div className="flex items-center gap-2 px-4 py-3 text-white">
        <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="rounded-full p-2 hover:bg-white/10">
          <X className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{m.file?.name}</p>
          <p className="truncate text-xs text-white/60">{m.sender_name}</p>
        </div>
        {kind === 'image' && !broken && (
          <>
            <button type="button" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} className="rounded-full p-2 hover:bg-white/10"><ZoomOut className="h-5 w-5" /></button>
            <button type="button" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(4, z + 0.25))} className="rounded-full p-2 hover:bg-white/10"><ZoomIn className="h-5 w-5" /></button>
          </>
        )}
        {downloadState === 'failed' && <span className="text-xs text-red-300">Download failed. Try again.</span>}
        <button type="button" aria-label="Download" disabled={downloadState === 'busy'} onClick={download} className="rounded-full p-2 hover:bg-white/10">
          {downloadState === 'busy' ? <Spinner className="h-5 w-5" /> : <Download className="h-5 w-5" />}
        </button>
      </div>
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto p-2"
        onClick={(e) => e.target === e.currentTarget && onClose()}
        onTouchStart={(e) => {
          touchX.current = e.touches[0].clientX;
        }}
        onTouchEnd={(e) => {
          const start = touchX.current;
          touchX.current = null;
          if (start === null || zoom !== 1) return;
          const dx = e.changedTouches[0].clientX - start;
          if (dx < -60 && index < items.length - 1) onIndex(index + 1);
          if (dx > 60 && index > 0) onIndex(index - 1);
        }}
      >
        {!url ? (
          <span className="text-sm text-white/70">{failed ? 'This file is not available.' : <Spinner className="h-6 w-6" />}</span>
        ) : broken || kind === null ? (
          <p className="px-6 text-center text-sm text-white/80">Your browser cannot show this file. Use the download button to open it on your device.</p>
        ) : kind === 'image' ? (
          <img src={url} onError={() => setBroken(true)} alt={m.file?.name} style={{ transform: `scale(${zoom})` }} className="max-h-full max-w-full object-contain transition-transform" />
        ) : kind === 'pdf' ? (
          <iframe src={url} title={m.file?.name} className="h-full w-full max-w-4xl rounded-lg bg-white" />
        ) : kind === 'video' ? (
          <video src={url} controls onError={() => setBroken(true)} className="max-h-full max-w-full rounded-lg" />
        ) : (
          <audio src={url} controls onError={() => setBroken(true)} />
        )}
        {index > 0 && (
          <button type="button" aria-label="Previous" onClick={() => onIndex(index - 1)} className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-3 text-xl text-white hover:bg-white/20">‹</button>
        )}
        {index < items.length - 1 && (
          <button type="button" aria-label="Next" onClick={() => onIndex(index + 1)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-3 text-xl text-white hover:bg-white/20">›</button>
        )}
      </div>
    </div>,
    document.body,
  );
};

export { EmojiPanel, EmojiPicker } from './EmojiPicker';

/** Small modal shell: centred on desktop, a sheet from the bottom on phones. */
export const Modal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }> = ({
  title,
  onClose,
  children,
  footer,
  wide,
}) => {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="msg-fade fixed inset-0 z-[70] flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`msg-modal flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:rounded-3xl sm:pb-0 ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-bold text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && <div className="border-t border-slate-100 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
};
