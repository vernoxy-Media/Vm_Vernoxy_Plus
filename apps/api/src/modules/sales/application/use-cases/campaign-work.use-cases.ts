import { ConflictSalesError, FieldValidationError, ForbiddenSalesError, NotFoundSalesError } from '../../domain/errors/sales.errors';
import {
  allowedMeetingActions,
  MEETING_STATUS_AFTER,
  MeetingInput,
  MeetingUpdateInput,
  validateFollowUp,
  validateMeeting,
  validateMeetingUpdate,
} from '../../domain/services/campaign-work.service';
import { SalesActor } from '../ports/sales-access-policy.port';
import { CalendarFollowUpEvent, SalesCalendarPort } from '../ports/sales-calendar.port';
import { CampaignCompanyContext, SalesCampaignRepositoryPort } from '../ports/sales-campaign.repository.port';
import { MeetingContext, SalesCampaignWorkRepositoryPort } from '../ports/sales-campaign-work.repository.port';
import { canManageCampaign } from './campaign-access';

export interface ScheduleMeetingInput extends MeetingInput {
  contact_id?: number | null;
  assigned_to?: number;
}

const clean = (v: string | null | undefined) => v?.trim() || null;
const page = (p?: number) => Math.max(1, p ?? 1);
const size = (l?: number) => Math.min(100, Math.max(1, l ?? 20));
const when = (d: Date) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(d);
const withNote = (text: string, note: string | null) => (note ? `${text}. ${note}` : text);

/** The daily work on the companies of a campaign: the company panel, meetings, follow-ups and the activity history. */
export class CampaignWorkUseCases {
  constructor(
    private readonly campaigns: SalesCampaignRepositoryPort,
    private readonly work: SalesCampaignWorkRepositoryPort,
    private readonly calendar: SalesCalendarPort,
  ) {}

  // ------------------------------------------------------------ guards ----

  /** The company in the campaign, when this person manages the campaign or has the company assigned. */
  private async mustOpen(campaignId: number, campaignCompanyId: number, actor: SalesActor): Promise<CampaignCompanyContext & { manages: boolean }> {
    const ctx = await this.campaigns.getCampaignCompany(campaignId, campaignCompanyId);
    if (!ctx) throw new NotFoundSalesError('This company is not in the campaign.', 'CAMPAIGN_COMPANY_NOT_FOUND');
    const manages = canManageCampaign(actor, ctx.manager_emp_id);
    if (!manages && ctx.campaign_status === 'Draft') throw new NotFoundSalesError('This campaign was not found.', 'CAMPAIGN_NOT_FOUND');
    if (!manages && ctx.assigned_to !== actor.emp_id) throw new ForbiddenSalesError('This company is assigned to someone else.');
    return { ...ctx, manages };
  }

  private mustBeActive(ctx: CampaignCompanyContext, what: string) {
    if (ctx.campaign_status !== 'Active') {
      throw new ConflictSalesError(`This campaign is ${ctx.campaign_status.toLowerCase()}, so ${what} now.`, 'CAMPAIGN_NOT_ACTIVE');
    }
  }

  /** Whoever manages the campaign sees all of it; an employee sees the companies assigned to them. */
  private async campaignView(campaignId: number, actor: SalesActor): Promise<{ manages: boolean }> {
    const c = await this.campaigns.getCampaign(campaignId);
    if (!c) throw new NotFoundSalesError('This campaign was not found.', 'CAMPAIGN_NOT_FOUND');
    if (canManageCampaign(actor, c.manager_emp_id)) return { manages: true };
    const mine = c.status === 'Draft' ? [] : await this.campaigns.employeeStats({ campaign_id: campaignId, emp_id: actor.emp_id });
    if (mine.length === 0) throw new NotFoundSalesError('This campaign was not found.', 'CAMPAIGN_NOT_FOUND');
    return { manages: false };
  }

  // ----------------------------------------------------- company panel ----

  async company(campaignId: number, campaignCompanyId: number, actor: SalesActor) {
    const ctx = await this.mustOpen(campaignId, campaignCompanyId, actor);
    const [company, profile, contacts, meetings, activities, other] = await Promise.all([
      this.campaigns.getCampaignCompanyRow(campaignId, campaignCompanyId),
      this.work.companyProfile(ctx.company_id),
      this.work.companyContacts(ctx.company_id),
      this.work.listMeetings({ campaign_id: campaignId, campaign_company_id: campaignCompanyId }, 1, 50),
      this.work.listActivities({ campaign_id: campaignId, campaign_company_id: campaignCompanyId }, 1, 100),
      this.work.otherInteractions(ctx.company_id, campaignId),
    ]);
    return {
      company,
      profile,
      contacts,
      meetings: meetings.items.map((m) => ({ ...m, actions: allowedMeetingActions(m.status) })),
      activities: activities.items,
      other_interactions: other,
      campaign: { campaign_id: ctx.campaign_id, name: ctx.campaign_name, status: ctx.campaign_status },
      can_manage: ctx.manages,
    };
  }

  async activity(campaignId: number, q: { type?: string; emp_id?: number; q?: string; page?: number; limit?: number }, actor: SalesActor) {
    const { manages } = await this.campaignView(campaignId, actor);
    const p = page(q.page);
    const l = size(q.limit);
    const res = await this.work.listActivities(
      { campaign_id: campaignId, type: q.type, emp_id: q.emp_id, q: q.q, assigned_to: manages ? undefined : actor.emp_id }, p, l);
    return { ...res, page: p, limit: l };
  }

  // ---------------------------------------------------------- meetings ----

  async meetings(campaignId: number, q: { status?: string; q?: string; page?: number; limit?: number }, actor: SalesActor) {
    const { manages } = await this.campaignView(campaignId, actor);
    const p = page(q.page);
    const l = size(q.limit);
    const res = await this.work.listMeetings({ campaign_id: campaignId, status: q.status, q: q.q, emp_id: manages ? undefined : actor.emp_id }, p, l);
    return { items: res.items.map((m) => ({ ...m, actions: allowedMeetingActions(m.status) })), total: res.total, page: p, limit: l };
  }

  async scheduleMeeting(campaignId: number, campaignCompanyId: number, body: ScheduleMeetingInput, actor: SalesActor, now = new Date()) {
    const ctx = await this.mustOpen(campaignId, campaignCompanyId, actor);
    this.mustBeActive(ctx, 'meetings cannot be scheduled');
    const errors = validateMeeting(body, now);

    let contactName = ctx.contact_person;
    if (body.contact_id) {
      const contact = (await this.work.companyContacts(ctx.company_id)).find((c) => c.person_id === body.contact_id);
      if (contact) contactName = contact.name;
      else errors.push({ field: 'contact_id', message: 'Choose a contact who works at this company.' });
    }
    // Only a manager can give the meeting to someone else.
    const assignee = ctx.manages ? body.assigned_to ?? ctx.assigned_to ?? actor.emp_id : actor.emp_id;
    if (ctx.manages && body.assigned_to !== undefined && body.assigned_to !== ctx.assigned_to && body.assigned_to !== actor.emp_id && !(await this.campaigns.isEligibleEmployee(assignee))) {
      errors.push({ field: 'assigned_to', message: 'Choose an active Sales employee.' });
    }
    if (errors.length) throw new FieldValidationError(errors);

    const title = body.title!.trim();
    const id = await this.work.createMeeting({
      campaign_company_id: campaignCompanyId,
      campaign_id: campaignId,
      company_id: ctx.company_id,
      contact_id: body.contact_id ?? null,
      contact_name: contactName,
      title,
      meeting_type: body.meeting_type!,
      meeting_at: body.meeting_at!,
      location: clean(body.location),
      meeting_link: clean(body.meeting_link),
      assigned_to: assignee,
      description: clean(body.description),
      remarks: clean(body.remarks),
      actor_emp_id: actor.emp_id,
      activity: `${title} on ${when(body.meeting_at!)}`,
    });
    const saved = (await this.work.getMeeting(campaignId, id))!;
    await this.syncCalendar(saved, actor);
    return this.meetingView(saved);
  }

  /** Works on a paused or completed campaign too: a meeting that was agreed still has to be closed. */
  async updateMeeting(campaignId: number, meetingId: number, body: MeetingUpdateInput, actor: SalesActor, now = new Date()) {
    const m = await this.work.getMeeting(campaignId, meetingId);
    if (!m) throw new NotFoundSalesError('This meeting was not found.', 'MEETING_NOT_FOUND');
    if (!canManageCampaign(actor, m.manager_emp_id) && m.assigned_to !== actor.emp_id && m.company_assigned_to !== actor.emp_id) {
      throw new ForbiddenSalesError('This meeting is assigned to someone else.');
    }
    if (!allowedMeetingActions(m.status).includes(body.action)) {
      throw new ConflictSalesError(`This meeting is ${m.status.toLowerCase()}, so this cannot be done any more.`, 'MEETING_CLOSED');
    }
    const errors = validateMeetingUpdate(body, now);
    if (errors.length) throw new FieldValidationError(errors);

    const status = MEETING_STATUS_AFTER[body.action];
    const remarks = clean(body.remarks);
    const outcome = body.action === 'complete' ? clean(body.outcome) : null;
    const text =
      body.action === 'reschedule' ? `${m.title} moved to ${when(body.meeting_at!)}`
        : body.action === 'complete' ? `${m.title}: ${outcome}`
          : body.action === 'cancel' ? `${m.title} cancelled` : `${m.title}: nobody came`;
    const ok = await this.work.updateMeeting({
      meeting_id: meetingId,
      expected_status: m.status,
      status,
      meeting_at: body.action === 'reschedule' ? body.meeting_at! : undefined,
      outcome: outcome ?? undefined,
      remarks: remarks ?? undefined,
      actor_emp_id: actor.emp_id,
      activity: withNote(text, remarks),
    });
    if (!ok) throw new ConflictSalesError('Somebody changed this meeting just now. Refresh and try again.', 'MEETING_CHANGED');
    const saved = (await this.work.getMeeting(campaignId, meetingId))!;
    await this.syncCalendar(saved, actor);
    return this.meetingView(saved);
  }

  private meetingView({ manager_emp_id: _m, company_assigned_to: _c, calendar_event_id: _e, ...m }: MeetingContext) {
    return { ...m, actions: allowedMeetingActions(m.status) };
  }

  /** An open meeting shows in the Calendar of the person it is assigned to. The meeting itself is saved even when this fails. */
  private async syncCalendar(m: MeetingContext, actor: SalesActor) {
    const event: CalendarFollowUpEvent = {
      title: `${m.title} - ${m.company_name}`,
      description: [m.contact_name && `With ${m.contact_name}`, m.location, m.meeting_link, m.description].filter(Boolean).join('\n') || null,
      start: m.meeting_at,
      organizer_emp_id: m.assigned_to,
    };
    try {
      const open = m.status === 'Scheduled' || m.status === 'Rescheduled';
      if (open && m.calendar_event_id) await this.calendar.update(m.calendar_event_id, event, actor.emp_id);
      else if (open) await this.work.setMeetingCalendarEvent(m.meeting_id, await this.calendar.create(event));
      else if (m.calendar_event_id && m.status !== 'Completed') {
        await this.calendar.remove(m.calendar_event_id, actor.emp_id);
        await this.work.setMeetingCalendarEvent(m.meeting_id, null);
      }
    } catch {
      /* the calendar is a copy: the meeting is already saved */
    }
  }

  // -------------------------------------------------------- follow-ups ----

  async followUp(campaignId: number, campaignCompanyId: number, body: { action: 'schedule' | 'complete'; follow_up_on?: Date; note?: string }, actor: SalesActor, now = new Date()) {
    const ctx = await this.mustOpen(campaignId, campaignCompanyId, actor);
    this.mustBeActive(ctx, 'follow-ups cannot be changed');
    const errors = validateFollowUp(body, now);
    if (errors.length) throw new FieldValidationError(errors);
    const note = clean(body.note);
    if (body.action === 'complete' && !(await this.campaigns.getCampaignCompanyRow(campaignId, campaignCompanyId))?.next_follow_up_on) {
      throw new ConflictSalesError('There is no open follow-up for this company.', 'NO_FOLLOW_UP');
    }
    await this.work.setFollowUp({
      campaign_id: campaignId,
      campaign_company_id: campaignCompanyId,
      company_id: ctx.company_id,
      follow_up_on: body.action === 'schedule' ? body.follow_up_on! : null,
      description: withNote(body.action === 'schedule' ? `Follow-up on ${when(body.follow_up_on!)}` : 'Follow-up done', note),
      status: body.action === 'schedule' ? 'Scheduled' : 'Completed',
      actor_emp_id: actor.emp_id,
    });
    return { company: await this.campaigns.getCampaignCompanyRow(campaignId, campaignCompanyId) };
  }

  // ----------------------------------------------------------- my work ----

  /** What the signed-in person has to do now: follow-ups that are due and meetings still open. */
  async myWork(actor: SalesActor) {
    const [follow_ups, meetings] = await Promise.all([this.work.myDueFollowUps(actor.emp_id), this.work.myOpenMeetings(actor.emp_id)]);
    return { follow_ups, meetings: meetings.map((m) => ({ ...m, actions: allowedMeetingActions(m.status) })) };
  }
}
