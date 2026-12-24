import type { ProjectTaskItem } from '../types';
import type { BoardSwimlane } from '../api/board-settings.api';

export function isWipExceeded(
  count: number,
  wipLimit: number | null | undefined,
): boolean {
  return wipLimit != null && wipLimit > 0 && count > wipLimit;
}

export function parseDroppableColumnId(
  overId: string | number | null | undefined,
  validStages: readonly string[],
): string | null {
  if (overId == null) return null;
  const s = String(overId);
  if (!s.startsWith('col:')) return null;
  const parts = s.split(':');
  const last = parts[parts.length - 1] ?? '';
  return validStages.includes(last) ? last : null;
}

export interface SwimlaneGroup {
  key: string;
  label: string;
  /** Epic lanes: the epic colour. */
  color?: string | null;
  /** Assignee lanes: the person, so the lane header can show their avatar. */
  person?: { emp_id?: number; name: string; profile_picture?: string | null } | null;
  /** Priority lanes: the priority code, so the lane header can show its icon. */
  priority?: string | null;
  tasks: ProjectTaskItem[];
}

/** Total issues per stage across every lane: WIP limits apply to the whole column, never to one lane. */
export function countByStage(
  tasks: ProjectTaskItem[],
  stages: readonly string[],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of stages) out[s] = 0;
  for (const t of tasks) {
    const s = t.stage ?? 'assigned';
    if (s in out) out[s] += 1;
  }
  return out;
}

const PRIORITY_LANES: Array<{ key: string; label: string }> = [
  { key: 'critical', label: 'Highest' },
  { key: 'high', label: 'High' },
  { key: 'medium', label: 'Medium' },
  { key: 'low', label: 'Low' },
];

export function groupTasksIntoSwimlanes(
  tasks: ProjectTaskItem[],
  swimlane: BoardSwimlane,
): SwimlaneGroup[] {
  if (swimlane === 'none') {
    return [{ key: 'all', label: 'All issues', tasks }];
  }

  if (swimlane === 'epic') {
    const map = new Map<string, SwimlaneGroup>();
    const noEpic: ProjectTaskItem[] = [];
    for (const t of tasks) {
      if (t.epic_id == null) {
        noEpic.push(t);
        continue;
      }
      const key = `epic_${t.epic_id}`;
      let g = map.get(key);
      if (!g) {
        g = {
          key,
          label: t.epic_key ? `${t.epic_key} · ${t.epic_name ?? 'Epic'}` : (t.epic_name ?? `Epic #${t.epic_id}`),
          color: t.epic_color ?? null,
          tasks: [],
        };
        map.set(key, g);
      }
      g.tasks.push(t);
    }
    const groups = Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
    if (noEpic.length > 0) {
      groups.push({ key: 'no_epic', label: 'No epic', tasks: noEpic });
    }
    return groups;
  }

  if (swimlane === 'assignee') {
    const map = new Map<string, SwimlaneGroup>();
    const unassigned: ProjectTaskItem[] = [];
    for (const t of tasks) {
      const first = t.assignees?.[0];
      if (!first) {
        unassigned.push(t);
        continue;
      }
      const empId = first.emp_id ?? (first as unknown as { employee_id?: number }).employee_id;
      const key = `emp_${empId ?? first.name}`;
      let g = map.get(key);
      if (!g) {
        g = {
          key,
          label: first.name,
          person: { emp_id: empId, name: first.name, profile_picture: first.profile_picture ?? null },
          tasks: [],
        };
        map.set(key, g);
      }
      g.tasks.push(t);
    }
    const groups = Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
    if (unassigned.length > 0) {
      groups.push({ key: 'unassigned', label: 'Unassigned', tasks: unassigned });
    }
    return groups;
  }

  // priority
  const byPrio = new Map<string, ProjectTaskItem[]>();
  const noPrio: ProjectTaskItem[] = [];
  for (const t of tasks) {
    const p = (t.priority ?? '').toLowerCase();
    if (!p || !PRIORITY_LANES.some((pl) => pl.key === p)) {
      noPrio.push(t);
      continue;
    }
    const arr = byPrio.get(p) ?? [];
    arr.push(t);
    byPrio.set(p, arr);
  }
  const groups: SwimlaneGroup[] = [];
  for (const pl of PRIORITY_LANES) {
    const arr = byPrio.get(pl.key);
    if (arr && arr.length > 0) {
      groups.push({ key: `prio_${pl.key}`, label: pl.label, priority: pl.key, tasks: arr });
    }
  }
  if (noPrio.length > 0) {
    groups.push({ key: 'prio_none', label: 'No priority', tasks: noPrio });
  }
  return groups;
}

export function matchesQuickFilter(
  task: ProjectTaskItem,
  criteria: Record<string, unknown>,
): boolean {
  if (!criteria || typeof criteria !== 'object') return true;

  if (criteria.priority && String(task.priority ?? '').toLowerCase() !== String(criteria.priority).toLowerCase()) {
    return false;
  }
  if (criteria.issue_type) {
    const code = (task.issue_type_code ?? (task.parent_task_id ? 'subtask' : 'task')).toLowerCase();
    if (code !== String(criteria.issue_type).toLowerCase()) return false;
  }
  if (criteria.stage && String(task.stage ?? '') !== String(criteria.stage)) {
    return false;
  }
  if (criteria.assignee_id != null && criteria.assignee_id !== '') {
    const aid = Number(criteria.assignee_id);
    if (!task.assignees?.some((a) => (a.emp_id ?? (a as unknown as { employee_id?: number }).employee_id) === aid)) return false;
  }
  if (criteria.epic_id != null && criteria.epic_id !== '') {
    if (Number(task.epic_id) !== Number(criteria.epic_id)) return false;
  }
  if (criteria.fix_version_id != null && criteria.fix_version_id !== '') {
    if (Number(task.fix_version_id) !== Number(criteria.fix_version_id)) return false;
  }
  if (criteria.component_id != null && criteria.component_id !== '') {
    const cid = Number(criteria.component_id);
    if (!task.components?.some((c) => c.component_id === cid)) return false;
  }
  if (criteria.label != null && criteria.label !== '') {
    const lid = Number(criteria.label);
    if (!task.labels?.some((l) => l.label_id === lid)) return false;
  }
  if (typeof criteria.q === 'string' && criteria.q.trim()) {
    const q = criteria.q.trim().toLowerCase();
    const hay = `${task.task_code ?? ''} ${task.title ?? ''}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }

  return true;
}
