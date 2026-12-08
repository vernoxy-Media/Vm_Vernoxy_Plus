import React from 'react';
import { formatStoryPoints } from '../utils/story-points';

export interface StoryPointsBadgeProps {
  points: number | string | null | undefined;
  className?: string;
}

/** Compact Jira-style grey rounded pill showing a task's story points; hidden when empty. */
export const StoryPointsBadge: React.FC<StoryPointsBadgeProps> = ({ points, className = '' }) => {
  const formatted = formatStoryPoints(points);
  if (!formatted) return null;

  return (
    <span
      data-testid="story-points-badge"
      title={`Story points: ${formatted}`}
      aria-label={`${formatted} story points`}
      className={`inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#DFE1E6] px-1.5 text-[11px] font-semibold tabular-nums text-[#42526E] ${className}`}
    >
      {formatted}
    </span>
  );
};
