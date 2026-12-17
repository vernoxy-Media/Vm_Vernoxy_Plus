import {
  DEFAULT_WORKING_HOURS,
  formatJiraDuration,
  normalizeWorkingHoursConfig,
  parseJiraDuration,
} from './duration-format';

describe('duration-format', () => {
  it('parses Jira durations using default 8h/d and 5d/w config', () => {
    expect(parseJiraDuration('1w 2d 3h 30m')).toEqual({
      valid: true,
      minutes: 5 * 8 * 60 + 2 * 8 * 60 + 3 * 60 + 30,
    });
    expect(parseJiraDuration('2h30m')).toEqual({ valid: true, minutes: 150 });
    expect(parseJiraDuration('90m')).toEqual({ valid: true, minutes: 90 });
    expect(parseJiraDuration('1.5h')).toEqual({ valid: true, minutes: 90 });
    expect(parseJiraDuration('90')).toEqual({ valid: true, minutes: 90 });
    expect(parseJiraDuration('')).toEqual({ valid: true, minutes: null });
    expect(parseJiraDuration(null)).toEqual({ valid: true, minutes: null });
  });

  it('respects custom working_hours_per_day and working_days_per_week', () => {
    const custom = { working_hours_per_day: 6, working_days_per_week: 4 };
    expect(parseJiraDuration('1d', { config: custom })).toEqual({ valid: true, minutes: 360 });
    expect(parseJiraDuration('1w', { config: custom })).toEqual({ valid: true, minutes: 1440 });
    expect(formatJiraDuration(360, custom)).toBe('1d');
    expect(formatJiraDuration(1440, custom)).toBe('1w');
    expect(formatJiraDuration(1440 + 360 + 90, custom)).toBe('1w 1d 1h 30m');
  });

  it('formats minutes compactly and drops zero units', () => {
    expect(formatJiraDuration(0, DEFAULT_WORKING_HOURS)).toBe('0m');
    expect(formatJiraDuration(null, DEFAULT_WORKING_HOURS, true)).toBe('');
    expect(formatJiraDuration(150, DEFAULT_WORKING_HOURS)).toBe('2h 30m');
    expect(formatJiraDuration(480, DEFAULT_WORKING_HOURS)).toBe('1d');
    expect(formatJiraDuration(2400, DEFAULT_WORKING_HOURS)).toBe('1w');
    expect(formatJiraDuration(2400 + 480 + 90, DEFAULT_WORKING_HOURS)).toBe('1w 1d 1h 30m');
  });

  it('rejects negative, zero (when disallowed), invalid tokens, and overflows clearly', () => {
    expect(parseJiraDuration('-30m').valid).toBe(false);
    expect(parseJiraDuration('0m').valid).toBe(false);
    expect(parseJiraDuration('0m', { allowZero: true })).toEqual({ valid: true, minutes: 0 });
    expect(parseJiraDuration('2h foo').valid).toBe(false);
    expect(parseJiraDuration('10s').valid).toBe(false);
    expect(parseJiraDuration('1.5x').valid).toBe(false);
    expect(parseJiraDuration('999999m', { maxMinutes: 14400 }).valid).toBe(false);
  });

  it('normalizes invalid config values safely back to defaults', () => {
    expect(normalizeWorkingHoursConfig({ working_hours_per_day: 0, working_days_per_week: 99 })).toEqual(
      DEFAULT_WORKING_HOURS,
    );
  });
});
