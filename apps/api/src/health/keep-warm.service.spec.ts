import { isWithinWindow, KeepWarmService, parseKeepWarmWindow } from './keep-warm.service';

// 2026-12-07 is a Monday. IST = UTC+05:30.
const ist = (isoLocal: string) => new Date(`${isoLocal}+05:30`);

describe('Keep-warm window', () => {
  const defaults = parseKeepWarmWindow({});

  it('defaults to Mon–Sat 09:00–21:00 IST', () => {
    expect(isWithinWindow(ist('2026-12-07T09:00:00'), defaults)).toBe(true);
    expect(isWithinWindow(ist('2026-12-07T20:59:00'), defaults)).toBe(true);
    expect(isWithinWindow(ist('2026-12-12T15:00:00'), defaults)).toBe(true); // Saturday
  });

  it('is closed before and after hours and on Sunday', () => {
    expect(isWithinWindow(ist('2026-12-07T08:59:00'), defaults)).toBe(false);
    expect(isWithinWindow(ist('2026-12-07T21:00:00'), defaults)).toBe(false);
    expect(isWithinWindow(ist('2026-12-13T12:00:00'), defaults)).toBe(false); // Sunday
  });

  it('reads the time in the configured zone, not the server zone', () => {
    // 04:00 UTC = 09:30 IST, inside the window, though 04:00 itself is not.
    expect(isWithinWindow(new Date('2026-12-07T04:00:00Z'), defaults)).toBe(true);
  });

  it('supports windows that cross midnight', () => {
    const w = parseKeepWarmWindow({ KEEP_WARM_HOURS: '20:00-02:00', KEEP_WARM_DAYS: '1' });
    expect(isWithinWindow(ist('2026-12-07T23:00:00'), w)).toBe(true); // Monday night
    expect(isWithinWindow(ist('2026-12-08T01:00:00'), w)).toBe(true); // still Monday's window
    expect(isWithinWindow(ist('2026-12-08T03:00:00'), w)).toBe(false);
    expect(isWithinWindow(ist('2026-12-08T23:00:00'), w)).toBe(false); // Tuesday is not a window day
  });

  it('parses day lists and rejects bad settings', () => {
    expect([...parseKeepWarmWindow({ KEEP_WARM_DAYS: '1,3,5-6' }).days]).toEqual([1, 3, 5, 6]);
    expect(() => parseKeepWarmWindow({ KEEP_WARM_HOURS: '9-21' })).toThrow();
    expect(() => parseKeepWarmWindow({ KEEP_WARM_DAYS: '0-8' })).toThrow();
    expect(() => parseKeepWarmWindow({ KEEP_WARM_TZ: 'Mars/Base' })).toThrow();
  });

  it('runs only on Render and can be switched off', () => {
    const render = { RENDER: 'true', RENDER_EXTERNAL_URL: 'https://x.onrender.com' };
    expect(KeepWarmService.enabled(render)).toBe(true);
    expect(KeepWarmService.enabled({})).toBe(false);
    expect(KeepWarmService.enabled({ ...render, KEEP_WARM: 'false' })).toBe(false);
    expect(KeepWarmService.enabled({ ...render, NODE_ENV: 'test' })).toBe(false);
  });
});
