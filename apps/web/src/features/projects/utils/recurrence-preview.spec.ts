import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatRecurrenceSummaryText,
  previewNextRecurrenceDates,
} from './recurrence-preview';

describe('recurrence-preview utils', () => {
  it('formats plain-language recurrence summary', () => {
    const summary = formatRecurrenceSummaryText({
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
    assert.equal(summary, 'Every Monday and Thursday, from 1 Jan 2027, 10 times');
  });

  it('computes next 3 dates for weekly and monthly last-day rules', () => {
    assert.deepEqual(
      previewNextRecurrenceDates({
        frequency: 'weekly',
        interval_count: 1,
        days_of_week: [1, 4],
        day_of_month: null,
        is_last_day_of_month: false,
        start_date: '2027-01-01',
        end_type: 'never',
        end_date: null,
        max_occurrences: null,
      }),
      ['2027-01-04', '2027-01-07', '2027-01-11'],
    );

    assert.deepEqual(
      previewNextRecurrenceDates({
        frequency: 'monthly',
        interval_count: 1,
        days_of_week: null,
        day_of_month: null,
        is_last_day_of_month: true,
        start_date: '2027-01-31',
        end_type: 'never',
        end_date: null,
        max_occurrences: null,
      }),
      ['2027-01-31', '2027-02-28', '2027-03-31'],
    );
  });
});
