import React, { useEffect, useState } from 'react';
import { u } from '@/shared/utils/ui-scale';

const TONES = ['bg-[color:var(--ac-main,#0052CC)]', 'bg-[#6554C0]', 'bg-[#00875A]', 'bg-[#FF8B00]', 'bg-[#DE350B]', 'bg-[#00A3BF]'];

export const initialsOf = (name?: string | null) =>
  (name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

interface JiraAvatarProps {
  name?: string | null;
  /** Picks the colour, so one person always has the same one. */
  id?: number;
  src?: string | null;
  size?: number;
  /** White ring, for avatars that overlap in a stack. */
  ring?: boolean;
  className?: string;
}

/** A round avatar. When the picture is missing or fails to load it falls back to coloured initials. */
export const JiraAvatar: React.FC<JiraAvatarProps> = ({ name, id = 0, src, size = 24, ring = false, className = '' }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);

  const style = { width: u(size), height: u(size), fontSize: u(Math.max(9, Math.round(size * 0.4))) };
  const base = `shrink-0 rounded-full ${ring ? 'ring-2 ring-white' : ''} ${className}`;

  if (src && !failed) {
    return <img src={src} alt={name ?? ''} title={name ?? undefined} style={style} className={`${base} object-cover`} onError={() => setFailed(true)} />;
  }
  return (
    <span title={name ?? undefined} aria-label={name ?? undefined} style={style} className={`${base} flex items-center justify-center font-semibold text-white ${TONES[Math.abs(id) % TONES.length]}`}>
      {initialsOf(name)}
    </span>
  );
};

interface JiraPersonProps {
  name?: string | null;
  id?: number;
  src?: string | null;
  size?: number;
  className?: string;
}

/**
 * Avatar + name for narrow Details panels. Long names stay on one line and end
 * in "…"; hovering shows the full name.
 */
export const JiraPerson: React.FC<JiraPersonProps> = ({ name, id, src, size = 24, className = '' }) => (
  <span className={`flex min-w-0 max-w-full items-center gap-2 ${className}`}>
    <JiraAvatar name={name} id={id} src={src} size={size} />
    <span className="min-w-0 truncate" title={name ?? undefined}>
      {name}
    </span>
  </span>
);
