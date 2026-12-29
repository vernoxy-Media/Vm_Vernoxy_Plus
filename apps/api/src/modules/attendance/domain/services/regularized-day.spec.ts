import { computeRegularizedDay } from './regularized-day';

const at = (t: string) => new Date(`2026-11-14T${t}:00+05:30`);
const hours = { fullDayMinutes: 480, halfDayMinutes: 240, graceMinutes: 0 };

describe('computeRegularizedDay', () => {
  it('takes the breaks off the hours', () => {
    const r = computeRegularizedDay(at('09:30'), at('18:00'), [{ breakId: 1, startedAt: at('13:00'), endedAt: at('14:00') }], hours);
    expect(r).toMatchObject({ breakMinutes: 60, productionMinutes: 450, dayStatus: 'half_day' });
  });
  it('uses the hours of the employee, not a fixed 8 and 4', () => {
    const six = { fullDayMinutes: 360, halfDayMinutes: 180, graceMinutes: 0 };
    expect(computeRegularizedDay(at('10:00'), at('16:00'), [], six).dayStatus).toBe('present');
    expect(computeRegularizedDay(at('10:00'), at('16:00'), [], hours).dayStatus).toBe('half_day');
  });
  it('ends a break that was left running at the corrected check-out', () => {
    const r = computeRegularizedDay(at('09:30'), at('18:30'), [{ breakId: 5, startedAt: at('18:00'), endedAt: null }], hours);
    expect(r).toMatchObject({ breaksToClose: [5], breaksToRemove: [], breakMinutes: 30, productionMinutes: 510, dayStatus: 'present' });
  });
  it('drops an open break that began after the corrected check-out', () => {
    const r = computeRegularizedDay(at('09:30'), at('18:30'), [{ breakId: 5, startedAt: at('18:45'), endedAt: null }], hours);
    expect(r).toMatchObject({ breaksToClose: [], breaksToRemove: [5], breakMinutes: 0, productionMinutes: 540 });
  });
  it('counts only the part of a break inside the day, and never a clocked-out gap as a break', () => {
    const r = computeRegularizedDay(at('10:00'), at('18:00'), [
      { breakId: 1, startedAt: at('09:45'), endedAt: at('10:15') },
      { breakId: 2, startedAt: at('15:00'), endedAt: at('16:00'), breakType: 'Clocked out' },
    ], hours);
    expect(r).toMatchObject({ breakMinutes: 15, productionMinutes: 405 });
  });
  it('stays incomplete without a check-out', () => {
    expect(computeRegularizedDay(at('09:30'), null, [], hours)).toMatchObject({ dayStatus: 'incomplete', productionMinutes: 0 });
  });
});
