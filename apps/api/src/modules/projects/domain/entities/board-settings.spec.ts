import {
  BoardSettingsValidationError,
  DEFAULT_CARD_FIELDS,
  defaultBoardSettings,
  validateAndNormalizeBoardSettings,
} from './board-settings.entity';

describe('board-settings domain rules', () => {
  it('returns sensible defaults when no row exists', () => {
    const def = defaultBoardSettings(42);
    expect(def.project_id).toBe(42);
    expect(def.swimlane).toBe('none');
    expect(def.wip_limits).toEqual({});
    expect(def.card_fields).toEqual([...DEFAULT_CARD_FIELDS]);
    expect(def.quick_filters).toEqual([]);
  });

  it('normalizes valid swimlane, wip_limits, card_fields, and quick_filters', () => {
    const res = validateAndNormalizeBoardSettings({
      swimlane: 'epic',
      wip_limits: { in_progress: 3, in_qa: null, assigned: 5 },
      card_fields: ['story_points', 'epic', 'story_points'],
      quick_filters: [
        { id: 'qf1', name: '  High Priority  ', criteria: { priority: 'high' } },
      ],
    });
    expect(res.swimlane).toBe('epic');
    expect(res.wip_limits).toEqual({ in_progress: 3, assigned: 5 });
    expect(res.card_fields).toEqual(['story_points', 'epic']);
    expect(res.quick_filters).toEqual([
      { id: 'qf1', name: 'High Priority', criteria: { priority: 'high' } },
    ]);
  });

  it('rejects invalid swimlane, non-positive WIP limit, unknown card field, and empty quick filter name', () => {
    expect(() =>
      validateAndNormalizeBoardSettings({ swimlane: 'component' }),
    ).toThrow(BoardSettingsValidationError);
    expect(() =>
      validateAndNormalizeBoardSettings({ wip_limits: { in_progress: 0 } }),
    ).toThrow(BoardSettingsValidationError);
    expect(() =>
      validateAndNormalizeBoardSettings({ card_fields: ['bogus'] }),
    ).toThrow(BoardSettingsValidationError);
    expect(() =>
      validateAndNormalizeBoardSettings({
        quick_filters: [{ id: '1', name: '   ', criteria: {} }],
      }),
    ).toThrow(BoardSettingsValidationError);
  });
});
