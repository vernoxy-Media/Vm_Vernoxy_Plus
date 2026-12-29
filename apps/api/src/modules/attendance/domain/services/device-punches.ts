/** Turns the punches of a biometric device into a day: first in, last out, and the gaps between. Pure. */
export interface DeviceDay {
  checkIn: Date;
  /** null while the person is still in (an odd number of punches) */
  checkOut: Date | null;
  gaps: Array<{ start: Date; end: Date }>;
}

/** Two touches within this time are one punch: people press again when the first one was slow to answer */
export const REPEAT_MS = 60_000;

export function dayFromPunches(times: Date[]): DeviceDay | null {
  const list = [...times].sort((a, b) => a.getTime() - b.getTime()).filter((t, i, all) => i === 0 || t.getTime() - all[i - 1].getTime() >= REPEAT_MS);
  if (!list.length) return null;
  const gaps: DeviceDay['gaps'] = [];
  // in, out, in, out: the time between an out and the next in was spent outside
  for (let i = 1; i + 1 < list.length; i += 2) gaps.push({ start: list[i], end: list[i + 1] });
  return { checkIn: list[0], checkOut: list.length % 2 === 0 ? list[list.length - 1] : null, gaps };
}
