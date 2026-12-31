import React from 'react';
import { u } from '@/shared/utils/ui-scale';
import { Bookmark, Bug, Check, GitBranch } from 'lucide-react';
import { getIssueTypeMeta } from '../utils/issue-type';

export interface IssueTypeIconProps {
  code?: string | null;
  label?: string | null;
  parentTaskId?: number | null;
  size?: number;
  showLabel?: boolean;
  className?: string;
}

export const IssueTypeIcon: React.FC<IssueTypeIconProps> = ({
  code,
  label,
  parentTaskId,
  size = 16,
  showLabel = false,
  className = '',
}) => {
  const meta = getIssueTypeMeta({ code, label, parentTaskId });
  const iconPx = Math.max(9, Math.round(size * 0.65));

  const renderGlyph = () => {
    if (meta.code === 'story') {
      return <Bookmark style={{ width: u(iconPx), height: u(iconPx) }} className="fill-white text-white" strokeWidth={2.5} />;
    }
    if (meta.code === 'bug') {
      return <Bug style={{ width: u(iconPx), height: u(iconPx) }} className="text-white" strokeWidth={2.5} />;
    }
    if (meta.code === 'subtask') {
      return <GitBranch style={{ width: u(iconPx), height: u(iconPx) }} className="text-white" strokeWidth={2.8} />;
    }
    return <Check style={{ width: u(iconPx), height: u(iconPx) }} className="text-white" strokeWidth={3.5} />;
  };

  return (
    <span
      title={meta.label}
      className={`inline-flex shrink-0 items-center gap-1.5 ${className}`}
    >
      <span
        aria-label={meta.label}
        style={{ width: u(size), height: u(size), backgroundColor: meta.color }}
        className="inline-flex shrink-0 items-center justify-center rounded-[3px] text-white"
      >
        {renderGlyph()}
      </span>
      {showLabel && (
        <span className="text-[13px] font-medium text-[#172B4D]">{meta.label}</span>
      )}
    </span>
  );
};
