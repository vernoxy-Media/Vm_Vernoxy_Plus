import { notJoinedYet } from './attendance-analytics';

describe('notJoinedYet', () => {
  const emp = { joining_date: new Date('2026-12-10T00:00:00Z') };
  it('is true only before the joining date', () => {
    expect(notJoinedYet(emp, '2026-12-09')).toBe(true);
    expect(notJoinedYet(emp, '2026-12-10')).toBe(false);
    expect(notJoinedYet({ joining_date: null }, '2026-12-09')).toBe(false);
  });
});
