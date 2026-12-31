import { FieldError } from '../errors/sales.errors';

/** What the activity history of a campaign can hold. */
export const ACTIVITY_TYPES = ['Call', 'Email', 'WhatsApp', 'Meeting', 'Follow-up', 'Status', 'Assignment'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const MEETING_TYPES = ['Online', 'Offline'] as const;
export const MEETING_STATUSES = ['Scheduled', 'Rescheduled', 'Completed', 'Cancelled', 'No Show'] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];

export const MEETING_ACTIONS = ['reschedule', 'complete', 'cancel', 'no_show'] as const;
export type MeetingAction = (typeof MEETING_ACTIONS)[number];

const REQUIRED = 'Please fill this field.';
const TEXT_MAX = 5000;
const FUTURE_TOLERANCE_MS = 2 * 60 * 1000;

const inPast = (d: Date, now: Date) => d.getTime() < now.getTime() - FUTURE_TOLERANCE_MS;

function futureDate(field: string, d: Date | null | undefined, now: Date, what: string): FieldError[] {
  if (!d) return [{ field, message: REQUIRED }];
  if (Number.isNaN(d.getTime())) return [{ field, message: 'Enter a valid date and time.' }];
  return inPast(d, now) ? [{ field, message: `${what} cannot be in the past.` }] : [];
}

function tooLong(field: string, v: string | null | undefined, max: number): FieldError[] {
  return v && v.length > max ? [{ field, message: `Please keep it under ${max} characters.` }] : [];
}

/** Only web addresses: a "javascript:" link would run when a colleague clicks it. */
export function isWebLink(v: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(v).protocol);
  } catch {
    return false;
  }
}

export interface MeetingInput {
  title?: string | null;
  meeting_type?: string | null;
  meeting_at?: Date | null;
  location?: string | null;
  meeting_link?: string | null;
  description?: string | null;
  remarks?: string | null;
}

export function validateMeeting(i: MeetingInput, now: Date): FieldError[] {
  const errors: FieldError[] = [];
  if (!i.title?.trim()) errors.push({ field: 'title', message: REQUIRED });
  if (!(MEETING_TYPES as readonly string[]).includes(i.meeting_type ?? '')) errors.push({ field: 'meeting_type', message: 'Choose Online or Offline.' });
  if (i.meeting_type === 'Offline' && !i.location?.trim()) errors.push({ field: 'location', message: 'Enter where the meeting is.' });
  if (i.meeting_link?.trim() && !isWebLink(i.meeting_link.trim())) errors.push({ field: 'meeting_link', message: 'Enter a full link that starts with https://' });
  return [
    ...errors,
    ...futureDate('meeting_at', i.meeting_at, now, 'The meeting'),
    ...tooLong('title', i.title, 200),
    ...tooLong('location', i.location, 300),
    ...tooLong('meeting_link', i.meeting_link, 1000),
    ...tooLong('description', i.description, TEXT_MAX),
    ...tooLong('remarks', i.remarks, TEXT_MAX),
  ];
}

/** Completed and Cancelled are final. A meeting nobody came to can still be moved to a new date. */
export function allowedMeetingActions(status: string): MeetingAction[] {
  if (status === 'Scheduled' || status === 'Rescheduled') return ['reschedule', 'complete', 'cancel', 'no_show'];
  return status === 'No Show' ? ['reschedule'] : [];
}

export const MEETING_STATUS_AFTER: Record<MeetingAction, MeetingStatus> = {
  reschedule: 'Rescheduled',
  complete: 'Completed',
  cancel: 'Cancelled',
  no_show: 'No Show',
};

export interface MeetingUpdateInput {
  action: MeetingAction;
  meeting_at?: Date | null;
  outcome?: string | null;
  remarks?: string | null;
}

export function validateMeetingUpdate(i: MeetingUpdateInput, now: Date): FieldError[] {
  const errors: FieldError[] = [...tooLong('remarks', i.remarks, TEXT_MAX), ...tooLong('outcome', i.outcome, TEXT_MAX)];
  if (i.action === 'reschedule') errors.push(...futureDate('meeting_at', i.meeting_at, now, 'The new date'));
  if (i.action === 'complete' && !i.outcome?.trim()) errors.push({ field: 'outcome', message: 'Write what came out of the meeting.' });
  if (i.action === 'cancel' && !i.remarks?.trim()) errors.push({ field: 'remarks', message: 'Write why the meeting is cancelled.' });
  return errors;
}

export function validateFollowUp(i: { action: 'schedule' | 'complete'; follow_up_on?: Date | null; note?: string | null }, now: Date): FieldError[] {
  const errors = tooLong('note', i.note, TEXT_MAX);
  if (i.action === 'schedule') errors.push(...futureDate('follow_up_on', i.follow_up_on, now, 'The follow-up'));
  return errors;
}
