import {
  formatFilenameDate,
  formatIstDate,
  formatIstDateTime,
  formatUtcDate,
  formatYmdToDDMMYYYY,
  formatYmdToFilenameDate,
  parseImportDateParts,
  parseImportDateUtc,
} from './transfer-date';

describe('transfer-date shared parser and formatter', () => {
  describe('parseImportDateParts', () => {
    it('reads 05/06/2026 day-first as 5 June 2026', () => {
      expect(parseImportDateParts('05/06/2026')).toEqual({ y: 2026, m: 6, d: 5 });
    });

    it('accepts 31/12/2026 and leap-day 29/02/2028', () => {
      expect(parseImportDateParts('31/12/2026')).toEqual({ y: 2026, m: 12, d: 31 });
      expect(parseImportDateParts('29/02/2028')).toEqual({ y: 2028, m: 2, d: 29 });
    });

    it('rejects impossible dates such as 29/02/2026 and 31/02/2026', () => {
      expect(parseImportDateParts('29/02/2026')).toBeNull();
      expect(parseImportDateParts('31/02/2026')).toBeNull();
      expect(parseImportDateParts('31/04/2026')).toBeNull();
      expect(parseImportDateParts('00/06/2026')).toBeNull();
    });

    it('continues accepting YYYY-MM-DD, DD-MM-YYYY, and named months', () => {
      expect(parseImportDateParts('2026-06-05')).toEqual({ y: 2026, m: 6, d: 5 });
      expect(parseImportDateParts('05-06-2026')).toEqual({ y: 2026, m: 6, d: 5 });
      expect(parseImportDateParts('20-Nov-2026')).toEqual({ y: 2026, m: 11, d: 20 });
      expect(parseImportDateParts('5 Jun 2026')).toEqual({ y: 2026, m: 6, d: 5 });
    });

    it('strips optional time suffix when allowTimeSuffix is true', () => {
      expect(parseImportDateParts('05/06/2026 14:30', { allowTimeSuffix: true })).toEqual({ y: 2026, m: 6, d: 5 });
      expect(parseImportDateParts('05/06/2026 14:30', { allowTimeSuffix: false })).toBeNull();
    });
  });

  describe('parseImportDateUtc', () => {
    it('returns UTC midnight Date for valid dates and null for invalid', () => {
      expect(parseImportDateUtc('05/06/2026')?.toISOString()).toBe('2026-06-05T00:00:00.000Z');
      expect(parseImportDateUtc('29/02/2028')?.toISOString()).toBe('2028-02-29T00:00:00.000Z');
      expect(parseImportDateUtc('29/02/2026')).toBeNull();
    });
  });

  describe('formatters', () => {
    it('formats IST dates as DD/MM/YYYY and date-times as DD/MM/YYYY HH:mm', () => {
      // 2026-06-05T19:00:00Z = 2026-06-06 00:30 IST
      const utc = new Date('2026-06-05T19:00:00.000Z');
      expect(formatIstDate(utc)).toBe('06/06/2026');
      expect(formatIstDateTime(utc)).toBe('06/06/2026 00:30');
      expect(formatFilenameDate(utc)).toBe('06-06-2026');
    });

    it('formats UTC calendar dates as DD/MM/YYYY without timezone shift', () => {
      expect(formatUtcDate(new Date('2026-06-05T00:00:00.000Z'))).toBe('05/06/2026');
    });

    it('converts YYYY-MM-DD strings to DD/MM/YYYY and DD-MM-YYYY', () => {
      expect(formatYmdToDDMMYYYY('2026-06-05')).toBe('05/06/2026');
      expect(formatYmdToFilenameDate('2026-06-05')).toBe('05-06-2026');
    });
  });
});
