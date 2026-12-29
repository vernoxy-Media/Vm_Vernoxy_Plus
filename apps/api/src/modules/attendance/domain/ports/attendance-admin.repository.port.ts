import type { AttendanceRules } from '../services/attendance-rules';

export interface RosterCell {
  date: string;
  shift_id: number | null;
  shift_name: string;
  start: string | null;
  end: string | null;
  is_off: boolean;
  /** Set in the roster; otherwise it is the usual shift */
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

export interface DayEditInput {
  empId: number;
  date: string;
  /** Minutes since midnight; null = the person was not at work, so the day is cleared */
  checkIn: number | null;
  checkOut: number | null;
  breaks: Array<{ start: number; end: number; type: string | null }>;
  mode: string | null;
  reason: string;
  by: number;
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

export interface OfficeRow {
  location_id: number;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  radius_m: number;
  is_active: boolean;
}
export type OfficeInput = Omit<OfficeRow, 'location_id'>;

export interface DeviceRow {
  device_id: number;
  name: string;
  location_id: number | null;
  location_name: string | null;
  key_hint: string;
  is_active: boolean;
  last_seen_at: string | null;
  punches_today: number;
}

export interface DevicePunchInput {
  code: string;
  at: Date;
}
export interface ImportResult {
  received: number;
  duplicates: number;
  applied: number;
  /** Saved, but the day was left alone (leave, locked payroll, corrected by hand) */
  kept: number;
  /** Nobody has this code yet */
  unmatched: string[];
}

export interface AttendanceAdminRepository {
  roster(q: { from: string; to: string; managerId?: number; departmentId?: number; search?: string }): Promise<RosterRow[]>;
  /** shiftId: a shift, 'off' for a week off, or 'usual' to take the roster away. Returns the number of days written. */
  saveRoster(empIds: number[], dates: string[], shiftId: number | 'off' | 'usual', by: number): Promise<number>;
  reportsTo(managerId: number, empIds: number[]): Promise<boolean>;

  dayForEdit(empId: number, date: string): Promise<unknown>;
  editDay(i: DayEditInput): Promise<void>;

  penalties(month: string, empId?: number): Promise<PenaltyRow[]>;
  runPenalties(month: string, rules: AttendanceRules): Promise<{ added: Array<{ emp_id: number; work_date: string; days: number }>; removed: number }>;
  waivePenalty(id: number, by: number, reason: string): Promise<PenaltyRow>;

  offices(): Promise<OfficeRow[]>;
  saveOffice(id: number | null, o: OfficeInput, by: number): Promise<OfficeRow>;
  removeOffice(id: number): Promise<void>;

  devices(): Promise<DeviceRow[]>;
  /** The key is returned once and never again */
  addDevice(name: string, locationId: number | null, by: number): Promise<{ device_id: number; key: string }>;
  newDeviceKey(id: number): Promise<{ device_id: number; key: string }>;
  updateDevice(id: number, d: { name?: string; location_id?: number | null; is_active?: boolean }): Promise<void>;
  removeDevice(id: number): Promise<void>;
  deviceByKey(key: string): Promise<number | null>;
  importPunches(deviceId: number | null, list: DevicePunchInput[]): Promise<ImportResult>;
  recentPunches(): Promise<unknown[]>;
  deviceCodes(): Promise<Array<{ emp_id: number; name: string; employee_code: string | null; device_code: string | null }>>;
  setDeviceCode(empId: number, code: string | null): Promise<number>;
}
