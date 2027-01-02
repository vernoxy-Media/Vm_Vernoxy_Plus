import { customFetch, getAccessToken, restoreSession } from '@vernoxy-pulse/api-client';
import type {
  AttendanceDashboardResponse,
  DayDetailResponse,
  TodayAttendanceData,
  CorrectionRequestPayload,
  AttendanceSettingsResponse,
  AttendanceHoliday,
  WorkingHoursConfig,
  AttendanceShift,
  AttendanceStatus,
  AttendanceRegularization,
  CreateRegularizationPayload,
  RegularizationFilterParams,
  RegularizationPolicy,
  RegularizationPolicyInfo,
  BulkApproveResult,
  MyTeam,
} from '../types/attendance.types';
import { mapApiDashboardToUiModel, mapApiDayDetail } from '../utils/attendance-mappers';
import { updateMockPunchAction } from './attendance.mock';

const BASE_URL = '/api/v1/attendance';

export async function fetchAttendanceDashboard(month: string): Promise<AttendanceDashboardResponse> {
  return mapApiDashboardToUiModel(await customFetch<unknown>(`${BASE_URL}/me/dashboard?month=${month}`));
}

/** A month of another employee's attendance (their manager or an administrator). */
export async function fetchEmployeeAttendanceDashboard(empId: number, month: string): Promise<AttendanceDashboardResponse> {
  return mapApiDashboardToUiModel(await customFetch<unknown>(`${BASE_URL}/employees/${empId}/dashboard?month=${month}`));
}

export type WorkMode = 'office' | 'wfh' | 'remote';

export interface Place {
  latitude: number;
  longitude: number;
  accuracy: number;
}

/** Without a mode the server takes the approved place of the day (work from home, on duty …) or the office. */
export async function punchInAs(mode?: WorkMode, at?: Place | null): Promise<unknown> {
  return customFetch(`${BASE_URL}/check-in`, { method: 'POST', body: JSON.stringify({ mode, ...at }) });
}

/** Changes where today's work is done from, after the clock-in (signing in clocks a person in on its own). */
export async function setWorkMode(mode: WorkMode, at?: Place | null): Promise<{ check_in_mode: string }> {
  return customFetch(`${BASE_URL}/me/work-mode`, { method: 'PUT', body: JSON.stringify({ mode, ...at }) });
}

export async function fetchMyTeam(): Promise<MyTeam> {
  return customFetch<MyTeam>(`${BASE_URL}/my-team`);
}

export async function fetchRegularizationPolicy(date?: string): Promise<RegularizationPolicyInfo> {
  return customFetch<RegularizationPolicyInfo>(`${BASE_URL}/regularizations/policy${date ? `?date=${date}` : ''}`);
}

export async function saveRegularizationPolicy(policy: RegularizationPolicy): Promise<RegularizationPolicy> {
  return customFetch<RegularizationPolicy>(`${BASE_URL}/settings/regularization-policy`, { method: 'PUT', body: JSON.stringify(policy) });
}

export async function punchIn(): Promise<{ success: boolean; today: TodayAttendanceData; message?: string }> {
  try {
    const res = await customFetch<{ success: boolean; today: TodayAttendanceData; message?: string }>(
      `${BASE_URL}/me/punch-in`,
      { method: 'POST' }
    );
    return res;
  } catch (err: any) {
    if (err?.status === 409 && err?.today) {
      // 409 Conflict with server's today state
      const error: any = new Error(err.message || 'Already punched in');
      error.status = 409;
      error.today = err.today;
      throw error;
    }
    if (err?.status === 404 || err?.status === 501 || err?.message?.includes('404')) {
      return updateMockPunchAction('punch_in');
    }
    throw err;
  }
}

/** Carry on working after a clock-out today. The time since the clock-out is kept as a break. */
export async function resumeWork(): Promise<TodayAttendanceData> {
  const res = await customFetch<any>(`${BASE_URL}/me/resume`, { method: 'POST' });
  return (res as any)?.today ?? (res as any)?.data ?? res;
}

export async function punchOut(): Promise<{ success: boolean; today: TodayAttendanceData; message?: string }> {
  try {
    const res = await customFetch<{ success: boolean; today: TodayAttendanceData; message?: string }>(
      `${BASE_URL}/me/punch-out`,
      { method: 'POST' }
    );
    return res;
  } catch (err: any) {
    if (err?.status === 404 || err?.status === 501 || err?.message?.includes('404')) {
      return updateMockPunchAction('punch_out');
    }
    throw err;
  }
}

export async function startBreak(
  breakType?: string,
  reason?: string
): Promise<{ success: boolean; today: TodayAttendanceData; message?: string }> {
  try {
    const res = await customFetch<{ success: boolean; today: TodayAttendanceData; message?: string }>(
      `${BASE_URL}/break/start`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ break_type: breakType, reason }),
      }
    );
    return res;
  } catch (err: any) {
    if (err?.status === 404 || err?.status === 501 || err?.message?.includes('404')) {
      return updateMockPunchAction('break_start', breakType, reason);
    }
    throw err;
  }
}

export async function resumeFromBreak(): Promise<{ success: boolean; today: TodayAttendanceData; message?: string }> {
  try {
    const res = await customFetch<{ success: boolean; today: TodayAttendanceData; message?: string }>(
      `${BASE_URL}/me/resume`,
      { method: 'POST' }
    );
    return res;
  } catch (err: any) {
    if (err?.status === 404 || err?.status === 501 || err?.message?.includes('404')) {
      return updateMockPunchAction('break_end');
    }
    throw err;
  }
}

export async function fetchDayDetail(date: string): Promise<DayDetailResponse> {
  return mapApiDayDetail(await customFetch<unknown>(`${BASE_URL}/me/days/${date}`));
}

export async function submitCorrectionRequest(payload: CorrectionRequestPayload): Promise<{ success: boolean; message: string }> {
  try {
    const res = await customFetch<{ success: boolean; message: string }>(`${BASE_URL}/me/corrections`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res;
  } catch (err: any) {
    if (err?.status === 404 || err?.status === 501 || err?.message?.includes('404')) {
      return { success: true, message: 'Correction request submitted successfully for approval.' };
    }
    throw err;
  }
}

// ----------------------------------------------------
// ATTENDANCE SETTINGS API
// ----------------------------------------------------

export async function fetchAttendanceSettings(): Promise<AttendanceSettingsResponse> {
  return await customFetch<AttendanceSettingsResponse>(`${BASE_URL}/settings`);
}

export async function updateWorkingDays(working_days: number[]): Promise<AttendanceSettingsResponse> {
  return await customFetch<AttendanceSettingsResponse>(`${BASE_URL}/settings/working-days`, {
    method: 'PUT',
    body: JSON.stringify({ working_days }),
  });
}

export async function addHoliday(holiday: { date: string; name: string; type?: string }): Promise<AttendanceHoliday> {
  return await customFetch<AttendanceHoliday>(`${BASE_URL}/settings/holidays`, {
    method: 'POST',
    body: JSON.stringify(holiday),
  });
}

export async function deleteHoliday(id: string): Promise<{ success: boolean }> {
  return await customFetch<{ success: boolean }>(`${BASE_URL}/settings/holidays/${id}`, {
    method: 'DELETE',
  });
}

export async function updateDefaultWorkingHours(hours: WorkingHoursConfig): Promise<AttendanceSettingsResponse> {
  return await customFetch<AttendanceSettingsResponse>(`${BASE_URL}/settings/working-hours/default`, {
    method: 'PUT',
    body: JSON.stringify(hours),
  });
}

export async function updateEmployeeWorkingHours(
  empId: number,
  payload: {
    full_day_hours?: number;
    half_day_hours?: number;
    start_time?: string;
    end_time?: string;
    reset_to_default?: boolean;
  },
): Promise<AttendanceSettingsResponse> {
  return await customFetch<AttendanceSettingsResponse>(`${BASE_URL}/settings/working-hours/employee/${empId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

// ----------------------------------------------------
// ATTENDANCE SHIFTS API
// ----------------------------------------------------

export async function fetchShifts(): Promise<AttendanceShift[]> {
  return await customFetch<AttendanceShift[]>(`${BASE_URL}/settings/shifts`);
}

export async function createShift(payload: Partial<AttendanceShift>): Promise<AttendanceShift> {
  return await customFetch<AttendanceShift>(`${BASE_URL}/settings/shifts`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateShift(id: number, payload: Partial<AttendanceShift>): Promise<AttendanceShift> {
  return await customFetch<AttendanceShift>(`${BASE_URL}/settings/shifts/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function setDefaultShift(id: number): Promise<AttendanceShift> {
  return await customFetch<AttendanceShift>(`${BASE_URL}/settings/shifts/${id}/set-default`, {
    method: 'POST',
  });
}

export async function deleteShift(id: number): Promise<{ success: boolean }> {
  return await customFetch<{ success: boolean }>(`${BASE_URL}/settings/shifts/${id}`, {
    method: 'DELETE',
  });
}

// ----------------------------------------------------
// ATTENDANCE STATUSES API
// ----------------------------------------------------

export async function fetchStatuses(): Promise<AttendanceStatus[]> {
  return await customFetch<AttendanceStatus[]>(`${BASE_URL}/settings/statuses`);
}

export async function createStatus(payload: Partial<AttendanceStatus>): Promise<AttendanceStatus> {
  return await customFetch<AttendanceStatus>(`${BASE_URL}/settings/statuses`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateStatus(id: number, payload: Partial<AttendanceStatus>): Promise<AttendanceStatus> {
  return await customFetch<AttendanceStatus>(`${BASE_URL}/settings/statuses/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteStatus(id: number): Promise<{ success: boolean }> {
  return await customFetch<{ success: boolean }>(`${BASE_URL}/settings/statuses/${id}`, {
    method: 'DELETE',
  });
}

// ----------------------------------------------------
// EMPLOYEE SHIFT ASSIGNMENT API
// ----------------------------------------------------

export async function assignEmployeeShift(
  empId: number,
  shiftId: number | null,
): Promise<AttendanceSettingsResponse> {
  return await customFetch<AttendanceSettingsResponse>(`${BASE_URL}/settings/shifts/assignments/${empId}`, {
    method: 'PUT',
    body: JSON.stringify({ shift_id: shiftId }),
  });
}

// ----------------------------------------------------
// ATTENDANCE REGULARIZATION API
// ----------------------------------------------------

export async function fetchRegularizations(
  params: RegularizationFilterParams = {},
): Promise<AttendanceRegularization[]> {
  const query = new URLSearchParams();
  if (params.tab) query.append('tab', params.tab);
  if (params.status) query.append('status', params.status);
  if (params.department_id) query.append('department_id', String(params.department_id));
  if (params.request_type) query.append('request_type', params.request_type);
  if (params.from_date) query.append('from_date', params.from_date);
  if (params.to_date) query.append('to_date', params.to_date);
  if (params.search) query.append('search', params.search);
  if (params.scope) query.append('scope', params.scope);
  if (params.emp_id) query.append('emp_id', String(params.emp_id));

  const qs = query.toString();
  return await customFetch<AttendanceRegularization[]>(
    `${BASE_URL}/regularizations${qs ? `?${qs}` : ''}`
  );
}

export async function fetchRegularizationDetail(
  id: number,
): Promise<AttendanceRegularization> {
  return await customFetch<AttendanceRegularization>(`${BASE_URL}/regularizations/${id}`);
}

/** The proof as a file the browser can show. The download needs the sign-in token, which a plain link cannot carry. */
export async function fetchRegularizationProof(url: string): Promise<Blob> {
  const load = (token: string | null) =>
    fetch(url, { credentials: 'include', headers: { 'X-Requested-With': 'pulse-web', ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  let res = await load(getAccessToken());
  if (res.status === 401) res = await load(await restoreSession());
  if (!res.ok) throw new Error(res.status === 403 ? 'You may not open this file.' : 'The file could not be opened. Please try again.');
  return res.blob();
}

export async function createRegularizationRequest(
  payload: CreateRegularizationPayload,
): Promise<AttendanceRegularization> {
  const { file, ...fields } = payload;
  if (!file) {
    return await customFetch<AttendanceRegularization>(`${BASE_URL}/regularizations`, { method: 'POST', body: JSON.stringify(fields) });
  }
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v != null && v !== '') form.append(k, String(v));
  form.append('file', file);
  return await customFetch<AttendanceRegularization>(`${BASE_URL}/regularizations`, { method: 'POST', body: form });
}

export async function cancelRegularizationRequest(
  id: number,
): Promise<AttendanceRegularization> {
  return await customFetch<AttendanceRegularization>(`${BASE_URL}/regularizations/${id}/cancel`, {
    method: 'POST',
  });
}

export async function approveRegularizationRequest(
  id: number,
  comment?: string,
): Promise<AttendanceRegularization> {
  return await customFetch<AttendanceRegularization>(`${BASE_URL}/regularizations/${id}/approve`, {
    method: 'POST',
    body: JSON.stringify({ comment }),
  });
}

export async function rejectRegularizationRequest(
  id: number,
  comment: string,
): Promise<AttendanceRegularization> {
  return await customFetch<AttendanceRegularization>(`${BASE_URL}/regularizations/${id}/reject`, {
    method: 'POST',
    body: JSON.stringify({ comment }),
  });
}

export async function bulkApproveRegularizationRequests(
  ids: number[],
): Promise<BulkApproveResult> {
  return await customFetch<BulkApproveResult>(
    `${BASE_URL}/regularizations/bulk-approve`,
    {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }
  );
}

// ── Attendance Register (Admin) ──────────────────────

export interface AttendanceRegisterQuery {
  date?: string;
  departmentId?: number;
  shiftId?: number;
  status?: string;
  search?: string;
}

export interface AttendanceRegisterRecord {
  emp_id: number;
  employee_code: string;
  name: string;
  department: string;
  department_id: number;
  shift_id: number | null;
  shift_name: string;
  in_time: string;
  out_time: string;
  working_hours: string;
  production_minutes: number;
  status: string;
  is_late?: boolean;
  late_minutes?: number;
  date: string;
  attendance_id: number | null;
  check_in_mode?: string | null;
  source?: string | null;
  location_check?: string | null;
  location_name?: string | null;
  on_duty?: boolean;
  /** An administrator changed the punches */
  edited?: boolean;
  penalty_days?: number | null;
  /** Approved leave for half of this day */
  leave_half?: 'FIRST_HALF' | 'SECOND_HALF' | null;
  leave_type?: string | null;
}

export interface AttendanceRegisterResponse {
  date: string;
  formatted_date: string;
  summary: {
    total_employees: number;
    present_count: number;
    absent_count: number;
    on_leave_count: number;
    half_day_count: number;
    missing_punch_count: number;
  };
  records: AttendanceRegisterRecord[];
  departments: Array<{ id: number; name: string }>;
  shifts: Array<{ id: number; name: string }>;
  statuses?: string[];
}

export async function fetchAttendanceRegister(
  params: AttendanceRegisterQuery,
): Promise<AttendanceRegisterResponse> {
  const query = new URLSearchParams();
  if (params.date) query.append('date', params.date);
  if (params.departmentId) query.append('departmentId', String(params.departmentId));
  if (params.shiftId) query.append('shiftId', String(params.shiftId));
  if (params.status) query.append('status', params.status);
  if (params.search) query.append('search', params.search);

  const qs = query.toString();
  return await customFetch<AttendanceRegisterResponse>(
    `${BASE_URL}/register${qs ? `?${qs}` : ''}`
  );
}

export interface AttendanceReportsQuery {
  reportType?: 'daily' | 'monthly_summary' | 'employee' | 'department' | 'late_early' | 'regularization';
  fromDate?: string;
  toDate?: string;
  departmentId?: string;
  employeeId?: number;
  shiftId?: number;
  status?: string;
}

export interface AttendanceReportsResponse {
  report_type: string;
  from_date: string;
  to_date: string;
  data: {
    type: string;
    columns?: string[];
    date_columns?: string[];
    employee?: {
      emp_id: number;
      employee_code: string;
      name: string;
      department: string;
    } | null;
    rows: any[];
  };
  departments: Array<{ id: number; name: string }>;
  shifts: Array<{ id: number; name: string }>;
  statuses: string[];
  employees: Array<{ id: number; code: string; name: string; department: string }>;
}

export async function fetchAttendanceReports(
  params: AttendanceReportsQuery,
): Promise<AttendanceReportsResponse> {
  const query = new URLSearchParams();
  if (params.reportType) query.append('reportType', params.reportType);
  if (params.fromDate) query.append('fromDate', params.fromDate);
  if (params.toDate) query.append('toDate', params.toDate);
  if (params.departmentId) query.append('departmentId', params.departmentId);
  if (params.employeeId) query.append('employeeId', String(params.employeeId));
  if (params.shiftId) query.append('shiftId', String(params.shiftId));
  if (params.status) query.append('status', params.status);

  const qs = query.toString();
  return await customFetch<AttendanceReportsResponse>(
    `${BASE_URL}/reports${qs ? `?${qs}` : ''}`
  );
}


/** Current position from the browser, or null when it is denied, unavailable or slow. */
export function getBrowserLocation(timeoutMs = 25000, GOOD_ENOUGH_METRES = 50): Promise<{ latitude: number; longitude: number; accuracy: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    let best: { latitude: number; longitude: number; accuracy: number } | null = null;
    let done = false;
    let watchId: number | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const finish = () => {
      if (done) return;
      done = true;
      if (watchId != null) navigator.geolocation.clearWatch(watchId);
      if (timer) clearTimeout(timer);
      resolve(best);
    };

    // The first fix on a laptop is usually a coarse WiFi/IP guess; later fixes get sharper, so keep the most accurate one.
    watchId = navigator.geolocation.watchPosition(
      (p) => {
        const reading = { latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy };
        if (!best || reading.accuracy < best.accuracy) best = reading;
        if (best.accuracy <= GOOD_ENOUGH_METRES) finish();
      },
      () => finish(),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
    );
    timer = setTimeout(finish, timeoutMs);
  });
}

const addressCache = new Map<string, Promise<string | null>>();

/**
 * A readable address for a coordinate. The API makes it (Google when a key is set there, OpenStreetMap otherwise) so
 * the key never reaches the browser; the answer is also kept here per ~11 m cell.
 */
export function reverseGeocode(latitude: number, longitude: number): Promise<string | null> {
  const key = `${latitude.toFixed(4)},${longitude.toFixed(4)}`;
  let hit = addressCache.get(key);
  if (!hit) {
    hit = customFetch<{ address: string | null }>(`/api/v1/attendance/geocode?lat=${latitude}&lng=${longitude}`)
      .then((r) => r?.address ?? null)
      .catch(() => null);
    // A failed lookup is not remembered, so the next hover tries again
    hit.then((a) => {
      if (!a) addressCache.delete(key);
    });
    addressCache.set(key, hit);
  }
  return hit;
}

/**
 * How sure the location is. A phone's GPS is good to about 10 to 50 m; a laptop has no GPS and the browser guesses from
 * WiFi or the internet connection, which can be 1 to 3 km off. No address service can be more exact than the point it is given.
 */
export function describeLocationAccuracy(metres?: number | null): { text: string; coarse: boolean } | null {
  if (metres == null || !Number.isFinite(metres) || metres <= 0) return null;
  const km = metres / 1000;
  const text = metres >= 1000 ? `±${km >= 10 ? Math.round(km) : km.toFixed(1).replace(/\.0$/, '')} km` : `±${Math.round(metres)} m`;
  return { text, coarse: metres > 300 };
}

/** The Google map of a point, for an <iframe>. It needs no key. */
export function googleMapEmbedUrl(latitude: number, longitude: number, accuracyMetres?: number | null): string {
  // A coarse reading is a guess within a radius, so zoom out to show the area instead of one street that looks exact
  const a = accuracyMetres ?? 0;
  const zoom = a > 3000 ? 13 : a > 1000 ? 14 : a > 300 ? 15 : a > 100 ? 16 : 17;
  return `https://maps.google.com/maps?q=${latitude},${longitude}&z=${zoom}&hl=en&output=embed`;
}

/** The same point in Google Maps itself, to open in a new tab. */
export function googleMapsLink(latitude: number, longitude: number): string {
  return `https://www.google.com/maps?q=${latitude},${longitude}`;
}

/** Remembers where a punch happened. Best effort: a failure here never affects the punch itself. */
export async function savePunchLocation(kind: 'in' | 'out'): Promise<void> {
  try {
    const loc = await getBrowserLocation();
    if (!loc) return;
    await customFetch(`${BASE_URL}/me/punch-location`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, ...loc }),
    });
  } catch {
    /* ignored on purpose */
  }
}
