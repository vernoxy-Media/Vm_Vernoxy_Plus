import React from 'react';
import { OctagonAlert } from 'lucide-react';
import { formatBlockedTooltip } from '../utils/task-links';

export interface BlockedBadgeProps {
  isBlocked?: boolean;
  blockedByCodes?: string[] | null;
  compact?: boolean;
}

export const BlockedBadge: React.FC<BlockedBadgeProps> = ({
  isBlocked,
  blockedByCodes,
  compact = true,
}) => {
  if (!isBlocked && !(blockedByCodes && blockedByCodes.length > 0)) return null;
  const tip = formatBlockedTooltip(blockedByCodes);
  return (
    <span
      title={tip}
      aria-label={tip}
      className="inline-flex shrink-0 items-center gap-1 rounded-[3px] bg-[#FFEBE6] px-1 py-0.5 text-[11px] font-semibold text-[#BF2600]"
    >
      <OctagonAlert className="h-3.5 w-3.5 shrink-0 text-[#DE350B]" />
      {!compact && <span>Blocked</span>}
    </span>
  );
};
