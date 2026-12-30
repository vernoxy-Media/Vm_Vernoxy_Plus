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

/** Text colour that reads on a filled #RRGGBB label: white on dark colours, dark ink on light ones (WCAG contrast). */
export function readableOn(hex: string): '#FFFFFF' | '#172B4D' {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const light = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  // 0.024 is the luminance of #172B4D
  return 1.05 / (light + 0.05) >= (light + 0.05) / (0.024 + 0.05) ? '#FFFFFF' : '#172B4D';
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
