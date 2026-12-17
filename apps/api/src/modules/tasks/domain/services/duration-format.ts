export interface WorkingHoursConfig {
  working_hours_per_day: number;
  working_days_per_week: number;
}

export const DEFAULT_WORKING_HOURS: WorkingHoursConfig = {
  working_hours_per_day: 8,
  working_days_per_week: 5,
};

export interface ParsedDurationResult {
  valid: boolean;
  minutes: number | null;
  error?: string;
}

export function normalizeWorkingHoursConfig(
  config?: Partial<WorkingHoursConfig> | null,
): WorkingHoursConfig {
  const hours = Number(config?.working_hours_per_day);
  const days = Number(config?.working_days_per_week);
  return {
    working_hours_per_day: Number.isFinite(hours) && hours >= 1 && hours <= 24 ? hours : 8,
    working_days_per_week: Number.isFinite(days) && days >= 1 && days <= 7 ? days : 5,
  };
}

/**
 * Parses a Jira-style duration string (e.g. "1w 2d 3h 30m", "2h30m", "90m", "1.5h")
 * into integer minutes using configured working hours per day and working days per week.
 */
export function parseJiraDuration(
  raw: string | number | null | undefined,
  options?: {
    allowZero?: boolean;
    maxMinutes?: number;
    config?: Partial<WorkingHoursConfig> | null;
  },
): ParsedDurationResult {
  if (raw === null || raw === undefined) {
    return { valid: true, minutes: null };
  }

  const allowZero = options?.allowZero ?? false;
  const maxMinutes = options?.maxMinutes ?? 144000;
  const cfg = normalizeWorkingHoursConfig(options?.config);

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) {
      return { valid: false, minutes: null, error: 'Duration cannot be negative.' };
    }
    const rounded = Math.round(raw);
    if (!allowZero && rounded <= 0) {
      return { valid: false, minutes: null, error: 'Duration must be greater than 0m.' };
    }
    if (rounded > maxMinutes) {
      return { valid: false, minutes: null, error: `Duration cannot exceed ${maxMinutes} minutes.` };
    }
    return { valid: true, minutes: rounded };
  }

  const trimmed = String(raw).trim();
  if (!trimmed) {
    return { valid: true, minutes: null };
  }

  if (trimmed.startsWith('-')) {
    return { valid: false, minutes: null, error: 'Duration cannot be negative.' };
  }

  // Plain whole number => minutes (matches Jira quick integer entry like "90")
  if (/^\d+$/.test(trimmed)) {
    const mins = Number(trimmed);
    if (!allowZero && mins === 0) {
      return { valid: false, minutes: null, error: 'Duration must be greater than 0m.' };
    }
    if (mins > maxMinutes) {
      return { valid: false, minutes: null, error: `Duration cannot exceed ${maxMinutes} minutes.` };
    }
    return { valid: true, minutes: mins };
  }

  const normalized = trimmed.toLowerCase().replace(/,/g, ' ');
  const tokenRe = /(\d+(?:\.\d+)?)\s*([wdhm])/g;
  let totalMinutes = 0;
  let matchedAny = false;
  let match: RegExpExecArray | null;
  const minsPerDay = cfg.working_hours_per_day * 60;
  const minsPerWeek = cfg.working_days_per_week * minsPerDay;

  while ((match = tokenRe.exec(normalized)) !== null) {
    const val = Number(match[1]);
    const unit = match[2];
    if (!Number.isFinite(val) || val < 0) {
      return {
        valid: false,
        minutes: null,
        error: 'Use formats like "1w 2d 3h 30m", "2h30m", "90m", or "1.5h".',
      };
    }
    matchedAny = true;
    if (unit === 'w') totalMinutes += val * minsPerWeek;
    else if (unit === 'd') totalMinutes += val * minsPerDay;
    else if (unit === 'h') totalMinutes += val * 60;
    else totalMinutes += val;
  }

  const leftover = normalized.replace(tokenRe, '').trim();
  if (!matchedAny || leftover.length > 0) {
    return {
      valid: false,
      minutes: null,
      error: 'Use formats like "1w 2d 3h 30m", "2h30m", "90m", or "1.5h".',
    };
  }

  const rounded = Math.round(totalMinutes);
  if (!allowZero && rounded <= 0) {
    return { valid: false, minutes: null, error: 'Duration must be greater than 0m.' };
  }
  if (rounded > maxMinutes) {
    return { valid: false, minutes: null, error: `Duration cannot exceed ${maxMinutes} minutes.` };
  }
  return { valid: true, minutes: rounded };
}

/**
 * Formats integer minutes into compact Jira duration string, dropping zero units.
 * Example (8h/d, 5d/w): 90 -> "1h 30m", 480 -> "1d", 2400 -> "1w", 0 -> "0m".
 */
export function formatJiraDuration(
  minutes: number | null | undefined,
  config?: Partial<WorkingHoursConfig> | null,
  emptyWhenNull = false,
): string {
  if (minutes === null || minutes === undefined) {
    return emptyWhenNull ? '' : '0m';
  }
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return '0m';
  }

  const cfg = normalizeWorkingHoursConfig(config);
  const rounded = Math.round(minutes);
  const minsPerDay = Math.max(1, Math.round(cfg.working_hours_per_day * 60));
  const minsPerWeek = Math.max(1, Math.round(cfg.working_days_per_week * minsPerDay));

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
