import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';

/**
 * Keeps the API awake on Render's free plan during working hours only, so the workspace's
 * 750 free instance-hours a month last the whole month.
 *
 * Render puts a free web service to sleep after 15 minutes without inbound HTTP traffic, and
 * every hour it is awake counts against the workspace's 750 hours (shared by all free services).
 * Two services awake 24/7 would need ~1,488 hours, so this service:
 *   - pings its own public URL every 10 minutes inside the window (default Mon–Sat 09:00–21:00 IST),
 *   - stops pinging outside the window, so Render puts it to sleep ~15 minutes later.
 * Default budget: 12 h × ~27 days ≈ 324 h/month, leaving the rest for the other service.
 *
 * It only runs on Render (Render sets RENDER and RENDER_EXTERNAL_URL itself). Settings:
 *   KEEP_WARM=false          switch it off (for example on a paid plan, where nothing sleeps)
 *   KEEP_WARM_HOURS=09:00-21:00
 *   KEEP_WARM_DAYS=1-6       1 = Monday … 7 = Sunday; ranges and lists, e.g. "1-5" or "1,3,5"
 *   KEEP_WARM_TZ=Asia/Kolkata
 * The service can't wake itself once it's asleep: the first request of the day wakes it (about a
 * minute of cold start). To skip that, have a free scheduler (cron-job.org) call /api/v1/health/live
 * once just before the window opens.
 */

const PING_EVERY_MS = 10 * 60_000; // must stay under Render's 15-minute idle limit
const PING_TIMEOUT_MS = 15_000;
const PING_PATH = '/api/v1/health/live';

export interface KeepWarmWindow {
  startMinute: number; // minutes after midnight, inclusive
  endMinute: number; // minutes after midnight, exclusive
  days: Set<number>; // 1 = Monday … 7 = Sunday
  timeZone: string;
}

const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

function parseClock(value: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) throw new Error(`Invalid time "${value}", expected HH:MM`);
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 24 || minutes > 59 || (hours === 24 && minutes > 0)) throw new Error(`Invalid time "${value}"`);
  return hours * 60 + minutes;
}

function parseDays(value: string): Set<number> {
  const days = new Set<number>();
  for (const part of value.split(',').map((p) => p.trim()).filter(Boolean)) {
    const [from, to = from] = part.split('-').map((n) => Number(n.trim()));
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > 7 || from > to) {
      throw new Error(`Invalid days "${value}", expected e.g. "1-6" or "1,3,5" (1 = Monday)`);
    }
    for (let d = from; d <= to; d++) days.add(d);
  }
  if (days.size === 0) throw new Error('KEEP_WARM_DAYS is empty');
  return days;
}

export function parseKeepWarmWindow(env: NodeJS.ProcessEnv = process.env): KeepWarmWindow {
  const [start, end] = (env.KEEP_WARM_HOURS ?? '09:00-21:00').split('-');
  if (!start || !end) throw new Error('KEEP_WARM_HOURS must look like 09:00-21:00');
  const timeZone = env.KEEP_WARM_TZ ?? 'Asia/Kolkata';
  new Intl.DateTimeFormat('en-US', { timeZone }); // throws on an unknown time zone
  return { startMinute: parseClock(start), endMinute: parseClock(end), days: parseDays(env.KEEP_WARM_DAYS ?? '1-6'), timeZone };
}

/** Whether `now` falls inside the window, read in the window's time zone. Windows may cross midnight. */
export function isWithinWindow(now: Date, window: KeepWarmWindow): boolean {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: window.timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const day = WEEKDAYS[get('weekday')];
  const minute = Number(get('hour')) * 60 + Number(get('minute'));

  if (window.startMinute <= window.endMinute) {
    return window.days.has(day) && minute >= window.startMinute && minute < window.endMinute;
  }
  // Crosses midnight (e.g. 20:00-02:00): the part after midnight belongs to the previous day.
  if (minute >= window.startMinute) return window.days.has(day);
  if (minute < window.endMinute) return window.days.has(day === 1 ? 7 : day - 1);
  return false;
}

@Injectable()
export class KeepWarmService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(KeepWarmService.name);
  private timer: NodeJS.Timeout | null = null;

  static enabled(env: NodeJS.ProcessEnv = process.env): boolean {
    return Boolean(env.RENDER && env.RENDER_EXTERNAL_URL) && env.KEEP_WARM !== 'false' && env.NODE_ENV !== 'test';
  }

  onModuleInit(): void {
    if (!KeepWarmService.enabled()) return;

    let window: KeepWarmWindow;
    try {
      window = parseKeepWarmWindow();
    } catch (err) {
      // A bad setting must never stop the API from starting; it just runs without keep-warm.
      this.logger.error(`Keep-warm is off: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }

    const url = `${process.env.RENDER_EXTERNAL_URL!.replace(/\/+$/, '')}${PING_PATH}`;
    this.timer = setInterval(() => void this.tick(url, window), PING_EVERY_MS);
    this.timer.unref?.();
    this.logger.log(
      `Keep-warm on: pings every ${PING_EVERY_MS / 60_000} min, ` +
        `${process.env.KEEP_WARM_HOURS ?? '09:00-21:00'} on days ${process.env.KEEP_WARM_DAYS ?? '1-6'} (${window.timeZone}).`,
    );
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(url: string, window: KeepWarmWindow): Promise<void> {
    if (!isWithinWindow(new Date(), window)) return; // outside hours: stay quiet so Render can sleep
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(PING_TIMEOUT_MS) });
      if (!res.ok) this.logger.warn(`Keep-warm ping got HTTP ${res.status}`);
    } catch (err) {
      this.logger.warn(`Keep-warm ping failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
