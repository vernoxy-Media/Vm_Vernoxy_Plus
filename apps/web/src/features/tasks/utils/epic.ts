import type { EpicStatusCategory } from '../api/project-epics.api';

export const EPIC_COLORS = [
  '#6554C0',
  '#0052CC',
  '#00875A',
  '#FF991F',
  '#DE350B',
  '#00A3BF',
  '#5243AA',
  '#42526E',
] as const;

export const EPIC_STATUS_META: Record<
  EpicStatusCategory,
  { label: string; badgeClass: string }
> = {
  todo: { label: 'To Do', badgeClass: 'bg-[#DFE1E6] text-[#42526E]' },
  in_progress: { label: 'In Progress', badgeClass: 'bg-[#DEEBFF] text-[#0747A6]' },
  done: { label: 'Done', badgeClass: 'bg-[#E3FCEF] text-[#006644]' },
};

export function computeEpicProgressPct(doneIssues: number, totalIssues: number): number {
  if (!totalIssues || totalIssues <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((doneIssues / totalIssues) * 100)));
}

export function filterTasksByEpicId<T extends { epic_id?: number | null }>(
  tasks: ReadonlyArray<T>,
  epicFilter: string,
): T[] {
  if (!epicFilter || epicFilter === 'all') return [...tasks];
  if (epicFilter === 'none') return tasks.filter((t) => t.epic_id == null);
  const wanted = Number(epicFilter);
  if (!Number.isInteger(wanted)) return [...tasks];
  return tasks.filter((t) => t.epic_id === wanted);
}

/** Converts #RRGGBB into tinted Jira lozenge background & crisp text colors. */
export function epicBadgeColors(hex?: string | null): {
  bg: string;
  border: string;
  dot: string;
} {
  const safe = hex && /^#[0-9A-Fa-f]{6}$/.test(hex.trim()) ? hex.trim() : '#6554C0';
  return {
    bg: `${safe}1A`,
    border: `${safe}4D`,
    dot: safe,
  };
}
