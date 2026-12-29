export type AttendanceState = 'not_started' | 'working' | 'on_break' | 'done';

export type SpecialStatus = 'on_leave' | 'holiday' | 'weekly_off' | null;

export type DayAttendanceStatus =
  | 'present'
  | 'half_day'
  | 'short_hours'
  | 'incomplete'
  | 'leave'
  | 'holiday'
  | 'weekly_off'
  | 'absent';

export type BreakOption = 'Tea Break' | 'Lunch Break' | 'Personal Break' | 'Other Break';

export interface TimelineEvent {
  id: string;
  type: 'punch_in' | 'break_start' | 'break_end' | 'punch_out';
  timestamp: string; // ISO string
  display_time: string; // e.g. "10:00 AM"
  label: string; // e.g. "Punch In at 10:00 AM"
  break_type?: string | null;
  reason?: string | null;
}

export interface TodayAttendanceData {
  date: string; // "YYYY-MM-DD"
  company_timezone: string; // e.g. "Asia/Kolkata"
  state: AttendanceState;
  special_status: SpecialStatus;
  special_status_reason?: string | null;
  punched_in_at: string | null; // ISO
  punched_out_at: string | null; // ISO
  worked_seconds: number;
  break_seconds: number;
  target_seconds: number; // default 28800 (8h)
  active_break_start: string | null; // ISO
  active_break_type?: string | null;
  active_break_reason?: string | null;
  server_now: string; // ISO
  timeline: TimelineEvent[];
  /** Approved leave today, from Leave Management. */
  leave_info?: {
    type_name: string;
    part: string;
    half?: string | null;
    request_no?: string | null;
    from_date?: string | null;
    to_date?: string | null;
    approved_by?: string | null;
    check_in_message?: string | null;
    check_in_allowed_from?: string | null;
  } | null;
  /** "Your leave for today is waiting for approval" */
  pending_leave_note?: string | null;
}

export interface AttendanceStatistics {
  today: {
    worked_hours: number;
    target_hours: number;
  };
  this_week: {
    worked_hours: number;
    target_hours: number;
  };
  this_month: {
    worked_hours: number;
    target_hours: number;
  };
  remaining: {
    worked_hours: number;
    target_hours: number;
  };
  overtime_hours?: number;
}

export interface MonthSummary {
  scheduled_days: number;
  /** Working days from the joining date up to today; the base for the % present */
  days_so_far?: number;
  present_days: number;
  total_working_seconds: number;
  total_break_seconds: number;
  leave_days: number;
  weekly_offs?: number;
  holidays?: number;
  absent_days: number;
  remaining_days: number;
}

export interface DayRecord {
  date: string; // "YYYY-MM-DD"
  day_of_week: string; // "Mon", "Tue"
  punch_in: string | null; // "10:00 AM"
  punch_out: string | null; // "07:00 PM"
  production_seconds: number;
  break_seconds: number;
  status: DayAttendanceStatus;
  status_label: string;
  holiday_name?: string | null;
  leave_type?: string | null;
  /** Breaks taken that day (ISO times), drawn as gaps in the attendance visual */
  breaks?: Array<{ started_at: string; ended_at: string | null; break_type?: string | null }>;
  /** Which half is on leave, when it is a half-day leave */
  leave_half?: 'FIRST_HALF' | 'SECOND_HALF' | null;
  /** Where the punch happened, when the clock-in captured a location */
  latitude?: number | null;
  longitude?: number | null;
  /** How far off the location can be, in metres: a laptop's WiFi/IP location is often 1 to 3 km, a phone's GPS about 10 to 50 m */
  location_accuracy_m?: number | null;
  /** 'half' when only the first or second half is approved leave. */
  leave_part?: 'full' | 'half' | null;
  /** 'Web' (office), 'Work From Home' or 'Remote' */
  check_in_mode?: string | null;
  /** The punches of this day were corrected by an approved request */
  is_regularized?: boolean;
  regularization_status?: 'pending' | 'approved' | 'rejected' | 'cancelled' | null;
  can_request_correction: boolean;
  is_today?: boolean;
  check_in_location?: string | null;
  check_out_location?: string | null;
  /** The shift of that very day: the roster can change it from day to day */
  shift?: DayShift | null;
  /** Minutes an approved partial day takes off the start and the end */
  excused_late?: number;
  excused_early?: number;
  /** Open and approved requests that cover the day */
  requests?: DayRequest[];
  penalty_days?: number | null;
  /** 'web', 'biometric', 'admin' … */
  source?: string | null;
  /** Clock-in compared to the offices */
  location_check?: 'inside' | 'outside' | 'unsure' | 'missing' | null;
  location_name?: string | null;
}

export interface DayShift {
  shift_id?: number | null;
  shift_name: string;
  start_time: string;
  end_time: string;
  late_arrival_grace_minutes: number;
  early_exit_grace_minutes: number;
  break_minutes?: number;
  full_day_hours?: number;
  half_day_hours?: number;
}

export interface DayRequest {
  request_id: number;
  request_no: string;
  kind: 'wfh' | 'remote' | 'on_duty' | 'partial_day' | 'overtime';
  status: 'pending' | 'approved';
  day_part: 'FULL_DAY' | 'FIRST_HALF' | 'SECOND_HALF';
  partial_kind: string | null;
  minutes: number | null;
}

export interface WeekShift {
  date: string;
  is_off: boolean;
  holiday: string | null;
  shift: DayShift;
}

export interface AttendanceDashboardResponse {
  today: TodayAttendanceData;
  statistics: AttendanceStatistics;
  month_summary: MonthSummary;
  records: DayRecord[];
  shift?: {
    shift_id?: number;
    shift_name: string;
    start_time: string;
    end_time: string;
    late_arrival_grace_minutes: number;
    early_exit_grace_minutes: number;
    full_day_hours?: number;
    half_day_hours?: number;
    break_minutes?: number;
  };
  /** Sunday to Saturday of this week */
  week_shifts?: WeekShift[];
  /** The next working day with other hours than today */
  next_shift?: { date: string; shift: DayShift } | null;
}

export interface DayDetailBreak {
  start: string;
  end: string | null;
  duration_seconds: number;
  break_type?: string | null;
  reason?: string | null;
}

export interface DayDetailResponse {
  date: string;
  status: DayAttendanceStatus;
  status_label: string;
  punched_in_at: string | null;
  punched_out_at: string | null;
  production_seconds: number;
  break_seconds: number;
  timeline: TimelineEvent[];
  breaks: DayDetailBreak[];
  leave_holiday_info?: string | null;
  can_request_correction: boolean;
  check_in_location?: string | null;
  check_out_location?: string | null;
}

export interface CorrectionRequestPayload {
  date: string;
  punch_in: string; // "HH:MM"
  punch_out: string; // "HH:MM"
  break_minutes: number;
  reason: string;
}

export type WeekStartDay = 'sunday' | 'monday';

export interface AttendanceHoliday {
  id: string;
  date: string;
  name: string;
  type?: string;
}

export interface WorkingHoursConfig {
  full_day_hours: number;
  half_day_hours: number;
  grace_minutes?: number;
  start_time?: string;
  end_time?: string;
}

export interface AttendanceShift {
  shift_id: number;
  shift_code: string;
  shift_name: string;
  shift_type: string;
  start_time: string; // e.g. "09:30"
  end_time: string; // e.g. "18:30"
  full_day_hours: number;
  half_day_hours: number;
  break_duration_minutes: number;
  break_type: string; // 'unpaid' | 'paid'
  late_arrival_grace_minutes: number;
  early_exit_grace_minutes: number;
  weekly_off_days: number[];
  is_default: boolean;
  is_active: boolean;
}

export interface AttendanceStatus {
  status_id: number;
  code: string;
  label: string;
  short_code: string;
  color: string;
  is_active: boolean;
  is_system: boolean;
  sort_order: number;
}

export interface AttendanceSettingsResponse {
  working_days: number[];
  holidays: AttendanceHoliday[];
  default_working_hours: WorkingHoursConfig;
  employee_working_hours: Record<string, WorkingHoursConfig>;
  shifts: AttendanceShift[];
  statuses: AttendanceStatus[];
  default_shift: AttendanceShift | null;
  employee_shifts: Record<string, number>;
  working_hours_grace_minutes?: number;
}

export interface AttendanceApprovalHistoryItem {
  approvalId: number;
  correctionId: number;
  level: number;
  levelName: string;
  approverId?: number | null;
  approverName?: string | null;
  action: 'pending' | 'approved' | 'rejected' | 'cancelled';
  comment?: string | null;
  actionDate?: string | null;
}

export interface AttendanceRegularization {
  correctionId: number;
  requestId: string;
  empId: number;
  attendanceId?: number | null;
  workDate: string;
  requestType: string;
  currentCheckInAt?: string | null;
  currentCheckOutAt?: string | null;
  requestedCheckInAt?: string | null;
  requestedCheckOutAt?: string | null;
  requestedBreakMinutes: number;
  reason: string;
  remarks?: string | null;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  decidedAt?: string | null;
  decidedBy?: number | null;
  rejectionReason?: string | null;
  employeeName?: string;
  employeeCode?: string;
  departmentName?: string;
  approvals?: AttendanceApprovalHistoryItem[];
  /** The person or team the request waits for */
  pendingWith?: string | null;
  /** Whether I may approve or reject it now */
  canDecide?: boolean;
  createdAt: string;
  updatedAt?: string | null;
}

export interface CreateRegularizationPayload {
  emp_id?: number;
  work_date: string;
  request_type: string;
  requested_check_in_at?: string | null;
  requested_check_out_at?: string | null;
  reason: string;
  remarks?: string;
  /** Proof: an image or a PDF */
  file?: File | null;
}

export type ApprovalFlow = 'manager_hr' | 'manager' | 'hr';

export interface RegularizationPolicy {
  /** 0 = no limit */
  monthly_limit: number;
  /** 0 = no limit */
  past_days_limit: number;
  approval_flow: ApprovalFlow;
  note_required: boolean;
  attachment_required: boolean;
}

export interface RegularizationPolicyInfo {
  policy: RegularizationPolicy;
  used: number;
  remaining: number | null;
  earliest_date: string | null;
}

export interface BulkApproveResult {
  successCount: number;
  failedCount: number;
  failed: Array<{ id: number; reason: string }>;
}

export type TeamMemberState = 'working' | 'on_break' | 'done' | 'not_in' | 'on_leave' | 'weekly_off' | 'holiday';

export interface TeamMember {
  emp_id: number;
  name: string;
  employee_code: string | null;
  designation: string | null;
  state: TeamMemberState;
  check_in_at: string | null;
  check_out_at: string | null;
  check_in_mode: string | null;
  late_minutes: number;
  worked_minutes: number;
  leave_type: string | null;
  leave_part: string | null;
}

export type StatsPeriod = 'week' | 'last_week' | 'month' | 'last_30';

export interface TeamStats {
  avg_minutes: number;
  on_time_pct: number | null;
}

export interface MyTeam {
  date: string;
  members: TeamMember[];
  summary: { total: number; in: number; not_in: number; on_leave: number; late: number; remote: number };
  stats: TeamStats;
  period_stats?: Record<StatsPeriod, TeamStats>;
  pending_approvals: number;
  pending_regularizations?: number;
  pending_requests?: number;
}

export interface RegularizationFilterParams {
  tab?: string;
  status?: string;
  department_id?: number;
  request_type?: string;
  from_date?: string;
  to_date?: string;
  search?: string;
  scope?: string;
  /** Administrators only: one employee's requests */
  emp_id?: number;
}


