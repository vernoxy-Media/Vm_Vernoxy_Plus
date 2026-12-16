import React, { useEffect, useRef, useState } from 'react';
import { customFetch } from '@vernoxy-pulse/api-client';
import { Pencil, X } from 'lucide-react';
import {
  STORY_POINTS_MAX,
  STORY_POINTS_MIN,
  STORY_POINT_SUGGESTIONS,
  formatStoryPoints,
  parseStoryPointsInput,
} from '../utils/story-points';

export interface StoryPointsFieldProps {
  taskId: number;
  value: number | string | null | undefined;
  canEdit: boolean;
  onUpdated?: (next: number | null) => void | Promise<void>;
}

/**
 * Jira-style inline Story Points editor:
 * - Admin, project PM, assignees, lead and QA: click to edit, number input + quick chips 1 2 3 5 8 13 21,
 *   Enter/blur saves optimistically, Esc cancels.
 * - Everyone else: read-only display.
 */
export const StoryPointsField: React.FC<StoryPointsFieldProps> = ({
  taskId,
  value,
  canEdit,
  onUpdated,
}) => {
  const normalizedProp = parseStoryPointsInput(value).value;
  const [displayValue, setDisplayValue] = useState<number | null>(normalizedProp);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string>(formatStoryPoints(normalizedProp));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDisplayValue(normalizedProp);
    if (!editing) {
      setDraft(formatStoryPoints(normalizedProp));
    }
  }, [normalizedProp, editing]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const commit = async (rawValue: string | number | null) => {
    const parsed = parseStoryPointsInput(rawValue);
    if (!parsed.valid) {
      setError(parsed.error ?? 'Invalid story points');
      return;
    }

    setError(null);
    setEditing(false);

    if (parsed.value === displayValue) {
      setDraft(formatStoryPoints(displayValue));
      return;
    }

    const previous = displayValue;
    setDisplayValue(parsed.value);
    setDraft(formatStoryPoints(parsed.value));
    setSaving(true);
    try {
      // Team endpoint: assignees, lead and QA may estimate too (Jira-style), not only Admin/PM
      await customFetch(`/api/v1/tasks/${taskId}/story-points`, {
        method: 'PATCH',
        body: JSON.stringify({ story_points: parsed.value }),
        headers: { 'Content-Type': 'application/json' },
      });
      await onUpdated?.(parsed.value);
    } catch (err: unknown) {
      setDisplayValue(previous);
      setDraft(formatStoryPoints(previous));
      const e = err as { detail?: string; message?: string } | null;
      setError(e?.detail || e?.message || 'Failed to save story points');
    } finally {
      setSaving(false);
    }
  };

  const formatted = formatStoryPoints(displayValue);

  if (!canEdit) {
    return formatted ? (
      <span
        data-testid="story-points-readonly"
        className="inline-flex h-5 min-w-[24px] items-center justify-center rounded-full bg-[#DFE1E6] px-2 text-[12px] font-semibold tabular-nums text-[#42526E]"
      >
        {formatted}
      </span>
    ) : (
      <span data-testid="story-points-readonly" className="text-[#7A869A]">
        None
      </span>
    );
  }

  if (!editing) {
    return (
      <div className="space-y-1">
        <button
          type="button"
          onClick={() => {
            cancelRef.current = false;
            setError(null);
            setDraft(formatStoryPoints(displayValue));
            setEditing(true);
          }}
          disabled={saving}
          aria-label="Edit story points"
          data-testid="story-points-trigger"
          className="group -ml-1.5 inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] px-1.5 py-0.5 text-left transition hover:bg-[#EBECF0]"
        >
          {formatted ? (
            <span className="inline-flex h-5 min-w-[24px] items-center justify-center rounded-full bg-[#DFE1E6] px-2 text-[12px] font-semibold tabular-nums text-[#172B4D]">
              {formatted}
            </span>
          ) : (
            <span className="text-[#7A869A]">None</span>
          )}
          <Pencil className="h-3 w-3 text-[#7A869A] opacity-0 transition group-hover:opacity-100" />
        </button>
        {error && (
          <p role="alert" className="text-[12px] text-[#BF2600]">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1">
        <input
          ref={inputRef}
          type="number"
          step="0.5"
          min={STORY_POINTS_MIN}
          max={STORY_POINTS_MAX}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (error) setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void commit(draft);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              e.nativeEvent.stopPropagation();
              cancelRef.current = true;
              setError(null);
              setDraft(formatStoryPoints(displayValue));
              setEditing(false);
            }
          }}
          onBlur={() => {
            if (cancelRef.current) {
              cancelRef.current = false;
              return;
            }
            void commit(draft);
          }}
          placeholder="None"
          aria-label="Story points estimate"
          data-testid="story-points-input"
          className="h-7 w-24 rounded-[3px] border-2 border-[color:var(--ac-400,#4C9AFF)] bg-white px-2 text-[13px] tabular-nums text-[#172B4D] focus:outline-none"
        />
        {displayValue !== null && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void commit(null)}
            title="Clear story points"
            aria-label="Clear story points"
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[3px] text-[#5E6C84] hover:bg-[#EBECF0] hover:text-[#172B4D]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Story point quick picks">
        {STORY_POINT_SUGGESTIONS.map((pt) => (
          <button
            key={pt}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void commit(pt)}
            className={`h-5 min-w-[22px] cursor-pointer rounded-full px-1.5 text-[11px] font-semibold tabular-nums transition ${
              displayValue === pt
                ? 'bg-[color:var(--ac-main,#0052CC)] text-white'
                : 'bg-[#F4F5F7] text-[#42526E] hover:bg-[#DFE1E6]'
            }`}
          >
            {pt}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-[12px] text-[#BF2600]">
          {error}
        </p>
      )}
    </div>
  );
};
