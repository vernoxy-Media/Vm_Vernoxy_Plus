import { parseDeviceTime } from './device-time';

const iso = (s: string) => parseDeviceTime(s)?.toISOString() ?? null;

describe('the time a device writes', () => {
  it('reads Indian time in the usual orders', () => {
    expect(iso('2026-11-14 09:31:05')).toBe('2026-11-14T04:01:05.000Z');
    expect(iso('2026-11-14T09:31')).toBe('2026-11-14T04:01:00.000Z');
    expect(iso('14/11/2026 09:31')).toBe('2026-11-14T04:01:00.000Z');
  });
  it('takes a time with a zone as it is', () => {
    expect(iso('2026-11-14T04:01:00Z')).toBe('2026-11-14T04:01:00.000Z');
  });
  it('refuses what is not a time instead of guessing', () => {
    for (const s of ['', 'yesterday', '2026-02-31 09:00', '2026-11-14 25:00', '2026-11-14']) expect(iso(s)).toBeNull();
  });
});
