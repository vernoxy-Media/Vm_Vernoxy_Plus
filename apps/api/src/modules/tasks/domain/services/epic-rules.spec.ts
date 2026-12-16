import {
  computeEpicRollup,
  formatEpicHistory,
  normalizeEpicColor,
  normalizeEpicName,
  validateEpicDates,
} from './epic-rules';

describe('epic-rules', () => {
  it('validates epic names, hex colors, and date ranges', () => {
    expect(normalizeEpicName('  Auth & SSO  ')).toBe('Auth & SSO');
    expect(() => normalizeEpicName('   ')).toThrow();
    expect(() => normalizeEpicName('x'.repeat(151))).toThrow();

    expect(normalizeEpicColor()).toBe('#6554C0');
    expect(normalizeEpicColor('#0052cc')).toBe('#0052CC');
    expect(() => normalizeEpicColor('purple')).toThrow();

    expect(validateEpicDates('2026-01-01', '2026-01-10')).toEqual({
      start_date: '2026-01-01',
      due_date: '2026-01-10',
    });
    expect(() => validateEpicDates('2026-02-01', '2026-01-01')).toThrow();
  });

  it('computes epic issue and story point rollup from parent tasks only', () => {
    const rollup = computeEpicRollup([
      { parent_task_id: null, stage: 'completed', story_points: 5 },
      { parent_task_id: null, stage: 'in_progress', story_points: 3 },
      { parent_task_id: null, stage: 'assigned', story_points: 2 },
      { parent_task_id: 1, stage: 'completed', story_points: 8 },
    ]);
    expect(rollup).toEqual({
      total_issues: 3,
      done_issues: 1,
      points_total: 10,
      points_done: 5,
      points_todo: 2,
      points_in_progress: 3,
    });
  });

  it('formats epic assignment history strings cleanly', () => {
    expect(
      formatEpicHistory(null, { epic_key: 'PRJ-E1', name: 'Core' }),
    ).toBe('Epic: None → PRJ-E1 (Core)');
    expect(
      formatEpicHistory({ epic_key: 'PRJ-E1', name: 'Core' }, { epic_key: 'PRJ-E2', name: 'Billing' }),
    ).toBe('Epic: PRJ-E1 (Core) → PRJ-E2 (Billing)');
    expect(
      formatEpicHistory({ epic_key: 'PRJ-E1', name: 'Core' }, { epic_key: 'PRJ-E1', name: 'Core' }),
    ).toBeNull();
  });
});
