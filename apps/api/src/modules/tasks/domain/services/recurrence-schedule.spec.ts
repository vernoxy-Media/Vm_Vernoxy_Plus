import {
  computeNextNDates,
  findNextOccurrenceOnOrAfter,
  formatRecurrenceSummary,
  pickLatestMissedAndNextRun,
} from './recurrence-schedule';

describe('recurrence-schedule', () => {
  it('calculates daily, weekly, monthly, and last-day-of-month occurrences', () => {
    // Every 2 days
    expect(
      computeNextNDates(
        {
          frequency: 'daily',
          interval_count: 2,
          days_of_week: null,
          day_of_month: null,
          is_last_day_of_month: false,
          start_date: '2027-01-01',
          end_type: 'never',
          end_date: null,
          max_occurrences: null,
          occurrences_created: 0,
          next_run_date: '2027-01-01',
        },
        3,
      ),
    ).toEqual(['2027-01-01', '2027-01-03', '2027-01-05']);

    // Weekly Mon (1) & Thu (4)
    expect(
      computeNextNDates(
        {
          frequency: 'weekly',
          interval_count: 1,
          days_of_week: [1, 4],
          day_of_month: null,
          is_last_day_of_month: false,
          start_date: '2027-01-01', // Friday
          end_type: 'after_count',
          end_date: null,
          max_occurrences: 10,
          occurrences_created: 0,
          next_run_date: '2027-01-01',
        },
        3,
      ),
    ).toEqual(['2027-01-04', '2027-01-07', '2027-01-11']);

    // Last day of month (handles Feb 28 / 29 & 30/31)
    expect(
      computeNextNDates(
        {
          frequency: 'monthly',
          interval_count: 1,
          days_of_week: null,
          day_of_month: null,
          is_last_day_of_month: true,
          start_date: '2027-01-31',
          end_type: 'never',
          end_date: null,
          max_occurrences: null,
          occurrences_created: 0,
          next_run_date: '2027-01-31',
        },
        3,
      ),
    ).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
  });

  it('respects end_date and max_occurrences', () => {
    expect(
      computeNextNDates(
        {
          frequency: 'daily',
          interval_count: 1,
          days_of_week: null,
          day_of_month: null,
          is_last_day_of_month: false,
          start_date: '2027-01-01',
          end_type: 'on_date',
          end_date: '2027-01-02',
          max_occurrences: null,
          occurrences_created: 0,
          next_run_date: '2027-01-01',
        },
        3,
      ),
    ).toEqual(['2027-01-01', '2027-01-02']);

    expect(
      findNextOccurrenceOnOrAfter(
        {
          frequency: 'daily',
          interval_count: 1,
          days_of_week: null,
          day_of_month: null,
          is_last_day_of_month: false,
          start_date: '2027-01-01',
          end_type: 'on_date',
          end_date: '2027-01-02',
        },
        '2027-01-03',
      ),
    ).toBeNull();
  });

  it('picks only the latest missed occurrence when server was down (no flood)', () => {
    const res = pickLatestMissedAndNextRun(
      {
        frequency: 'daily',
        interval_count: 1,
        days_of_week: null,
        day_of_month: null,
        is_last_day_of_month: false,
        start_date: '2027-01-01',
        end_type: 'never',
        end_date: null,
        max_occurrences: null,
        occurrences_created: 0,
        next_run_date: '2027-01-01',
      },
      '2027-01-05',
    );
    expect(res).toEqual({
      latestMissedDate: '2027-01-05',
      nextRunDate: '2027-01-06',
      completed: false,
    });
  });

  it('formats plain-language summary', () => {
    const txt = formatRecurrenceSummary({
      frequency: 'weekly',
      interval_count: 1,
      days_of_week: [1, 4],
      day_of_month: null,
      is_last_day_of_month: false,
      start_date: '2027-01-01',
      end_type: 'after_count',
      end_date: null,
      max_occurrences: 10,
    });
    expect(txt).toBe('Every Monday and Thursday, from 1 Jan 2027, 10 times');
  });
});
