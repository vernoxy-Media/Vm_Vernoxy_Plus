/**
 * How often finished work came back: a task that failed QA, was sent back by its approver or was reopened, and a bug
 * that failed QA or was reopened. Counted per developer, per person who returned it and for the whole project.
 */
export type ReturnReason = 'qa_failed' | 'sent_back' | 'reopened';

export interface ReturnEvent {
  kind: 'task' | 'bug';
  /** task_id or bug_id */
  id: number;
  code: string;
  title: string;
  reason: ReturnReason;
  note: string | null;
  at: string;
  returned_by: { employee_id: number; name: string } | null;
  /** Everyone who works on it now. */
  developers: Array<{ employee_id: number; name: string }>;
}

export interface ReturnPersonRow {
  employee_id: number;
  name: string;
  tasks: number;
  bugs: number;
  total: number;
}

export interface ReturnsReport {
  total: number;
  qa_failed: number;
  sent_back: number;
  reopened: number;
  /** Work with two developers counts for both, so these can add up to more than the total. */
  by_developer: ReturnPersonRow[];
  by_returner: ReturnPersonRow[];
  items: ReturnEvent[];
}

export function buildReturnsReport(events: ReturnEvent[], employeeId?: number | null): ReturnsReport {
  const items = (employeeId ? events.filter((e) => e.returned_by?.employee_id === employeeId || e.developers.some((d) => d.employee_id === employeeId)) : [...events]).sort((a, b) =>
    b.at.localeCompare(a.at),
  );
  const developers = new Map<number, ReturnPersonRow>();
  const returners = new Map<number, ReturnPersonRow>();
  const count = (map: Map<number, ReturnPersonRow>, person: { employee_id: number; name: string }, kind: ReturnEvent['kind']) => {
    const row = map.get(person.employee_id) ?? { ...person, tasks: 0, bugs: 0, total: 0 };
    row[kind === 'bug' ? 'bugs' : 'tasks'] += 1;
    row.total += 1;
    map.set(person.employee_id, row);
  };
  for (const e of items) {
    for (const d of e.developers) count(developers, d, e.kind);
    if (e.returned_by) count(returners, e.returned_by, e.kind);
  }
  const rank = (map: Map<number, ReturnPersonRow>) => [...map.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const of = (reason: ReturnReason) => items.filter((e) => e.reason === reason).length;
  return {
    total: items.length,
    qa_failed: of('qa_failed'),
    sent_back: of('sent_back'),
    reopened: of('reopened'),
    by_developer: rank(developers),
    by_returner: rank(returners),
    items,
  };
}
