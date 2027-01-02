import { addDays, diffDays, leaveYearOf, leaveYearRange, monthStarts, num, round2 } from './leave-dates';

/** How early leave in the next leave year can be asked for. January leave is usually planned in November or December. */
export const NEXT_YEAR_NOTICE_DAYS = 60;

interface CreditRule {
  credit_frequency: string;
  days_per_year: number | null;
}

/** The first day on which leave starting on this date can be asked for, or null when it can be asked for today. */
export function nextYearOpensOn(from: string, today: string, startMonth: number): string | null {
  if (leaveYearOf(from, startMonth) <= leaveYearOf(today, startMonth)) return null;
  return diffDays(today, from) > NEXT_YEAR_NOTICE_DAYS ? addDays(from, -NEXT_YEAR_NOTICE_DAYS) : null;
}

/**
 * The days the next leave year will have credited by the date the leave starts. That year's credit is written on its first
 * day, so until then the saved balance is 0 and would refuse every request.
 *
 * Carry forward is left out because it is known only after the year end. Comp-off is earned from approved OT, so none is
 * expected. For the running year and past years this is 0: their credits are already in the balance.
 */
export function expectedNextYearCredit(rule: CreditRule | null, from: string, today: string, startMonth: number): number {
  const year = leaveYearOf(from, startMonth);
  if (!rule || year !== leaveYearOf(today, startMonth) + 1) return 0;
  const perYear = num(rule.days_per_year);
  if (perYear <= 0) return 0;
  if (rule.credit_frequency === 'YEARLY') return perYear;
  if (rule.credit_frequency !== 'MONTHLY') return 0;
  const { start } = leaveYearRange(year, startMonth);
  return round2(round2(perYear / 12) * monthStarts(start, from).length);
}
