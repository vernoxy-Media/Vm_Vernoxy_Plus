import type { ProjectTaskItem } from '../types';

type InsightTask = Pick<ProjectTaskItem, 'stage' | 'due_date' | 'is_blocked' | 'assignees'>;

export interface BoardInsightsData {
  total: number;
  donePct: number;
  byStage: Record<string, number>;
  overdue: number;
  blocked: number;
  unassigned: number;
  /** Open issues per person, the busiest first. */
  workload: Array<{ emp_id: number; name: string; profile_picture?: string | null; open: number }>;
}

/** The numbers of the Insights panel. Done issues never count as overdue, blocked, unassigned or as open work. */
export function boardInsights(tasks: ReadonlyArray<InsightTask>, now: Date): BoardInsightsData {
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const byStage: Record<string, number> = {};
  const people = new Map<number, BoardInsightsData['workload'][number]>();
  let overdue = 0;
  let blocked = 0;
  let unassigned = 0;
  for (const t of tasks) {
    const stage = t.stage ?? 'assigned';
    byStage[stage] = (byStage[stage] ?? 0) + 1;
    if (stage === 'completed') continue;
    if (t.due_date && t.due_date.slice(0, 10) < today) overdue += 1;
    if (t.is_blocked) blocked += 1;
    if (!t.assignees?.length) unassigned += 1;
    for (const a of t.assignees ?? []) {
      const p = people.get(a.emp_id) ?? { emp_id: a.emp_id, name: a.name, profile_picture: a.profile_picture, open: 0 };
      p.open += 1;
      people.set(a.emp_id, p);
    }
  }
  return {
    total: tasks.length,
    donePct: tasks.length ? Math.round(((byStage.completed ?? 0) / tasks.length) * 100) : 0,
    byStage,
    overdue,
    blocked,
    unassigned,
    workload: [...people.values()].sort((a, b) => b.open - a.open || a.name.localeCompare(b.name)),
  };
}
