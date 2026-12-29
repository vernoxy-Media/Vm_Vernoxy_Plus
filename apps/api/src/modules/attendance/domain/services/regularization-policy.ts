/**
 * The company's regularization policy: how many requests, how old a day may be and who approves.
 * Pure rules, kept apart from HTTP and the database so they can be tested.
 */
import { istDate } from './regularization-rules';

export const REGULARIZATION_POLICY_KEY = 'attendance_regularization_policy';

export type ApprovalFlow = 'manager_hr' | 'manager' | 'hr';

export interface RegularizationPolicy {
  /** Requests an employee may raise for one calendar month; 0 = no limit */
  monthly_limit: number;
  /** How many days back a day can still be corrected; 0 = no limit */
  past_days_limit: number;
  approval_flow: ApprovalFlow;
  /** The employee must write a note, not only pick a reason */
  note_required: boolean;
  attachment_required: boolean;
}

export const DEFAULT_REGULARIZATION_POLICY: RegularizationPolicy = {
  monthly_limit: 3,
  past_days_limit: 7,
  approval_flow: 'manager_hr',
  note_required: false,
  attachment_required: false,
};

const FLOWS: ApprovalFlow[] = ['manager_hr', 'manager', 'hr'];
const whole = (v: unknown, max: number, fallback: number) => {
  const n = Number(v);
  return v !== null && v !== '' && Number.isInteger(n) && n >= 0 && n <= max ? n : fallback;
};

/** Anything missing or out of range falls back to the default, so a damaged setting can never block everybody. */
export function normalizePolicy(raw: unknown): RegularizationPolicy {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof RegularizationPolicy, unknown>>;
  const d = DEFAULT_REGULARIZATION_POLICY;
  return {
    monthly_limit: r.monthly_limit === undefined ? d.monthly_limit : whole(r.monthly_limit, 31, d.monthly_limit),
    past_days_limit: r.past_days_limit === undefined ? d.past_days_limit : whole(r.past_days_limit, 365, d.past_days_limit),
    approval_flow: FLOWS.includes(r.approval_flow as ApprovalFlow) ? (r.approval_flow as ApprovalFlow) : d.approval_flow,
    note_required: r.note_required === true,
    attachment_required: r.attachment_required === true,
  };
}

export function parsePolicy(json: string | null): RegularizationPolicy {
  try {
    return normalizePolicy(json ? JSON.parse(json) : {});
  } catch {
    return normalizePolicy({});
  }
}

/** The oldest day that can still be corrected, or null when there is no limit. */
export function earliestAllowedDate(policy: RegularizationPolicy, now: Date): string | null {
  if (!policy.past_days_limit) return null;
  return istDate(new Date(now.getTime() - policy.past_days_limit * 24 * 60 * 60 * 1000));
}

export interface PolicyCheck {
  workDate: string;
  usedThisMonth: number;
  hasNote: boolean;
  hasAttachment: boolean;
}

/** The first policy rule the request breaks, or null. */
export function checkPolicy(policy: RegularizationPolicy, i: PolicyCheck, now: Date = new Date()): { code: string; message: string } | null {
  const earliest = earliestAllowedDate(policy, now);
  if (earliest && i.workDate < earliest) {
    return {
      code: 'TOO_OLD',
      message: `Only the last ${policy.past_days_limit} days can be regularized. Please ask HR to correct an older day.`,
    };
  }
  if (policy.monthly_limit > 0 && i.usedThisMonth >= policy.monthly_limit) {
    return {
      code: 'MONTHLY_LIMIT',
      message: `You have used all ${policy.monthly_limit} regularizations for this month. Please ask HR for help with this day.`,
    };
  }
  if (policy.note_required && !i.hasNote) return { code: 'NOTE_REQUIRED', message: 'Please write a short note explaining the correction.' };
  if (policy.attachment_required && !i.hasAttachment) return { code: 'ATTACHMENT_REQUIRED', message: 'Please attach a proof (image or PDF).' };
  return null;
}

export interface ApprovalLevel {
  level: number;
  levelName: string;
  /** null = any administrator */
  approverId: number | null;
}

/** Who has to approve, in order. An employee with no manager goes straight to HR, so no request is left without an approver. */
export function planApprovalLevels(flow: ApprovalFlow, managerId: number | null): ApprovalLevel[] {
  const levels: ApprovalLevel[] = [];
  if (flow !== 'hr' && managerId) levels.push({ level: 1, levelName: 'Reporting Manager', approverId: managerId });
  if (flow !== 'manager' || !managerId) levels.push({ level: levels.length + 1, levelName: 'HR', approverId: null });
  return levels;
}
