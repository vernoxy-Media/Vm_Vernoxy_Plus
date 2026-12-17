export interface CategoryBreakdownMinutes {
  development_minutes: number;
  qa_minutes: number;
  bug_fix_minutes: number;
}

export interface TimeTrackingBarModel {
  loggedMinutes: number;
  originalMinutes: number | null;
  remainingMinutes: number;
  explicitRemainingMinutes: number | null;
  qaEstimateMinutes: number | null;
  isOverEstimate: boolean;
  overByMinutes: number;
  loggedPct: number;
  remainingPct: number;
  summaryText: string;
  categories: CategoryBreakdownMinutes;
}

export function formatMinutesJiraCompact(
  minutes: number | null | undefined,
  hoursPerDay = 8,
  daysPerWeek = 5,
): string {
  if (minutes == null || !Number.isFinite(minutes)) return '0m';
  const rounded = Math.max(0, Math.round(minutes));
  if (rounded === 0) return '0m';

  const minsPerDay = Math.max(1, hoursPerDay) * 60;
  const minsPerWeek = Math.max(1, daysPerWeek) * minsPerDay;

  let rem = rounded;
  const w = Math.floor(rem / minsPerWeek);
  rem %= minsPerWeek;
  const d = Math.floor(rem / minsPerDay);
  rem %= minsPerDay;
  const h = Math.floor(rem / 60);
  const m = rem % 60;

  const parts: string[] = [];
  if (w > 0) parts.push(`${w}w`);
  if (d > 0) parts.push(`${d}d`);
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  return parts.join(' ') || '0m';
}

export function parseQuickDurationMinutes(
  raw: string,
  options?: { allowZero?: boolean; maxMinutes?: number; hoursPerDay?: number; daysPerWeek?: number },
): { valid: boolean; minutes: number | null; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, minutes: null };
  }

  const hoursPerDay = options?.hoursPerDay ?? 8;
  const daysPerWeek = options?.daysPerWeek ?? 5;
  const allowZero = options?.allowZero ?? false;
  const maxMinutes = options?.maxMinutes ?? 14400;

  // Reject negative numbers or anything with unexpected characters
  if (/^-/.test(trimmed)) {
    return { valid: false, minutes: null, error: 'Duration cannot be negative.' };
  }

  // Plain integer/decimal -> treat as minutes when no unit suffix? Wait: in Jira plain digits default to minutes or hours;
  // follow "90m", "1.5h", "2h 30m", "1w 2d 3h 30m" and bare integer -> minutes
  if (/^\d+$/.test(trimmed)) {
    const mins = Number(trimmed);
    if (!allowZero && mins === 0) {
      return { valid: false, minutes: null, error: 'Estimate must be greater than 0m.' };
    }
    if (mins > maxMinutes) {
      return { valid: false, minutes: null, error: `Estimate cannot exceed ${maxMinutes}m.` };
    }
    return { valid: true, minutes: mins };
  }

  const normalized = trimmed.toLowerCase().replace(/,/g, ' ');
  const tokenRe = /(\d+(?:\.\d+)?)\s*([wdhm])/g;
  let total = 0;
  let consumed = '';
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(normalized)) !== null) {
    const num = Number(match[1]);
    const unit = match[2];
    if (!Number.isFinite(num) || num < 0) {
      return { valid: false, minutes: null, error: 'Enter a valid duration such as 1h 30m or 2d.' };
    }
    if (unit === 'w') total += num * daysPerWeek * hoursPerDay * 60;
    else if (unit === 'd') total += num * hoursPerDay * 60;
    else if (unit === 'h') total += num * 60;
    else total += num;
    consumed += match[0];
  }

  const leftover = normalized.replace(tokenRe, '').trim();
  if (!consumed || leftover.length > 0) {
    return {
      valid: false,
      minutes: null,
      error: 'Use formats like "1w 2d 3h 30m", "2h 30m", "90m", or "1.5h".',
    };
  }

  const rounded = Math.round(total);
  if (!allowZero && rounded <= 0) {
    return { valid: false, minutes: null, error: 'Estimate must be greater than 0m.' };
  }
  if (rounded > maxMinutes) {
    return { valid: false, minutes: null, error: `Estimate cannot exceed ${maxMinutes}m.` };
  }
  return { valid: true, minutes: rounded };
}

export function computeTimeTrackingBarModel(params: {
  loggedMinutes: number;
  originalMinutes: number | null | undefined;
  remainingEstimateMinutes: number | null | undefined;
  qaEstimateMinutes?: number | null | undefined;
  categories?: Partial<CategoryBreakdownMinutes>;
  hoursPerDay?: number;
  daysPerWeek?: number;
}): TimeTrackingBarModel {
  const hoursPerDay = params.hoursPerDay ?? 8;
  const daysPerWeek = params.daysPerWeek ?? 5;
  const loggedMinutes = Math.max(0, Math.round(params.loggedMinutes || 0));
  const originalMinutes =
    params.originalMinutes != null && params.originalMinutes > 0
      ? Math.round(params.originalMinutes)
      : null;
  const explicitRemainingMinutes =
    params.remainingEstimateMinutes != null && params.remainingEstimateMinutes >= 0
      ? Math.round(params.remainingEstimateMinutes)
      : null;

  const remainingMinutes =
    explicitRemainingMinutes !== null
      ? explicitRemainingMinutes
      : originalMinutes !== null
        ? Math.max(0, originalMinutes - loggedMinutes)
        : 0;

  const isOverEstimate = originalMinutes !== null && loggedMinutes > originalMinutes;
  const overByMinutes = isOverEstimate ? loggedMinutes - originalMinutes! : 0;

  const totalScale = Math.max(originalMinutes ?? 0, loggedMinutes + remainingMinutes, loggedMinutes);
  let loggedPct = 0;
  let remainingPct = 0;
  if (totalScale > 0) {
    loggedPct = Math.min(100, Math.round((loggedMinutes / totalScale) * 100));
    remainingPct = isOverEstimate && explicitRemainingMinutes === null ? 0 : Math.max(0, 100 - loggedPct);
  }

  const fmt = (m: number) => formatMinutesJiraCompact(m, hoursPerDay, daysPerWeek);

  let summaryText = '';
  if (originalMinutes === null && explicitRemainingMinutes === null) {
    summaryText = loggedMinutes > 0 ? `${fmt(loggedMinutes)} logged · No estimate` : 'No time logged';
  } else if (isOverEstimate && explicitRemainingMinutes === null) {
    summaryText = `${fmt(loggedMinutes)} logged · ${fmt(overByMinutes)} over estimate`;
  } else {
    summaryText = `${fmt(loggedMinutes)} logged · ${fmt(remainingMinutes)} remaining`;
  }

  return {
    loggedMinutes,
    originalMinutes,
    remainingMinutes,
    explicitRemainingMinutes,
    qaEstimateMinutes:
      params.qaEstimateMinutes != null && params.qaEstimateMinutes >= 0
        ? Math.round(params.qaEstimateMinutes)
        : null,
    isOverEstimate,
    overByMinutes,
    loggedPct,
    remainingPct,
    summaryText,
    categories: {
      development_minutes: Math.max(0, Math.round(params.categories?.development_minutes ?? 0)),
      qa_minutes: Math.max(0, Math.round(params.categories?.qa_minutes ?? 0)),
      bug_fix_minutes: Math.max(0, Math.round(params.categories?.bug_fix_minutes ?? 0)),
    },
  };
}

export function canEditTaskEstimatesUi(params: {
  currentEmpId?: number | null;
  isAdmin: boolean;
  isProjectManager?: boolean;
  leadEmployeeId?: number | null;
  assigneeIds?: number[];
  qaAssigneeId?: number | null;
  isCompleted?: boolean;
}): { canEditOriginalRemaining: boolean; canEditQa: boolean } {
  if (params.isCompleted || !params.currentEmpId) {
    return { canEditOriginalRemaining: false, canEditQa: false };
  }
  const core =
    params.isAdmin ||
    Boolean(params.isProjectManager) ||
    params.leadEmployeeId === params.currentEmpId ||
    Boolean(params.assigneeIds?.includes(params.currentEmpId));
  const qa = core || params.qaAssigneeId === params.currentEmpId;
  return {
    canEditOriginalRemaining: core,
    canEditQa: qa,
  };
}
