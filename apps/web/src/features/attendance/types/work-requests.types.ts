import type { ApprovalFlow } from './attendance.types';

export type RequestKind = 'wfh' | 'remote' | 'on_duty' | 'partial_day' | 'overtime';
export type DayPart = 'FULL_DAY' | 'FIRST_HALF' | 'SECOND_HALF';
export type PartialKind = 'late_arrival' | 'early_leaving' | 'time_off';
export type RequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type GeofenceMode = 'off' | 'flag' | 'block';

export interface AttendanceRules {
  approval_flow: ApprovalFlow;
  /** 0 = no limit */
  past_days_limit: number;
  wfh: { enabled: boolean; needs_approval: boolean; monthly_limit: number };
  remote: { enabled: boolean; needs_approval: boolean; monthly_limit: number };
  on_duty: { enabled: boolean; monthly_limit: number };
  partial_day: { enabled: boolean; monthly_limit: number; max_minutes: number };
  overtime: { enabled: boolean; min_minutes: number };
  penalty: { enabled: boolean; free_lates: number; every: number; days: 0.5 | 1; affects_pay: boolean };
  geofence: GeofenceMode;
  reminders: { clock_in: boolean; clock_in_after: number; clock_out: boolean; clock_out_after: number; approvals: boolean };
}

export interface RequestPolicy {
  rules: AttendanceRules;
  /** Days (partial day: times) used in the month */
  used: Record<RequestKind, number>;
  /** Where I am approved to work from today; null = the office */
  today_place: RequestKind | null;
  earliest_date: string | null;
  needs_location: boolean;
}

export interface WorkRequestStep {
  level: number;
  level_name: string;
  approver_name: string | null;
  action: 'pending' | 'approved' | 'rejected' | 'cancelled';
  comment: string | null;
  action_at: string | null;
}

export interface WorkRequest {
  request_id: number;
  request_no: string;
  emp_id: number;
  employee_name: string;
  employee_code: string | null;
  department: string | null;
  kind: RequestKind;
  from_date: string;
  to_date: string;
  day_part: DayPart;
  partial_kind: PartialKind | null;
  start_time: string | null;
  minutes: number | null;
  place: string | null;
  reason: string;
  status: RequestStatus;
  decision_note: string | null;
  created_at: string;
  steps: WorkRequestStep[];
  pending_with: string | null;
  can_decide: boolean;
  can_cancel: boolean;
}

export interface NewWorkRequest {
  emp_id?: number;
  kind: RequestKind;
  from_date: string;
  to_date?: string;
  day_part?: DayPart;
  partial_kind?: PartialKind;
  start_time?: string;
  minutes?: number;
  place?: string;
  reason: string;
}

export interface OvertimeDay {
  date: string;
  worked_minutes: number;
  overtime_minutes: number;
  request_status: RequestStatus | null;
}

export interface RosterCell {
  date: string;
  shift_id: number | null;
  shift_name: string;
  start: string | null;
  end: string | null;
  is_off: boolean;
  rostered: boolean;
  holiday: string | null;
  leave: string | null;
}
export interface RosterRow {
  emp_id: number;
  name: string;
  employee_code: string | null;
  department: string | null;
  days: RosterCell[];
}
export interface RosterShift {
  shift_id: number;
  shift_name: string;
  start_time: string;
  end_time: string;
  is_default: boolean;
}
export interface Roster {
  from: string;
  to: string;
  rows: RosterRow[];
  dates: string[];
  shifts: RosterShift[];
}

export interface DaySnapshot {
  check_in: string | null;
  check_out: string | null;
  mode: string | null;
  status: string | null;
  worked_minutes: number;
  break_minutes: number;
  breaks: Array<{ start: string; end: string | null; type: string | null; reason?: string | null }>;
}
export interface DayForEdit {
  day: DaySnapshot | null;
  shift: { name: string; start: string; end: string };
  full_day_minutes: number;
  half_day_minutes: number;
  grace_minutes: number;
  is_off: boolean;
  holiday: string | null;
  /** Why the day cannot be changed */
  blocked: string | null;
  edits: Array<{ edit_id: number; reason: string; before_day: DaySnapshot | null; after_day: DaySnapshot | null; created_at: string; edited_by: string | null }>;
}
export interface DayEdit {
  check_in: string | null;
  check_out: string | null;
  breaks: Array<{ start: string; end: string; type: string | null }>;
  mode: string;
  reason: string;
}

export interface PenaltyRow {
  penalty_id: number;
  emp_id: number;
  name: string;
  employee_code: string | null;
  department: string | null;
  work_date: string;
  late_minutes: number;
  days: number;
  affects_pay: boolean;
  status: 'active' | 'waived';
  waive_reason: string | null;
  waived_by_name: string | null;
}

export interface Office {
  location_id: number;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  radius_m: number;
  is_active: boolean;
}

export interface Device {
  device_id: number;
  name: string;
  location_id: number | null;
  location_name: string | null;
  key_hint: string;
  is_active: boolean;
  last_seen_at: string | null;
  punches_today: number;
}
export interface DevicePunch {
  punch_id: number;
  device_code: string;
  punched_at: string;
  status: string;
  note: string | null;
  employee_name: string | null;
  device_name: string | null;
}
export interface DeviceCode {
  emp_id: number;
  name: string;
  employee_code: string | null;
  device_code: string | null;
}
export interface ImportResult {
  received: number;
  duplicates: number;
  applied: number;
  kept: number;
  invalid: number;
  unmatched: string[];
}
