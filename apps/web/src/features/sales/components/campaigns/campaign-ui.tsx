import React, { useEffect, useRef } from 'react';
import { ArrowRightLeft, CalendarCheck, CalendarClock, Flag, Mail, Phone, type LucideIcon } from 'lucide-react';
import { WhatsAppGlyph, WhatsAppIcon } from '@/shared/ui/WhatsAppIcon';
import { parseApiError } from '../../utils/error';
import { splitChannels, type ActivityType, type CallingStatus, type CampaignChannel } from '../../types/campaign.types';

// Fields and buttons are taller on phones, and their text is 16px there so the browser does not zoom in.
const control =
  'w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2.5 text-base text-[#172B4D] placeholder:text-[#6B778C] transition-colors hover:bg-[#EBECF0] focus:border-[color:var(--ac-400,#4C9AFF)] focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm';
export const inputCls = `${control} h-11 sm:h-9`;
export const textareaCls = `${control} py-2`;
export const labelCls = 'mb-1 block text-xs font-semibold text-[#5E6C84]';
const btn =
  'inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[3px] px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:h-8';
export const primaryBtn = `${btn} bg-[color:var(--ac-main,#0052CC)] text-white hover:bg-[color:var(--ac-hover,#0065FF)]`;
export const secondaryBtn = `${btn} bg-[rgba(9,30,66,0.06)] text-[#42526E] hover:bg-[rgba(9,30,66,0.12)]`;
export const linkCls = 'font-medium text-[color:var(--ac-main,#0052CC)] hover:underline';
export const cardCls = 'rounded-[3px] border border-[#DFE1E6] bg-white';
export const thCls = 'whitespace-nowrap border-b-2 border-[#DFE1E6] px-3 py-2 text-left text-xs font-semibold text-[#5E6C84]';
export const tdCls = 'px-3 py-2.5 text-sm text-[#42526E]';

const TONES = {
  grey: 'bg-[#DFE1E6] text-[#42526E]',
  blue: 'bg-[#DEEBFF] text-[#0747A6]',
  green: 'bg-[#E3FCEF] text-[#006644]',
  yellow: 'bg-[#FFF0B3] text-[#7A4A00]',
  red: 'bg-[#FFEBE6] text-[#BF2600]',
  purple: 'bg-[#EAE6FF] text-[#403294]',
} as const;
type Tone = keyof typeof TONES;

const STATUS_TONE: Record<string, Tone> = {
  // campaign
  Draft: 'grey', Active: 'green', Paused: 'yellow',
  // calling
  Pending: 'grey', Connected: 'blue', 'Not Received': 'red', Interested: 'green', 'Not Interested': 'grey',
  // meeting; "Completed" is shared with the campaign status
  Scheduled: 'blue', Rescheduled: 'yellow', Completed: 'green', Cancelled: 'grey', 'No Show': 'red',
  // email
  Sending: 'yellow', Sent: 'green', Failed: 'red', Bounced: 'red',
  // WhatsApp and its templates
  Delivered: 'green', Read: 'blue', Replied: 'purple', Approved: 'green', Rejected: 'red',
  // the other lines of the history
  'Not received': 'red', 'Not interested': 'grey', 'Call back later': 'yellow', 'Needs more information': 'blue', Assigned: 'blue', Reassigned: 'purple', Unassigned: 'grey',
};

/** The small coloured status label of Jira. */
export const Lozenge: React.FC<{ status: string; tone?: Tone }> = ({ status, tone }) => (
  <span className={`inline-flex max-w-full items-center rounded-[3px] px-1.5 py-0.5 text-[11px] font-bold uppercase leading-4 tracking-[0.02em] ${TONES[tone ?? STATUS_TONE[status] ?? 'grey']}`}>
    <span className="truncate">{status}</span>
  </span>
);
export const CampaignStatusPill: React.FC<{ status: string }> = ({ status }) => <Lozenge status={status} />;
export const CallingStatusPill: React.FC<{ status: CallingStatus }> = ({ status }) => <Lozenge status={status} />;

export const CHANNEL_ICON: Record<CampaignChannel, LucideIcon> = { Calling: Phone, Meeting: CalendarCheck, Email: Mail, WhatsApp: WhatsAppIcon };

export const ChannelIcons: React.FC<{ type: string; labels?: boolean }> = ({ type, labels = false }) => (
  <span className="inline-flex flex-wrap items-center gap-1.5">
    {splitChannels(type).map((c) => {
      const Icon = CHANNEL_ICON[c];
      return (
        <span key={c} title={c} className="inline-flex items-center gap-1 rounded-[3px] bg-[#F4F5F7] px-1.5 py-0.5 text-xs text-[#42526E]">
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          <span className={labels ? '' : 'sr-only'}>{c}</span>
        </span>
      );
    })}
  </span>
);

export const ACTIVITY_ICON: Record<ActivityType, { icon: LucideIcon; cls: string }> = {
  Call: { icon: Phone, cls: 'bg-[#DEEBFF] text-[#0747A6]' },
  Email: { icon: Mail, cls: 'bg-[#E6FCFF] text-[#006380]' },
  WhatsApp: { icon: WhatsAppGlyph, cls: 'bg-[#25D366] text-white' },
  Meeting: { icon: CalendarCheck, cls: 'bg-[#EAE6FF] text-[#403294]' },
  'Follow-up': { icon: CalendarClock, cls: 'bg-[#FFF0B3] text-[#7A4A00]' },
  Status: { icon: Flag, cls: 'bg-[#E3FCEF] text-[#006644]' },
  Assignment: { icon: ArrowRightLeft, cls: 'bg-[#DFE1E6] text-[#42526E]' },
};

export interface Stat {
  label: string;
  value: number | string;
  tone?: 'default' | 'good' | 'warn';
  hint?: string;
}

/** The numbers of a page in one compact block instead of a wall of cards. */
export const StatStrip: React.FC<{ label: string; items: Stat[]; cols: string; loading?: boolean }> = ({ label, items, cols, loading }) => (
  <section aria-label={label} className={`grid gap-px overflow-hidden rounded-[3px] border border-[#DFE1E6] bg-[#DFE1E6] ${cols}`}>
    {items.map((s) => (
      <div key={s.label} className="bg-white px-3 py-2.5" title={s.hint}>
        <p className={`text-xl font-semibold leading-6 ${s.tone === 'good' ? 'text-[#006644]' : s.tone === 'warn' ? 'text-[#974F0C]' : 'text-[#172B4D]'}`}>
          {loading ? '…' : typeof s.value === 'number' ? s.value.toLocaleString('en-IN') : s.value}
        </p>
        <p className="mt-0.5 text-xs text-[#5E6C84]">{s.label}</p>
      </div>
    ))}
  </section>
);

/** A thin progress bar: how many of the target are done. */
export const ProgressBar: React.FC<{ done: number; total: number; label?: string; className?: string }> = ({ done, total, label = 'Progress', className = '' }) => {
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full bg-[#DFE1E6] ${className}`} role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full ${pct >= 100 ? 'bg-[#36B37E]' : 'bg-[color:var(--ac-main,#0052CC)]'}`} style={{ width: `${pct}%` }} />
    </div>
  );
};

/** Underlined tabs, as on a Jira project. They scroll sideways on a narrow screen. */
export function Tabs<T extends string>({ label, tabs, value, onChange }: { label: string; tabs: { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  const active = useRef<HTMLButtonElement>(null);
  // Also when the page was opened from a link: the open tab is never outside the screen
  useEffect(() => {
    // In braces: newer browsers return a Promise here, and React would take it for a cleanup function
    active.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [value]);
  return (
    <div className="flex gap-1 overflow-x-auto border-b-2 border-[#DFE1E6] [scrollbar-width:none]" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button
          key={t.id}
          ref={value === t.id ? active : undefined}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={`h-11 shrink-0 cursor-pointer whitespace-nowrap border-b-2 px-2.5 text-sm font-medium transition-colors sm:h-9 ${
            value === t.id ? 'border-[color:var(--ac-main,#0052CC)] text-[color:var(--ac-main,#0052CC)]' : 'border-transparent text-[#42526E] hover:text-[#172B4D]'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export const FieldError: React.FC<{ message?: string }> = ({ message }) =>
  message ? <p role="alert" className="mt-1 text-xs font-medium text-[#BF2600]">{message}</p> : null;

export const Notice: React.FC<{ tone: 'ok' | 'error' | 'info'; children: React.ReactNode }> = ({ tone, children }) => (
  <div
    role={tone === 'error' ? 'alert' : 'status'}
    className={`rounded-[3px] px-3 py-2 text-sm ${tone === 'ok' ? 'bg-[#E3FCEF] text-[#006644]' : tone === 'error' ? 'bg-[#FFEBE6] text-[#BF2600]' : 'bg-[#FFFAE6] text-[#7A4A00]'}`}
  >
    {children}
  </div>
);

export const LoadError: React.FC<{ error: unknown; onRetry: () => void; children?: React.ReactNode }> = ({ error, onRetry, children }) => (
  <div className={`${cardCls} p-6 text-center`}>
    <p role="alert" className="text-sm text-[#BF2600]">{parseApiError(error).message}</p>
    <div className="mt-3 flex justify-center gap-2">
      <button type="button" className={secondaryBtn} onClick={onRetry}>Try again</button>
      {children}
    </div>
  </div>
);

const dateFmt = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true });

/** "2026-11-18" -> "18 Nov 2026" */
export function fmtDay(ymd: string | null | undefined): string {
  if (!ymd) return '-';
  const d = new Date(`${ymd}T00:00:00`);
  return Number.isNaN(d.getTime()) ? '-' : dateFmt.format(d);
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '-' : dateTimeFmt.format(d);
}

export function isDueByToday(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  return new Date(iso).getTime() <= end.getTime();
}

export function fmtDuration(seconds: number | null | undefined): string {
  if (!seconds) return '-';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m} min ${s} sec` : `${s} sec`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** A date as the value of a datetime-local field, in the person's own time. */
export const toLocalInput = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** The value of a datetime-local field as an ISO string; empty or broken stays undefined. */
export function localToIso(local: string): string | undefined {
  if (!local) return undefined;
  const d = new Date(local);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

/** The usual next step: tomorrow at 10:00. */
export function tomorrowMorning(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  return toLocalInput(d);
}
