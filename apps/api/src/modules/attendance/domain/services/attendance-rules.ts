/**
 * The company's rules for requests, penalties, geofencing and reminders, kept as one setting.
 * Pure: no HTTP and no database, so every rule can be tested.
 */
import type { ApprovalFlow } from './regularization-policy';

export const ATTENDANCE_RULES_KEY = 'attendance_rules';

export type RequestKind = 'wfh' | 'remote' | 'on_duty' | 'partial_day' | 'overtime';
export type GeofenceMode = 'off' | 'flag' | 'block';

export interface AttendanceRules {
  approval_flow: ApprovalFlow;
  /** How many days back a request may reach; 0 = no limit */
  past_days_limit: number;
  /** Days (partial day: times) an employee may ask for in a month; 0 = no limit */
  wfh: { enabled: boolean; needs_approval: boolean; monthly_limit: number };
  remote: { enabled: boolean; needs_approval: boolean; monthly_limit: number };
  on_duty: { enabled: boolean; monthly_limit: number };
  partial_day: { enabled: boolean; monthly_limit: number; max_minutes: number };
  overtime: { enabled: boolean; min_minutes: number };
  penalty: {
    enabled: boolean;
    /** Late arrivals a month that cost nothing */
    free_lates: number;
    /** After those, a penalty for every n-th late arrival */
    every: number;
    days: 0.5 | 1;
    /** Payroll takes the penalty off the paid days; otherwise it is only shown */
    affects_pay: boolean;
  };
  /** flag = everybody may clock in and the place is marked; block = the office is refused outside its radius */
  geofence: GeofenceMode;
  reminders: { clock_in: boolean; clock_in_after: number; clock_out: boolean; clock_out_after: number; approvals: boolean };
}

export const DEFAULT_ATTENDANCE_RULES: AttendanceRules = {
  approval_flow: 'manager_hr',
  past_days_limit: 7,
  wfh: { enabled: true, needs_approval: true, monthly_limit: 0 },
  remote: { enabled: true, needs_approval: true, monthly_limit: 0 },
  on_duty: { enabled: true, monthly_limit: 0 },
  partial_day: { enabled: true, monthly_limit: 3, max_minutes: 120 },
  overtime: { enabled: true, min_minutes: 30 },
  // Money and access: these start only when an administrator switches them on
  penalty: { enabled: false, free_lates: 3, every: 1, days: 0.5, affects_pay: false },
  geofence: 'off',
  reminders: { clock_in: true, clock_in_after: 30, clock_out: true, clock_out_after: 30, approvals: true },
};

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const whole = (v: unknown, min: number, max: number, d: number) => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : d);
const pick = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d);

/** Anything missing or out of range falls back to the default, so a damaged setting can never block everybody. */
export function normalizeRules(raw: unknown): AttendanceRules {
  const r = obj(raw);
  const d = DEFAULT_ATTENDANCE_RULES;
  const [wfh, remote, duty, partial, ot, pen, rem] = ['wfh', 'remote', 'on_duty', 'partial_day', 'overtime', 'penalty', 'reminders'].map((k) => obj(r[k]));
  return {
    approval_flow: pick(r.approval_flow, ['manager_hr', 'manager', 'hr'] as const, d.approval_flow),
    past_days_limit: whole(r.past_days_limit, 0, 365, d.past_days_limit),
    wfh: { enabled: bool(wfh.enabled, true), needs_approval: bool(wfh.needs_approval, true), monthly_limit: whole(wfh.monthly_limit, 0, 31, 0) },
    remote: { enabled: bool(remote.enabled, true), needs_approval: bool(remote.needs_approval, true), monthly_limit: whole(remote.monthly_limit, 0, 31, 0) },
    on_duty: { enabled: bool(duty.enabled, true), monthly_limit: whole(duty.monthly_limit, 0, 31, 0) },
    partial_day: {
      enabled: bool(partial.enabled, true),
      monthly_limit: whole(partial.monthly_limit, 0, 31, d.partial_day.monthly_limit),
      max_minutes: whole(partial.max_minutes, 15, 240, d.partial_day.max_minutes),
    },
    overtime: { enabled: bool(ot.enabled, true), min_minutes: whole(ot.min_minutes, 1, 240, d.overtime.min_minutes) },
    penalty: {
      enabled: bool(pen.enabled, false),
      free_lates: whole(pen.free_lates, 0, 31, d.penalty.free_lates),
      every: whole(pen.every, 1, 10, 1),
      days: pen.days === 1 ? 1 : 0.5,
      affects_pay: bool(pen.affects_pay, false),
    },
    geofence: pick(r.geofence, ['off', 'flag', 'block'] as const, 'off'),
    reminders: {
      clock_in: bool(rem.clock_in, true),
      clock_in_after: whole(rem.clock_in_after, 5, 240, 30),
      clock_out: bool(rem.clock_out, true),
      clock_out_after: whole(rem.clock_out_after, 5, 240, 30),
      approvals: bool(rem.approvals, true),
    },
  };
}

export function parseRules(json: string | null): AttendanceRules {
  try {
    return normalizeRules(json ? JSON.parse(json) : {});
  } catch {
    return normalizeRules({});
  }
}

// ---------------------------------------------------------------- penalties

export interface LateDay {
  date: string;
  lateMinutes: number;
}

/** Which late arrivals of one month cost something: the free ones pass, then every n-th one counts. */
export function penaltyDays(lates: LateDay[], p: AttendanceRules['penalty']): LateDay[] {
  if (!p.enabled) return [];
  return [...lates]
    .sort((a, b) => a.date.localeCompare(b.date))
    .filter((_, i) => i >= p.free_lates && (i - p.free_lates + 1) % p.every === 0);
}

// ---------------------------------------------------------------- geofence

export interface OfficePoint {
  locationId: number;
  name: string;
  latitude: number;
  longitude: number;
  radiusM: number;
}

export interface FenceResult {
  check: 'inside' | 'outside' | 'unsure' | 'missing';
  locationId: number | null;
  name: string | null;
  /** To the middle of the nearest office */
  distanceM: number | null;
}

export function distanceMetres(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** A reading no worse than this says inside or outside by itself */
const SHARP_M = 100;

/**
 * Where a clock-in is compared to the offices. A laptop only knows its place within 1 to 3 km, so a coarse reading
 * whose circle still touches an office is "unsure" and never "outside".
 */
export function checkFence(at: { latitude: number; longitude: number; accuracyM?: number | null } | null, offices: OfficePoint[]): FenceResult {
  if (!at) return { check: 'missing', locationId: null, name: null, distanceM: null };
  let best: { o: OfficePoint; d: number } | null = null;
  for (const o of offices) {
    const d = distanceMetres(at.latitude, at.longitude, o.latitude, o.longitude);
    if (!best || d - o.radiusM < best.d - best.o.radiusM) best = { o, d };
  }
  if (!best) return { check: 'missing', locationId: null, name: null, distanceM: null };
  const accuracy = Math.max(0, at.accuracyM ?? 0);
  const slack = Math.min(accuracy, SHARP_M);
  const near = { locationId: best.o.locationId, name: best.o.name, distanceM: Math.round(best.d) };
  if (accuracy <= SHARP_M) {
    return best.d <= best.o.radiusM + slack ? { check: 'inside', ...near } : { check: 'outside', ...near, locationId: null };
  }
  return best.d - accuracy <= best.o.radiusM ? { check: 'unsure', ...near } : { check: 'outside', ...near, locationId: null };
}
