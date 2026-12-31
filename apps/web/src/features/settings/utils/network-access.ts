import type { NetworkAccessEvent, NetworkAccessMode } from '../api/network-access.api';

export const MODE_LABELS: Record<NetworkAccessMode, string> = {
  off: 'Off',
  monitor: 'Record only',
  enforce: 'Block outside the office',
};

export function formatDateTime(value: string | Date): string {
  return new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** YYYY-MM-DD in the person's own time zone, as a date input wants it. */
export function toDateInput(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** A person who picks a date means "that day too", so access runs to the last second of it. */
export function endOfDay(dateInput: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateInput);
  if (!m) return null;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59);
  return toDateInput(date) === dateInput ? date : null;
}

/** The last day of a period that starts today: 1 day is today only. */
export function lastDayOf(days: number, today = new Date()): string {
  return toDateInput(new Date(today.getFullYear(), today.getMonth(), today.getDate() + days - 1));
}

export interface EventText {
  title: string;
  detail: string;
}

const list = (value: unknown) => (Array.isArray(value) && value.length ? value.join(', ') : 'none');
const change = (value: unknown) => value as { from: unknown; to: unknown } | undefined;

/** One line of the activity list in plain words. */
export function describeEvent(event: NetworkAccessEvent): EventText {
  const who = event.emp_name ?? 'Unknown employee';
  const actor = event.actor_name ?? 'An Admin';
  const from = event.ip_address ? `IP ${event.ip_address}` : 'IP address not known';

  switch (event.event_type) {
    case 'blocked':
      return { title: `${who} was blocked outside the office`, detail: from };
    case 'would_block':
      return { title: `${who} used the app outside the office`, detail: `${from} · Not blocked, recorded only` };
    case 'remote_granted': {
      const until = typeof event.details.until === 'string' ? `Until ${formatDateTime(event.details.until)}` : '';
      const reason = typeof event.details.reason === 'string' ? event.details.reason : '';
      return { title: `${actor} allowed ${who} to work from anywhere`, detail: [until, reason].filter(Boolean).join(' · ') };
    }
    case 'remote_revoked':
      return { title: `${actor} ended work from home access for ${who}`, detail: '' };
    case 'settings_changed': {
      const parts: string[] = [];
      const mode = change(event.details.mode);
      if (mode) parts.push(`Mode: ${MODE_LABELS[mode.from as NetworkAccessMode]} → ${MODE_LABELS[mode.to as NetworkAccessMode]}`);
      const networks = change(event.details.allowed_networks);
      if (networks) parts.push(`Office IPs: ${list(networks.from)} → ${list(networks.to)}`);
      const otp = change(event.details.admin_otp_outside);
      if (otp) parts.push(`Email code for Admins: ${otp.to ? 'on' : 'off'}`);
      return { title: `${actor} changed the settings`, detail: parts.join(' · ') };
    }
  }
}
