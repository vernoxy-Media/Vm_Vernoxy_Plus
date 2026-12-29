import { DEFAULT_ATTENDANCE_RULES, checkFence, normalizeRules, parseRules, penaltyDays } from './attendance-rules';
import { atIst, buildPlan, dutyWindow, eachDate, lateBy, overtimeOf, toPlanShift } from './day-plan';
import { dayFromPunches } from './device-punches';
import { checkMonthlyLimit, checkRequest, findClash, sayMinutes, type NewWorkRequest } from './work-request-rules';

const TODAY = '2026-12-16';
const req = (r: Partial<NewWorkRequest>): NewWorkRequest => ({
  kind: 'wfh', from: TODAY, to: r.from ?? TODAY, dayPart: 'FULL_DAY', partialKind: null, startTime: null, minutes: null, place: null, reason: 'Plumber at home', ...r,
});
const codeOf = (r: Partial<NewWorkRequest>, rules = DEFAULT_ATTENDANCE_RULES, self = true) => checkRequest(req(r), rules, TODAY, self)?.code ?? null;
const plan = (p: Partial<Parameters<typeof buildPlan>[0]> = {}) =>
  buildPlan({ shift: toPlanShift(null), hours: { full: 480, half: 240, grace: 15 }, isOff: false, rostered: false, excused: [], ...p });

describe('attendance rules setting', () => {
  it('falls back to safe defaults: no penalty, no geofence', () => {
    for (const r of [parseRules(null), parseRules('{broken'), normalizeRules({ geofence: 'x', penalty: 'no', wfh: [] })]) expect(r).toEqual(DEFAULT_ATTENDANCE_RULES);
    expect(DEFAULT_ATTENDANCE_RULES.penalty.enabled).toBe(false);
  });
  it('keeps good values and drops only the bad ones', () => {
    const r = normalizeRules({ partial_day: { enabled: false, max_minutes: 9999, monthly_limit: 5 }, geofence: 'block', penalty: { enabled: true, days: 1, every: 0 } });
    expect(r.partial_day).toEqual({ enabled: false, monthly_limit: 5, max_minutes: 120 });
    expect(r.penalty).toMatchObject({ enabled: true, days: 1, every: 1 });
    expect(r.geofence).toBe('block');
  });
});

describe('late penalties', () => {
  const lates = ['05', '01', '02', '03', '04'].map((d) => ({ date: `2026-12-${d}`, lateMinutes: 20 }));
  const on = { ...DEFAULT_ATTENDANCE_RULES.penalty, enabled: true };
  const dates = (p: typeof on) => penaltyDays(lates, p).map((l) => l.date.slice(8));
  it('lets the free ones pass in date order', () => {
    expect(dates(on)).toEqual(['04', '05']);
    expect(dates({ ...on, free_lates: 1, every: 2 })).toEqual(['03', '05']);
    expect(dates({ ...on, enabled: false })).toEqual([]);
  });
});

describe('geofence', () => {
  const office = [{ locationId: 1, name: 'HO', latitude: 23.0225, longitude: 72.5714, radiusM: 200 }];
  // 0.01 degree of latitude is about 1.11 km
  const at = (dLat: number, accuracyM: number) => checkFence({ latitude: 23.0225 + dLat, longitude: 72.5714, accuracyM }, office).check;
  it('decides with a sharp reading', () => {
    expect(at(0.001, 20)).toBe('inside');
    expect(at(0.01, 20)).toBe('outside');
  });
  it('never calls a coarse laptop reading outside while it could be the office', () => {
    expect(at(0.01, 2000)).toBe('unsure');
    expect(at(0.05, 2000)).toBe('outside');
    expect(at(0, 2000)).toBe('unsure');
  });
  it('says so when there is nothing to compare', () => {
    expect(checkFence(null, office).check).toBe('missing');
    expect(checkFence({ latitude: 1, longitude: 1 }, []).check).toBe('missing');
  });
});

describe('day plan', () => {
  it('excuses an approved late arrival from the lateness and from the hours', () => {
    const p = plan({ excused: [{ partial_kind: 'late_arrival', minutes: 60 }] });
    expect(p.fullDayMinutes).toBe(420);
    expect(p.shiftFullMinutes).toBe(480);
    expect(lateBy(atIst(TODAY, 10 * 60 + 40), p)).toBe(0);
    expect(lateBy(atIst(TODAY, 10 * 60 + 50), p)).toBe(20);
    expect(lateBy(atIst(TODAY, 9 * 60 + 50), plan())).toBe(20);
  });
  it('never excuses more than half the day', () => {
    expect(plan({ excused: [{ partial_kind: 'time_off', minutes: 600 }] }).fullDayMinutes).toBe(240);
  });
  it('counts overtime beyond the shift, and the whole of a day off', () => {
    expect(overtimeOf(540, plan(), false)).toBe(60);
    expect(overtimeOf(300, plan({ isOff: true }), false)).toBe(300);
    expect(overtimeOf(300, plan(), true)).toBe(300);
    expect(overtimeOf(300, plan(), false)).toBe(0);
  });
  it('gives the window of an on-duty day in Indian time', () => {
    expect(dutyWindow(TODAY, plan(), 'FULL_DAY')).toEqual({ in: new Date(`${TODAY}T09:30:00+05:30`), out: new Date(`${TODAY}T18:30:00+05:30`) });
    expect(dutyWindow(TODAY, plan(), 'FIRST_HALF').out).toEqual(new Date(`${TODAY}T14:00:00+05:30`));
  });
  it('lists dates over a month end', () => expect(eachDate('2026-12-30', '2027-01-02')).toHaveLength(4));
});

describe('work requests', () => {
  it('accepts a normal one and names what is wrong otherwise', () => {
    expect(codeOf({})).toBeNull();
    expect(codeOf({ reason: ' ' })).toBe('REASON_REQUIRED');
    expect(codeOf({ from: '2026-02-30', to: '2026-02-30' })).toBe('INVALID_DATE');
    expect(codeOf({ to: '2026-12-15' })).toBe('INVALID_RANGE');
    expect(codeOf({ to: '2027-02-15' })).toBe('TOO_LONG');
    expect(codeOf({ from: '2026-12-01' })).toBe('TOO_OLD');
    expect(codeOf({ from: '2026-12-01' }, DEFAULT_ATTENDANCE_RULES, false)).toBeNull();
    expect(codeOf({ to: '2026-12-17', dayPart: 'FIRST_HALF' })).toBe('HALF_OF_MANY');
    expect(codeOf({}, normalizeRules({ wfh: { enabled: false } }))).toBe('KIND_OFF');
  });
  it('checks a partial day', () => {
    const p = { kind: 'partial_day', partialKind: 'late_arrival', minutes: 60 } as const;
    expect(codeOf(p)).toBeNull();
    expect(codeOf({ ...p, partialKind: null })).toBe('PARTIAL_KIND');
    expect(codeOf({ ...p, minutes: 121 })).toBe('MINUTES_MAX');
    expect(codeOf({ ...p, partialKind: 'time_off' })).toBe('START_TIME');
    expect(codeOf({ ...p, partialKind: 'time_off', startTime: '15:00' })).toBeNull();
  });
  it('allows overtime only for a finished day', () => {
    expect(codeOf({ kind: 'overtime', minutes: 60 })).toBe('NOT_FINISHED');
    expect(codeOf({ kind: 'overtime', from: '2026-12-15', minutes: 10 })).toBe('MINUTES_MIN');
    expect(codeOf({ kind: 'overtime', from: '2026-12-15', minutes: 60 })).toBeNull();
  });
  it('finds two requests for the same time', () => {
    const open = [{ request_no: 'REQ-1', kind: 'wfh' as const, from_date: TODAY, to_date: TODAY, day_part: 'FIRST_HALF' as const, status: 'approved' }];
    expect(findClash(req({ kind: 'on_duty' }), open)?.request_no).toBe('REQ-1');
    expect(findClash(req({ kind: 'on_duty', dayPart: 'SECOND_HALF' }), open)).toBeNull();
    expect(findClash(req({ kind: 'partial_day' }), open)).toBeNull();
    expect(findClash(req({}), [{ ...open[0], status: 'rejected' }])).toBeNull();
  });
  it('keeps the monthly limit', () => {
    expect(checkMonthlyLimit('partial_day', 1, 2, DEFAULT_ATTENDANCE_RULES)).toBeNull();
    expect(checkMonthlyLimit('partial_day', 1, 3, DEFAULT_ATTENDANCE_RULES)?.message).toContain('3 times a month and you have 0 left');
    expect(checkMonthlyLimit('wfh', 20, 20, DEFAULT_ATTENDANCE_RULES)).toBeNull();
  });
  it('says minutes', () => expect([sayMinutes(45), sayMinutes(60), sayMinutes(95)]).toEqual(['45 min', '1 h', '1 h 35 min']));
});

describe('device punches', () => {
  const t = (h: string) => new Date(`${TODAY}T${h}:00+05:30`);
  it('reads in, out, in, out', () => {
    expect(dayFromPunches([t('18:30'), t('09:30'), t('14:00'), t('13:00')])).toEqual({ checkIn: t('09:30'), checkOut: t('18:30'), gaps: [{ start: t('13:00'), end: t('14:00') }] });
  });
  it('is still in after an odd number', () => {
    expect(dayFromPunches([t('09:30'), t('13:00'), t('14:00')])).toMatchObject({ checkOut: null, gaps: [{ start: t('13:00'), end: t('14:00') }] });
    expect(dayFromPunches([])).toBeNull();
  });
  it('takes a double touch as one', () => {
    expect(dayFromPunches([t('09:30'), new Date(t('09:30').getTime() + 5000)])).toMatchObject({ checkOut: null, gaps: [] });
  });
});
