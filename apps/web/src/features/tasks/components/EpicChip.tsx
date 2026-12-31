import React from 'react';
import { u } from '@/shared/utils/ui-scale';
import { Zap } from 'lucide-react';
import { epicBadgeColors, readableOn } from '../utils/epic';

export const EpicIcon: React.FC<{ color?: string | null; size?: number; title?: string }> = ({
  color = '#6554C0',
  size = 16,
  title = 'Epic',
}) => {
  const iconPx = Math.max(9, Math.round(size * 0.65));
  const { dot } = epicBadgeColors(color);
  return (
    <span
      title={title}
      style={{ width: u(size), height: u(size), backgroundColor: dot }}
      className="inline-flex shrink-0 items-center justify-center rounded-[3px] text-white"
    >
      <Zap style={{ width: u(iconPx), height: u(iconPx) }} className="fill-white text-white" strokeWidth={2.5} />
    </span>
  );
};

export interface EpicChipProps {
  epicKey?: string | null;
  name?: string | null;
  color?: string | null;
  compact?: boolean;
  /** A filled label, the way Jira shows the epic on a board card. */
  solid?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  className?: string;
}

export const EpicChip: React.FC<EpicChipProps> = ({
  epicKey,
  name,
  color,
  compact = false,
  solid = false,
  onClick,
  className = '',
}) => {
  if (!name && !epicKey) return null;
  const { bg, border, dot } = epicBadgeColors(color);
  const label = compact ? (name || epicKey || '') : epicKey && name ? `${epicKey} · ${name}` : name || epicKey || '';

  if (solid) {
    const shape = `block max-w-full truncate rounded-[3px] px-1.5 py-px text-left text-[11px] font-bold uppercase leading-4 tracking-[0.02em] ${className}`;
    const style = { backgroundColor: dot, color: readableOn(dot) };
    const title = epicKey && name ? `${epicKey} — ${name}` : label;
    return onClick ? (
      <button type="button" title={title} style={style} className={`${shape} cursor-pointer hover:opacity-90`} onClick={(e) => { e.stopPropagation(); onClick(e); }}>
        {label}
      </button>
    ) : (
      <span title={title} style={style} className={shape}>{label}</span>
    );
  }

  const baseClass = `inline-flex max-w-[165px] items-center gap-1 rounded-[3px] border px-1.5 py-px text-[11px] font-bold uppercase tracking-[0.02em] ${
    onClick ? 'cursor-pointer transition-opacity hover:opacity-85' : ''
  } ${className}`;

  const content = (
    <>
      <Zap style={{ color: dot }} className="h-3 w-3 shrink-0 fill-current" strokeWidth={2.2} />
      <span className="truncate text-[#172B4D]">{label}</span>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick(e);
        }}
        title={epicKey && name ? `${epicKey} — ${name}` : label}
        style={{ backgroundColor: bg, borderColor: border }}
        className={baseClass}
      >
        {content}
      </button>
    );
  }

  return (
    <span
      title={epicKey && name ? `${epicKey} — ${name}` : label}
      style={{ backgroundColor: bg, borderColor: border }}
      className={baseClass}
    >
      {content}
    </span>
  );
};
