import { ProcessTaskRecurrencesUseCase } from './task-recurrence.use-cases';
import type { TaskRecurrenceEntity } from '../../domain/entities/task-recurrence.entity';
import type { TaskRecurrenceRepositoryPort } from '../../domain/ports/task-recurrence.repository.port';

describe('ProcessTaskRecurrencesUseCase', () => {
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
