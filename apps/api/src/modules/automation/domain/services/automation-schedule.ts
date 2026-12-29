const IST_OFFSET_MS = 330 * 60_000;

export interface ScheduledTriggerConfig {
  frequency: 'daily' | 'weekly';
  daysOfWeek?: number[]; // 0 = Sun .. 6 = Sat (IST)
  timeIst: string; // "HH:mm"
}

/**
 * Computes the next UTC Date corresponding to the configured IST schedule strictly after `fromUtc`.
 */
export function computeNextRunAtIst(config: ScheduledTriggerConfig, fromUtc: Date = new Date()): Date {
  const [hh, mm] = config.timeIst.split(':').map(Number);
  const istNow = new Date(fromUtc.getTime() + IST_OFFSET_MS);

  const allowedDays =
    config.frequency === 'weekly' && Array.isArray(config.daysOfWeek) && config.daysOfWeek.length > 0
      ? new Set(config.daysOfWeek)
      : null;

  for (let offsetDays = 0; offsetDays <= 14; offsetDays++) {
    const candidateIst = new Date(
      Date.UTC(
        istNow.getUTCFullYear(),
        istNow.getUTCMonth(),
        istNow.getUTCDate() + offsetDays,
        hh,
        mm,
        0,
        0,
      ),
    );
    const candidateUtc = new Date(candidateIst.getTime() - IST_OFFSET_MS);
    if (candidateUtc.getTime() <= fromUtc.getTime()) continue;
    if (allowedDays && !allowedDays.has(candidateIst.getUTCDay())) continue;
    return candidateUtc;
  }

  // Fallback 24h ahead if no day matched (should never happen with valid config)
  return new Date(fromUtc.getTime() + 86_400_000);
}
