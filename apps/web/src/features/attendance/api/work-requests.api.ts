import { customFetch } from '@vernoxy-pulse/api-client';
import type { BulkApproveResult } from '../types/attendance.types';
import type {
  AttendanceRules, DayEdit, DayForEdit, Device, DeviceCode, DevicePunch, ImportResult, NewWorkRequest, Office, OvertimeDay, PenaltyRow, RequestPolicy, Roster, WorkRequest,
} from '../types/work-requests.types';

const BASE = '/api/v1/attendance';
const send = <T>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown) =>
  customFetch<T>(`${BASE}${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const get = <T>(path: string, params: Record<string, string | number | undefined | null> = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  const qs = q.toString();
  return customFetch<T>(`${BASE}${path}${qs ? `?${qs}` : ''}`);
};

export interface RequestFilter {
  scope?: 'me' | 'team';
  status?: string;
  kind?: string;
  from?: string;
  to?: string;
  search?: string;
}

export const workRequestsApi = {
  policy: (date?: string) => get<RequestPolicy>('/requests/policy', { date }),
  list: (f: RequestFilter) => get<WorkRequest[]>('/requests', { ...f }),
  one: (id: number) => get<WorkRequest>(`/requests/${id}`),
  overtimeDays: () => get<OvertimeDay[]>('/requests/overtime/days'),
  create: (r: NewWorkRequest) => send<WorkRequest>('POST', '/requests', r),
  approve: (id: number, comment?: string) => send<WorkRequest>('POST', `/requests/${id}/approve`, { comment }),
  reject: (id: number, comment: string) => send<WorkRequest>('POST', `/requests/${id}/reject`, { comment }),
  cancel: (id: number) => send<WorkRequest>('POST', `/requests/${id}/cancel`, {}),
  bulkApprove: (ids: number[]) => send<BulkApproveResult>('POST', '/requests/bulk-approve', { ids }),
};

export const attendanceAdminApi = {
  rules: () => get<AttendanceRules>('/admin/rules'),
  saveRules: (rules: AttendanceRules) => send<AttendanceRules>('PUT', '/admin/rules', { rules }),

  roster: (from: string, to: string, departmentId?: number, search?: string) => get<Roster>('/admin/roster', { from, to, departmentId, search }),
  saveRoster: (b: { emp_ids: number[]; dates: string[]; set: 'shift' | 'off' | 'usual'; shift_id?: number }) => send<{ saved: number }>('POST', '/admin/roster', b),

  day: (empId: number, date: string) => get<DayForEdit>(`/admin/day/${empId}/${date}`),
  saveDay: (empId: number, date: string, d: DayEdit) => send<DayForEdit>('PUT', `/admin/day/${empId}/${date}`, d),

  penalties: (month: string) => get<{ month: string; rows: PenaltyRow[]; rule: AttendanceRules['penalty'] }>('/admin/penalties', { month }),
  runPenalties: (month: string) => send<{ added: number; removed: number }>('POST', `/admin/penalties/run?month=${month}`),
  waivePenalty: (id: number, reason: string) => send<PenaltyRow>('POST', `/admin/penalties/${id}/waive`, { reason }),

  offices: () => get<Office[]>('/admin/offices'),
  saveOffice: ({ location_id, ...o }: Partial<Office>) => (location_id ? send<Office>('PUT', `/admin/offices/${location_id}`, o) : send<Office>('POST', '/admin/offices', o)),
  removeOffice: (id: number) => send<void>('DELETE', `/admin/offices/${id}`),

  devices: () => get<{ devices: Device[]; punches: DevicePunch[] }>('/admin/devices'),
  addDevice: (name: string, location_id: number | null) => send<{ device_id: number; key: string }>('POST', '/admin/devices', { name, location_id }),
  updateDevice: (id: number, d: { name?: string; location_id?: number | null; is_active?: boolean }) => send<unknown>('PATCH', `/admin/devices/${id}`, d),
  newKey: (id: number) => send<{ device_id: number; key: string }>('POST', `/admin/devices/${id}/key`),
  removeDevice: (id: number) => send<void>('DELETE', `/admin/devices/${id}`),
  importPunches: (punches: Array<{ code: string; time: string }>) => send<ImportResult>('POST', '/admin/devices/import', { punches }),
  codes: () => get<DeviceCode[]>('/admin/device-codes'),
  setCode: (empId: number, code: string | null) => send<{ applied: number }>('PUT', `/admin/device-codes/${empId}`, { code }),
};
