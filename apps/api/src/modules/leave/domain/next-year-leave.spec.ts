import { expectedNextYearCredit, nextYearOpensOn } from './next-year-leave';

const yearly = { credit_frequency: 'YEARLY', days_per_year: 12 };
const monthly = { credit_frequency: 'MONTHLY', days_per_year: 18 };

describe('leave in the next leave year', () => {
  it('can be asked for up to 60 days ahead', () => {
    expect(nextYearOpensOn('2027-01-04', '2026-12-10', 1)).toBeNull();
    expect(nextYearOpensOn('2027-01-30', '2026-12-01', 1)).toBeNull();
    expect(nextYearOpensOn('2027-01-31', '2026-12-01', 1)).toBe('2026-12-02');
    expect(nextYearOpensOn('2028-02-01', '2026-12-10', 1)).toBe('2027-12-03');
  });

  it('never limits leave in the running year', () => {
    expect(nextYearOpensOn('2026-12-20', '2026-01-02', 1)).toBeNull();
    // April to March: January belongs to the year that is running in December.
    expect(nextYearOpensOn('2027-03-20', '2026-12-10', 4)).toBeNull();
  });

  it('counts the whole yearly credit', () => {
    expect(expectedNextYearCredit(yearly, '2027-01-04', '2026-12-10', 1)).toBe(12);
  });

  it('counts only the monthly credits written by the start of the leave', () => {
    expect(expectedNextYearCredit(monthly, '2027-01-04', '2026-12-10', 1)).toBe(1.5);
    expect(expectedNextYearCredit(monthly, '2027-02-01', '2026-12-10', 1)).toBe(3);
  });

  it('expects nothing for the running year, for comp-off and without a rule', () => {
    expect(expectedNextYearCredit(yearly, '2026-12-20', '2026-12-10', 1)).toBe(0);
    expect(expectedNextYearCredit(yearly, '2027-01-04', '2027-01-01', 1)).toBe(0);
    expect(expectedNextYearCredit({ credit_frequency: 'FROM_APPROVED_OT', days_per_year: null }, '2027-01-04', '2026-12-10', 1)).toBe(0);
    expect(expectedNextYearCredit(null, '2027-01-04', '2026-12-10', 1)).toBe(0);
  });
});
