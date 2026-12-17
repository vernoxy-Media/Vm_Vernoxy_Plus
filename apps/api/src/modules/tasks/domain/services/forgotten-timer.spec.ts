import { decideForgottenTimer, endOfLocalDay, localDate } from './forgotten-timer';

const TZ = 'Asia/Kolkata';
const at = (iso: string) => new Date(iso);

describe('forgotten timer rules', () => {
  it('keeps a normal running timer going', () => {
    expect(
      decideForgottenTimer({ startedAt: at('2026-12-17T05:00:00Z'), punchOutAt: null, now: at('2026-12-17T08:00:00Z'), maxMinutes: 480, timeZone: TZ }),
    ).toBeNull();
  });

  it('stops at the punch-out once the grace period has passed', () => {
    const punchOut = at('2026-12-17T12:30:00Z');
    expect(
      decideForgottenTimer({ startedAt: at('2026-12-17T05:00:00Z'), punchOutAt: punchOut, now: at('2026-12-17T12:32:00Z'), maxMinutes: 480, timeZone: TZ }),
    ).toBeNull(); // the attendance hook gets the first chance
    expect(
      decideForgottenTimer({ startedAt: at('2026-12-17T05:00:00Z'), punchOutAt: punchOut, now: at('2026-12-17T13:00:00Z'), maxMinutes: 480, timeZone: TZ }),
    ).toEqual({ endAt: punchOut, reason: 'punch_out' });
  });

  it('never logs more than a working day from one session', () => {
    const r = decideForgottenTimer({ startedAt: at('2026-12-17T04:00:00Z'), punchOutAt: null, now: at('2026-12-17T12:30:00Z'), maxMinutes: 480, timeZone: TZ });
    expect(r).toEqual({ endAt: at('2026-12-17T12:00:00Z'), reason: 'max_session' });
  });

  it('stops a timer left running past midnight at the end of its day', () => {
    // started 22:00 IST, now 00:30 IST next day, only 2.5h: end of day 23:59:59.999 IST
    const r = decideForgottenTimer({ startedAt: at('2026-12-17T16:30:00Z'), punchOutAt: null, now: at('2026-12-17T19:00:00Z'), maxMinutes: 480, timeZone: TZ });
    expect(r?.reason).toBe('day_end');
    expect(localDate(r!.endAt, TZ)).toBe('2026-12-17');
    expect(r!.endAt.toISOString()).toBe('2026-12-17T18:29:59.999Z');
  });

  it('end of local day works for Kolkata', () => {
    expect(endOfLocalDay(at('2026-12-17T05:00:00Z'), TZ).toISOString()).toBe('2026-12-17T18:29:59.999Z');
  });
});
