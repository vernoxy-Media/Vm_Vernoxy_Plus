import { useCallback, useEffect, useMemo, useState } from 'react';

const DEFAULT_LEAVE_MESSAGE =
  'You have unsaved changes. Are you sure you want to leave without saving?';

/** Deeply compares two JSON-like values (primitives, arrays, plain objects). */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== typeof b) return false;
  if (typeof a !== 'object') return false;

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) return false;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }

  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA);
  const keysB = Object.keys(objB);
  if (keysA.length !== keysB.length) return false;

  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(objB, key)) return false;
    if (!deepEqual(objA[key], objB[key])) return false;
  }
  return true;
}

function cloneSnapshot<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

export interface UseUnsavedChangesOptions<T> {
  /** Current form values to compare against the saved baseline. */
  value: T;
  /** Whether change tracking is active (defaults to true). */
  enabled?: boolean;
  /** Confirmation message shown when leaving with unsaved changes. */
  message?: string;
}

export interface UseUnsavedChangesResult<T> {
  /** True when a baseline has been set and the current value differs from it. */
  isDirty: boolean;
  /** True once a baseline snapshot has been captured. */
  hasBaseline: boolean;
  /** Captures a new baseline snapshot (e.g. on initial load or after a successful save). */
  resetBaseline: (snapshot: T) => void;
  /** Updates specific fields in the existing baseline (e.g. after editor HTML normalization on load). */
  patchBaseline: (partial: Partial<T>) => void;
  /** Prompts for confirmation when there are unsaved changes; returns true if navigation may proceed. */
  confirmLeave: () => boolean;
}

/**
 * Shared hook to track unsaved form edits against a captured baseline,
 * warn on browser tab close/reload, and guard Back/Cancel navigation.
 */
export function useUnsavedChanges<T>({
  value,
  enabled = true,
  message = DEFAULT_LEAVE_MESSAGE,
}: UseUnsavedChangesOptions<T>): UseUnsavedChangesResult<T> {
  const [baseline, setBaseline] = useState<T | null>(null);

  const hasBaseline = baseline !== null;

  const isDirty = useMemo(() => {
    if (!enabled || baseline === null) return false;
    return !deepEqual(value, baseline);
  }, [enabled, baseline, value]);

  const resetBaseline = useCallback((snapshot: T) => {
    setBaseline(cloneSnapshot(snapshot));
  }, []);

  const patchBaseline = useCallback((partial: Partial<T>) => {
    setBaseline((prev) => {
      if (prev === null || typeof prev !== 'object' || Array.isArray(prev)) {
        return prev;
      }
      return cloneSnapshot({ ...prev, ...partial });
    });
  }, []);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isDirty]);

  const confirmLeave = useCallback(() => {
    if (!isDirty) return true;
    return window.confirm(message);
  }, [isDirty, message]);

  return {
    isDirty,
    hasBaseline,
    resetBaseline,
    patchBaseline,
    confirmLeave,
  };
}
