import { EpicStatusCategory } from '../entities/project-epic.entity';
import { computeStoryPointsSummary } from './story-points';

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

export const VALID_EPIC_STATUS_CATEGORIES: readonly EpicStatusCategory[] = [
  'todo',
  'in_progress',
  'done',
];

export function normalizeEpicName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Epic name is required.');
  }
  if (trimmed.length > 150) {
    throw new Error('Epic name cannot exceed 150 characters.');
  }
  return trimmed;
}

export function normalizeEpicColor(raw?: string | null): string {
  if (!raw) return '#6554C0';
  const trimmed = raw.trim();
  if (!/^#[0-9A-Fa-f]{6}$/.test(trimmed)) {
    throw new Error('Epic color must be a valid 6-digit hex code (e.g. #6554C0).');
  }
  return trimmed.toUpperCase();
}

export function validateEpicDates(
  startDate?: string | null,
  dueDate?: string | null,
): { start_date: string | null; due_date: string | null } {
  const s = startDate?.trim() ? startDate.trim().slice(0, 10) : null;
  const d = dueDate?.trim() ? dueDate.trim().slice(0, 10) : null;
  if (s && d && s > d) {
    throw new Error('Epic start date cannot be after due date.');
  }
  return { start_date: s, due_date: d };
}

export function canSetExplicitEpic(parentTaskId: number | null | undefined): boolean {
  return parentTaskId == null;
}

export function formatEpicLabel(epic: { epic_key: string; name: string } | null | undefined): string {
  if (!epic) return 'None';
  return `${epic.epic_key} (${epic.name})`;
}

export function formatEpicHistory(
  prevEpic: { epic_key: string; name: string } | null | undefined,
  nextEpic: { epic_key: string; name: string } | null | undefined,
): string | null {
  const prev = formatEpicLabel(prevEpic);
  const next = formatEpicLabel(nextEpic);
  if (prev === next) return null;
  return `Epic: ${prev} → ${next}`;
}

export interface EpicRollupResult {
  total_issues: number;
  done_issues: number;
  points_total: number;
  points_done: number;
  points_todo: number;
  points_in_progress: number;
}

/** Counts parent tasks only (parent_task_id == null) for epic progress and story point totals. */
export function computeEpicRollup(
  tasks: ReadonlyArray<{
    parent_task_id?: number | null;
    stage: string;
    story_points?: number | null;
  }>,
): EpicRollupResult {
  const parents = tasks.filter((t) => t.parent_task_id == null);
  const done_issues = parents.filter((t) => t.stage === 'completed').length;
  const sp = computeStoryPointsSummary(parents);
  return {
    total_issues: parents.length,
    done_issues,
    ...sp,
  };
}
