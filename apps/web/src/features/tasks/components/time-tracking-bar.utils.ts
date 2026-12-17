import { formatJiraDuration, parseJiraDuration } from '../../../shared/utils/duration-format';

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
  return formatJiraDuration(minutes, {
    working_hours_per_day: hoursPerDay,
    working_days_per_week: daysPerWeek,
  });
}

export function parseQuickDurationMinutes(
  raw: string,
  options?: { allowZero?: boolean; maxMinutes?: number; hoursPerDay?: number; daysPerWeek?: number },
): { valid: boolean; minutes: number | null; error?: string } {
  return parseJiraDuration(raw, {
    allowZero: options?.allowZero,
    maxMinutes: options?.maxMinutes,
    config: {
      working_hours_per_day: options?.hoursPerDay ?? 8,
      working_days_per_week: options?.daysPerWeek ?? 5,
    },
  });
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
