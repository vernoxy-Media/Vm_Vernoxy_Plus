import {
  applyRemainingEstimateChange,
  canEditTaskEstimates,
  computeEffectiveRemainingMinutes,
  isTaskOverEstimate,
  shouldTriggerOverrunAlert,
} from './time-tracking-rules';

describe('time-tracking-rules', () => {
  describe('computeEffectiveRemainingMinutes', () => {
    it('uses explicit remaining_estimate_minutes when present and floors at 0', () => {
      expect(
        computeEffectiveRemainingMinutes({
          allocated_minutes: 120,
          remaining_estimate_minutes: 45,
          actual_minutes: 100,
        }),
      ).toBe(45);
      expect(
        computeEffectiveRemainingMinutes({
          allocated_minutes: 120,
          remaining_estimate_minutes: -10,
          actual_minutes: 10,
        }),
      ).toBe(0);
    });

    it('calculates max(original - actual, 0) when remaining_estimate_minutes is null', () => {
      expect(
        computeEffectiveRemainingMinutes({
          allocated_minutes: 120,
          remaining_estimate_minutes: null,
          actual_minutes: 30,
        }),
      ).toBe(90);
      expect(
        computeEffectiveRemainingMinutes({
          allocated_minutes: 120,
          remaining_estimate_minutes: null,
          actual_minutes: 160,
        }),
      ).toBe(0);
    });

    it('returns 0 when both original and remaining are null', () => {
      expect(
        computeEffectiveRemainingMinutes({
          allocated_minutes: null,
          remaining_estimate_minutes: null,
          actual_minutes: 50,
        }),
      ).toBe(0);
    });
  });

  describe('applyRemainingEstimateChange', () => {
    it('freezes effective remaining when mode is leave and remaining is null', () => {
      expect(
        applyRemainingEstimateChange({
          allocated_minutes: 180,
          current_remaining_minutes: null,
          current_actual_minutes: 60,
          mode: 'leave',
          delta_minutes: 30,
        }),
      ).toBe(120);
    });

    it('keeps existing explicit remaining untouched when mode is leave', () => {
      expect(
        applyRemainingEstimateChange({
          allocated_minutes: 180,
          current_remaining_minutes: 75,
          current_actual_minutes: 60,
          mode: 'leave',
          delta_minutes: 30,
        }),
      ).toBe(75);
    });

    it('sets explicit remaining clamped to >= 0 when mode is set', () => {
      expect(
        applyRemainingEstimateChange({
          allocated_minutes: 180,
          current_remaining_minutes: 75,
          current_actual_minutes: 60,
          mode: 'set',
          delta_minutes: 30,
          set_minutes: 40,
        }),
      ).toBe(40);
      expect(
        applyRemainingEstimateChange({
          allocated_minutes: 180,
          current_remaining_minutes: 75,
          current_actual_minutes: 60,
          mode: 'set',
          delta_minutes: 30,
          set_minutes: -5,
        }),
      ).toBe(0);
    });

    it('adjusts explicit remaining on add, edit difference, and delete (never below 0)', () => {
      // Log +30m when remaining is 50m -> 20m
      expect(
        applyRemainingEstimateChange({
          allocated_minutes: 120,
          current_remaining_minutes: 50,
          current_actual_minutes: 70,
          mode: 'auto',
          delta_minutes: 30,
        }),
      ).toBe(20);
      // Log +50m when remaining is 20m -> 0m (floor)
      expect(
        applyRemainingEstimateChange({
          allocated_minutes: 120,
          current_remaining_minutes: 20,
          current_actual_minutes: 100,
          mode: 'auto',
          delta_minutes: 50,
        }),
      ).toBe(0);
      // Delete 30m log -> delta -30 -> adds 30m back
      expect(
        applyRemainingEstimateChange({
          allocated_minutes: 120,
          current_remaining_minutes: 20,
          current_actual_minutes: 100,
          mode: 'auto',
          delta_minutes: -30,
        }),
      ).toBe(50);
    });

    it('keeps null in auto mode when remaining was null so dynamic max(orig - actual, 0) applies', () => {
      expect(
        applyRemainingEstimateChange({
          allocated_minutes: 120,
          current_remaining_minutes: null,
          current_actual_minutes: 30,
          mode: 'auto',
          delta_minutes: 30,
        }),
      ).toBeNull();
    });
  });

  describe('overrun checks', () => {
    it('detects overrun only when allocated > 0 and actual > allocated', () => {
      expect(isTaskOverEstimate({ allocated_minutes: null, actual_minutes: 100 })).toBe(false);
      expect(isTaskOverEstimate({ allocated_minutes: 60, actual_minutes: 60 })).toBe(false);
      expect(isTaskOverEstimate({ allocated_minutes: 60, actual_minutes: 61 })).toBe(true);
    });

    it('triggers overrun alert once when overrun_notified_at is null', () => {
      expect(
        shouldTriggerOverrunAlert({
          allocated_minutes: 60,
          actual_minutes: 90,
          overrun_notified_at: null,
        }),
      ).toBe(true);
      expect(
        shouldTriggerOverrunAlert({
          allocated_minutes: 60,
          actual_minutes: 90,
          overrun_notified_at: new Date(),
        }),
      ).toBe(false);
    });
  });

  describe('canEditTaskEstimates', () => {
    const base = {
      isAdmin: false,
      projectManagerId: 10,
      leadEmployeeId: 20,
      assigneeIds: [30],
      qaAssigneeId: 40,
    };

    it('allows admin, PM, lead, and assignees to edit original and remaining', () => {
      expect(canEditTaskEstimates({ ...base, isAdmin: true, actorEmpId: 99, field: 'original' })).toBe(true);
      expect(canEditTaskEstimates({ ...base, actorEmpId: 10, field: 'original' })).toBe(true);
      expect(canEditTaskEstimates({ ...base, actorEmpId: 20, field: 'remaining' })).toBe(true);
      expect(canEditTaskEstimates({ ...base, actorEmpId: 30, field: 'original' })).toBe(true);
    });

    it('restricts QA-only assignee to qa estimate only', () => {
      expect(canEditTaskEstimates({ ...base, actorEmpId: 40, field: 'qa' })).toBe(true);
      expect(canEditTaskEstimates({ ...base, actorEmpId: 40, field: 'original' })).toBe(false);
      expect(canEditTaskEstimates({ ...base, actorEmpId: 40, field: 'remaining' })).toBe(false);
    });

    it('denies unrelated employee', () => {
      expect(canEditTaskEstimates({ ...base, actorEmpId: 99, field: 'qa' })).toBe(false);
    });
  });
});
