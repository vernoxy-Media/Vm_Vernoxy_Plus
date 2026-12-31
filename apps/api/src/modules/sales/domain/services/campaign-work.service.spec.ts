import { normalizeCampaignType } from './campaign.service';
import { allowedMeetingActions, isWebLink, validateFollowUp, validateMeeting, validateMeetingUpdate } from './campaign-work.service';

const NOW = new Date('2026-12-30T10:00:00.000Z');
const LATER = new Date('2026-12-31T10:00:00.000Z');
const PAST = new Date('2026-12-29T10:00:00.000Z');
const fields = (errs: { field: string }[]) => errs.map((e) => e.field).sort();

describe('campaign channels', () => {
  it('keeps the channels in one order, without repeats', () => {
    expect(normalizeCampaignType('Email + Calling + email')).toBe('Calling + Email');
    expect(normalizeCampaignType('whatsapp')).toBe('WhatsApp');
    expect(normalizeCampaignType('WhatsApp+Email+Meeting+Calling')).toBe('Calling + Meeting + Email + WhatsApp');
  });
  it('refuses nothing and unknown channels', () => {
    for (const bad of [null, undefined, '', ' + ', 'SMS', 'Calling + SMS']) expect(normalizeCampaignType(bad)).toBeNull();
  });
});

describe('meetings', () => {
  const good = { title: 'ERP demo', meeting_type: 'Online', meeting_at: LATER, meeting_link: 'https://meet.example.com/a' };

  it('accepts a complete meeting; an online one may have no link yet', () => {
    expect(validateMeeting(good, NOW)).toEqual([]);
    expect(validateMeeting({ ...good, meeting_link: null }, NOW)).toEqual([]);
  });
  it('needs a title, a type and a date that is not in the past', () => {
    expect(fields(validateMeeting({}, NOW))).toEqual(['meeting_at', 'meeting_type', 'title']);
    expect(fields(validateMeeting({ ...good, meeting_at: PAST }, NOW))).toEqual(['meeting_at']);
    expect(fields(validateMeeting({ ...good, meeting_at: new Date('x') }, NOW))).toEqual(['meeting_at']);
  });
  it('needs a place when it is offline', () => {
    expect(fields(validateMeeting({ ...good, meeting_type: 'Offline' }, NOW))).toEqual(['location']);
  });
  it('takes only web links', () => {
    expect(isWebLink('javascript:alert(1)')).toBe(false);
    expect(fields(validateMeeting({ ...good, meeting_link: 'javascript:alert(1)' }, NOW))).toEqual(['meeting_link']);
    expect(fields(validateMeeting({ ...good, meeting_link: 'meet.example.com' }, NOW))).toEqual(['meeting_link']);
  });
  it('is final once completed or cancelled, and can be moved after a no show', () => {
    expect(allowedMeetingActions('Scheduled')).toContain('complete');
    expect(allowedMeetingActions('Completed')).toEqual([]);
    expect(allowedMeetingActions('Cancelled')).toEqual([]);
    expect(allowedMeetingActions('No Show')).toEqual(['reschedule']);
  });
  it('asks for the outcome, the reason or the new date', () => {
    expect(fields(validateMeetingUpdate({ action: 'complete' }, NOW))).toEqual(['outcome']);
    expect(fields(validateMeetingUpdate({ action: 'cancel' }, NOW))).toEqual(['remarks']);
    expect(fields(validateMeetingUpdate({ action: 'reschedule', meeting_at: PAST }, NOW))).toEqual(['meeting_at']);
    expect(validateMeetingUpdate({ action: 'no_show' }, NOW)).toEqual([]);
  });
});

describe('follow-ups', () => {
  it('needs a coming date to schedule and nothing to complete', () => {
    expect(fields(validateFollowUp({ action: 'schedule' }, NOW))).toEqual(['follow_up_on']);
    expect(validateFollowUp({ action: 'schedule', follow_up_on: LATER }, NOW)).toEqual([]);
    expect(validateFollowUp({ action: 'complete' }, NOW)).toEqual([]);
  });
});
