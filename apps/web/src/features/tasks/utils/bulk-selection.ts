export const MAX_BULK_SELECTION = 200;

export interface RangeSelectionResult {
  next: Set<number>;
  anchor: number | null;
  truncatedToLimit: boolean;
}

/**
 * Toggles a checkbox selection with Shift+click contiguous range selection across `orderedIds`.
 * Caps total selected items at `max` (default 200 matching API limit).
 */
export function applyRangeSelection(
  orderedIds: number[],
  current: Set<number>,
  anchorId: number | null,
  clickedId: number,
  shiftKey: boolean,
  max = MAX_BULK_SELECTION,
): RangeSelectionResult {
  const next = new Set(current);
  let truncatedToLimit = false;

  if (shiftKey && anchorId != null && anchorId !== clickedId) {
    const aIdx = orderedIds.indexOf(anchorId);
    const bIdx = orderedIds.indexOf(clickedId);
    if (aIdx !== -1 && bIdx !== -1) {
      const start = Math.min(aIdx, bIdx);
      const end = Math.max(aIdx, bIdx);
      const shouldSelect = !current.has(clickedId) || current.has(anchorId);
      for (let i = start; i <= end; i += 1) {
        const id = orderedIds[i]!;
        if (shouldSelect) {
          if (next.size >= max && !next.has(id)) {
            truncatedToLimit = true;
            break;
          }
          next.add(id);
        } else {
          next.delete(id);
        }
      }
      return { next, anchor: clickedId, truncatedToLimit };
    }
  }

  if (next.has(clickedId)) {
    next.delete(clickedId);
  } else {
    if (next.size >= max) {
      return { next, anchor: anchorId, truncatedToLimit: true };
    }
    next.add(clickedId);
  }
  return { next, anchor: clickedId, truncatedToLimit };
}

/**
 * Selects all `targetIds` (or unselects all `targetIds` if every eligible item is already selected),
 * respecting the maximum selection cap.
 */
export function toggleGroupSelection(
  targetIds: number[],
  current: Set<number>,
  max = MAX_BULK_SELECTION,
): { next: Set<number>; truncatedToLimit: boolean } {
  const next = new Set(current);
  let truncatedToLimit = false;
  const allSelected = targetIds.length > 0 && targetIds.every((id) => next.has(id));

  if (allSelected) {
    targetIds.forEach((id) => next.delete(id));
    return { next, truncatedToLimit: false };
  }

  for (const id of targetIds) {
    if (next.has(id)) continue;
    if (next.size >= max) {
      truncatedToLimit = true;
      break;
    }
    next.add(id);
  }
  return { next, truncatedToLimit };
}
