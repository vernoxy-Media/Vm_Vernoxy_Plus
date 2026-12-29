import type { AttendanceRules, OfficePoint, RequestKind } from '../services/attendance-rules';
import type { DayPart } from '../services/day-plan';
import type { NewWorkRequest, PartialKind } from '../services/work-request-rules';

export interface WorkRequestStep {
  level: number;
  level_name: string;
  approver_id: number | null;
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
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  decision_note: string | null;
  created_at: string;
  steps: WorkRequestStep[];
  pending_with: string | null;
}

export interface WorkRequestFilter {
  /** Whose requests: one person's own, or the ones a person approves (an administrator: everybody's) */
  empId?: number;
  approverId?: number;
  isAdmin?: boolean;
  status?: string;
  kind?: string;
  from?: string;
  to?: string;
  search?: string;
}

export interface OvertimeDay {
  date: string;
  worked_minutes: number;
  overtime_minutes: number;
  request_status: string | null;
}

export interface WorkRequestRepository {
  getRules(): Promise<AttendanceRules>;
  saveRules(rules: AttendanceRules, by: number): Promise<void>;
  list(filter: WorkRequestFilter): Promise<WorkRequest[]>;
  find(id: number): Promise<WorkRequest | null>;
  create(empId: number, by: number, r: NewWorkRequest): Promise<WorkRequest>;
  approve(id: number, by: number, isAdmin: boolean, comment: string | null): Promise<WorkRequest>;
  reject(id: number, by: number, isAdmin: boolean, comment: string): Promise<WorkRequest>;
  cancel(id: number, by: number): Promise<WorkRequest>;
  /** Days used in the month of that date, for each kind of request */
  usage(empId: number, date: string): Promise<Record<RequestKind, number>>;
  overtimeDays(empId: number, from: string, to: string): Promise<OvertimeDay[]>;
  /** The approved place of work for that day, or null for the office */
  approvedPlace(empId: number, date: string): Promise<RequestKind | null>;
  countWaiting(empId: number, isAdmin: boolean): Promise<number>;
  offices(): Promise<OfficePoint[]>;
  saveFence(empId: number, date: string, check: string | null, locationId: number | null): Promise<void>;
  /** Writes the days of approved on-duty requests that are over; returns how many */
  settleOnDuty(from: string, to: string, empId?: number): Promise<number>;
}
