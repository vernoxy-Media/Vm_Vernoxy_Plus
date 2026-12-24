import {
  computeNextNDates,
  findNextOccurrenceOnOrAfter,
  formatRecurrenceSummary,
  pickLatestMissedAndNextRun,
} from './recurrence-schedule';
import { ProcessTaskRecurrencesUseCase } from '../../application/use-cases/task-recurrence.use-cases';
import type { TaskRecurrenceEntity } from '../entities/task-recurrence.entity';
import type { TaskRecurrenceRepositoryPort } from '../ports/task-recurrence.repository.port';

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

  it('isolates failing rules and prevents duplicate creation on same occurrenceDate', async () => {
    const seen = new Set<string>();
    const rule1: TaskRecurrenceEntity = {
      recurrence_id: 1,
      project_id: 10,
      template_task_id: 100,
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
      due_offset_days: 0,
      next_run_date: '2027-01-01',
      status: 'active',
      pause_reason: null,
      last_error: null,
      last_run_at: null,
      created_by: 1,
    };
    const rule2 = { ...rule1, recurrence_id: 2, template_task_id: 101 };

    const repo: Partial<TaskRecurrenceRepositoryPort> = {
      findDueActiveRules: async () => [rule1, rule2],
      recordRunError: async () => undefined,
      executeOccurrence: async ({ recurrence, occurrenceDate }) => {
        if (recurrence.recurrence_id === 1) throw new Error('Simulated DB error');
        const key = `${recurrence.recurrence_id}:${occurrenceDate}`;
        if (seen.has(key)) return { createdTaskId: null, skipped: true };
        seen.add(key);
        return { createdTaskId: 500, skipped: false };
      },
    };

    const uc = new ProcessTaskRecurrencesUseCase(repo as TaskRecurrenceRepositoryPort);
    const now = new Date('2027-01-01T06:00:00.000Z');
    const r1 = await uc.execute(now);
    const r2 = await uc.execute(now);

    expect(r1.errors).toHaveLength(1);
    expect(r1.createdTaskIds).toEqual([500]);
    expect(r2.createdTaskIds).toEqual([]);
  });
});
