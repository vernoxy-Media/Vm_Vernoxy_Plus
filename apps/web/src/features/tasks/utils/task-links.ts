import type { TaskLinkDirection, TaskLinkType } from '../api/task-links.api';

export interface LinkDirectionOption {
  key: string;
  link_type_id: number;
  direction: TaskLinkDirection;
  label: string;
}

/** Expands task link types into selectable outward/inward options without splitting on "/". */
export function buildLinkDirectionOptions(types: TaskLinkType[]): LinkDirectionOption[] {
  const options: LinkDirectionOption[] = [];
  for (const t of types) {
    options.push({
      key: `${t.link_type_id}:outward`,
      link_type_id: t.link_type_id,
      direction: 'outward',
      label: t.label,
    });
    if (!t.is_symmetric && t.label_inward) {
      options.push({
        key: `${t.link_type_id}:inward`,
        link_type_id: t.link_type_id,
        direction: 'inward',
        label: t.label_inward,
      });
    }
  }
  return options;
}

export function formatBlockedTooltip(blockedByCodes?: string[] | null): string {
  const codes = (blockedByCodes ?? []).filter(Boolean);
  if (codes.length === 0) return 'Blocked by another open issue';
  return `Blocked by ${codes.join(', ')}`;
}

export function formatBlockerWarning(blockedByCodes?: string[] | null): string | null {
  const codes = (blockedByCodes ?? []).filter(Boolean);
  if (codes.length === 0) return null;
  return `This issue is blocked by ${codes.join(', ')}.`;
}

export function filterBlockedTasks<T extends { is_blocked?: boolean }>(
  tasks: T[],
  blockedOnly: boolean,
): T[] {
  if (!blockedOnly) return tasks;
  return tasks.filter((t) => Boolean(t.is_blocked));
}
