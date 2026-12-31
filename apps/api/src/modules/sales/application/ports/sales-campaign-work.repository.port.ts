import { ActivityType, MeetingStatus } from '../../domain/services/campaign-work.service';

export interface CampaignContact {
  person_id: number;
  name: string;
  designation: string | null;
  mobile: string | null;
  email: string | null;
  is_primary: boolean;
}

export interface CampaignCompanyProfile {
  email: string | null;
  website: string | null;
  industry: string | null;
  address: string | null;
  lead_status: string;
}

/** One line of the activity history. */
export interface ActivityRow {
  key: string;
  type: ActivityType;
  campaign_company_id: number | null;
  company_name: string | null;
  /** Empty for a reply of the customer; the name is then the contact. */
  emp_id: number | null;
  emp_name: string | null;
  description: string;
  status: string | null;
  at: Date;
}

/** An interaction with the company outside this campaign. */
export interface OtherInteractionRow {
  communication_id: number;
  type: string;
  at: Date;
  what_discussed: string;
  outcome: string | null;
  emp_name: string | null;
  campaign_name: string | null;
}

export interface MeetingRow {
  meeting_id: number;
  campaign_id: number;
  campaign_name: string;
  campaign_company_id: number;
  company_id: number;
  company_name: string;
  contact_id: number | null;
  contact_name: string | null;
  title: string;
  meeting_type: string;
  meeting_at: Date;
  location: string | null;
  meeting_link: string | null;
  assigned_to: number;
  assigned_to_name: string | null;
  description: string | null;
  remarks: string | null;
  outcome: string | null;
  status: MeetingStatus;
  created_by: number | null;
  created_at: Date;
}

export interface MeetingContext extends MeetingRow {
  manager_emp_id: number | null;
  /** The employee the company is assigned to now. */
  company_assigned_to: number | null;
  calendar_event_id: number | null;
}

export interface CreateMeetingData {
  campaign_company_id: number;
  campaign_id: number;
  company_id: number;
  contact_id: number | null;
  contact_name: string | null;
  title: string;
  meeting_type: string;
  meeting_at: Date;
  location: string | null;
  meeting_link: string | null;
  assigned_to: number;
  description: string | null;
  remarks: string | null;
  actor_emp_id: number;
  /** The line in the activity history. */
  activity: string;
}

export interface UpdateMeetingData {
  meeting_id: number;
  /** The change is refused when somebody else changed the meeting in between. */
  expected_status: string;
  status: MeetingStatus;
  meeting_at?: Date;
  outcome?: string;
  remarks?: string;
  actor_emp_id: number;
  activity: string;
}

export interface DueFollowUpRow {
  campaign_id: number;
  campaign_name: string;
  campaign_company_id: number;
  company_name: string;
  city: string | null;
  contact_person: string | null;
  mobile: string | null;
  follow_up_on: Date;
  last_outcome: string | null;
}

export interface SalesCampaignWorkRepositoryPort {
  companyProfile(companyId: number): Promise<CampaignCompanyProfile>;
  companyContacts(companyId: number): Promise<CampaignContact[]>;
  otherInteractions(companyId: number, campaignId: number): Promise<OtherInteractionRow[]>;

  /** Newest first. Calls come from the call list, everything else from the activity table. */
  listActivities(
    scope: { campaign_id: number; campaign_company_id?: number; assigned_to?: number; type?: string; emp_id?: number; q?: string },
    page: number,
    limit: number,
  ): Promise<{ items: ActivityRow[]; total: number }>;

  createMeeting(d: CreateMeetingData): Promise<number>;
  getMeeting(campaignId: number, meetingId: number): Promise<MeetingContext | null>;
  /** False when the meeting is no longer in `expected_status`. */
  updateMeeting(d: UpdateMeetingData): Promise<boolean>;
  setMeetingCalendarEvent(meetingId: number, eventId: number | null): Promise<void>;
  listMeetings(scope: { campaign_id: number; campaign_company_id?: number; emp_id?: number; status?: string; q?: string }, page: number, limit: number): Promise<{ items: MeetingRow[]; total: number }>;

  /** Sets (or, with null, clears) the next follow-up of a company in its campaign and writes it to the history. */
  setFollowUp(d: { campaign_id: number; campaign_company_id: number; company_id: number; follow_up_on: Date | null; description: string; status: string; actor_emp_id: number }): Promise<void>;

  myDueFollowUps(empId: number): Promise<DueFollowUpRow[]>;
  myOpenMeetings(empId: number): Promise<MeetingRow[]>;
}

export const SALES_CAMPAIGN_WORK_REPOSITORY_PORT_TOKEN = Symbol('SalesCampaignWorkRepositoryPort');
