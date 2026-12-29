/** What an attendance day becomes once a regularization is approved: same arithmetic as a normal clock-out. */
import { calculateCompletedDayMinutes, determineDayStatus, type BreakInterval } from './attendance-calculations';

export interface WorkingMinutes {
  fullDayMinutes: number;
  halfDayMinutes: number;
  graceMinutes: number;
}

export interface DayBreak extends BreakInterval {
  breakId: number;
}

export interface RegularizedDay {
  breakMinutes: number;
  productionMinutes: number;
  dayStatus: 'present' | 'half_day' | 'absent' | 'short' | 'incomplete';
  /** A break still running at the corrected check-out: it ends there, as it does on a normal clock-out */
  breaksToClose: number[];
  /** A break left open that started after the corrected check-out never happened inside the day */
  breaksToRemove: number[];
}

export function computeRegularizedDay(
  checkIn: Date,
  checkOut: Date | null,
  breaks: DayBreak[],
  hours: WorkingMinutes,
): RegularizedDay {
  if (!checkOut) {
    return { breakMinutes: 0, productionMinutes: 0, dayStatus: 'incomplete', breaksToClose: [], breaksToRemove: [] };
  }
  const open = breaks.filter((b) => !b.endedAt);
  const breaksToRemove = open.filter((b) => b.startedAt >= checkOut).map((b) => b.breakId);
  const breaksToClose = open.filter((b) => b.startedAt < checkOut).map((b) => b.breakId);

  // Only the part of a break inside the corrected in and out takes time away
  const inside = breaks
    .map((b) => ({
      breakType: b.breakType,
      startedAt: b.startedAt < checkIn ? checkIn : b.startedAt,
      endedAt: !b.endedAt || b.endedAt > checkOut ? checkOut : b.endedAt,
    }))
    .filter((b) => b.endedAt > b.startedAt);

  const { productionMinutes, breakMinutes } = calculateCompletedDayMinutes(checkIn, checkOut, inside);
  return {
    breakMinutes,
    productionMinutes,
    dayStatus: determineDayStatus(checkOut, productionMinutes, hours.fullDayMinutes, hours.halfDayMinutes, hours.graceMinutes),
    breaksToClose,
    breaksToRemove,
  };
}
