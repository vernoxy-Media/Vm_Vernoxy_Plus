import { AssigneeValidationError } from '../errors/task.errors';
import {
  computeStoryPointsSummary,
  formatStoryPointsHistory,
  parseStoryPoints,
} from './story-points';

describe('story-points domain rules', () => {
  describe('parseStoryPoints', () => {
    it('accepts undefined, null, empty string, 0, decimals up to 1 place, and 999.9', () => {
      expect(parseStoryPoints(undefined)).toBeUndefined();
      expect(parseStoryPoints(null)).toBeNull();
      expect(parseStoryPoints('')).toBeNull();
      expect(parseStoryPoints(0)).toBe(0);
      expect(parseStoryPoints('3.5')).toBe(3.5);
      expect(parseStoryPoints(999.9)).toBe(999.9);
    });

    it('rejects negative values, values over 999.9, more than 1 decimal place, and non-numbers', () => {
      expect(() => parseStoryPoints(-1)).toThrow(AssigneeValidationError);
      expect(() => parseStoryPoints(1000)).toThrow(AssigneeValidationError);
      expect(() => parseStoryPoints(3.25)).toThrow(AssigneeValidationError);
      expect(() => parseStoryPoints('abc')).toThrow(AssigneeValidationError);
    });
  });

  describe('formatStoryPointsHistory', () => {
    it('formats change note with None when empty and returns null when unchanged', () => {
      expect(formatStoryPointsHistory(null, 5)).toBe('Story points: None → 5');
      expect(formatStoryPointsHistory(3, 5)).toBe('Story points: 3 → 5');
      expect(formatStoryPointsHistory(5, null)).toBe('Story points: 5 → None');
      expect(formatStoryPointsHistory(5, 5)).toBeNull();
      expect(formatStoryPointsHistory(null, undefined)).toBeNull();
    });
  });

  describe('computeStoryPointsSummary', () => {
    it('sums parent tasks only by stage category and ignores sub-tasks', () => {
      const summary = computeStoryPointsSummary([
        { parent_task_id: null, stage: 'assigned', story_points: 3 },
        { parent_task_id: null, stage: 'hold', story_points: 2 },
        { parent_task_id: null, stage: 'in_progress', story_points: 5 },
        { parent_task_id: null, stage: 'in_qa', story_points: 1.5 },
        { parent_task_id: null, stage: 'requested', story_points: 0.5 },
        { parent_task_id: null, stage: 'completed', story_points: 8 },
        // Sub-tasks must NOT be double-counted in sprint/backlog totals
        { parent_task_id: 101, stage: 'assigned', story_points: 13 },
        { parent_task_id: 101, stage: 'completed', story_points: 21 },
        // Null story points ignored cleanly
        { parent_task_id: null, stage: 'assigned', story_points: null },
      ]);

      expect(summary).toEqual({
        points_total: 20,
        points_todo: 5,
        points_in_progress: 7,
        points_done: 8,
      });
    });
  });
});
