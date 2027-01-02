import type { Prisma } from '@prisma/client';
import { BUG_TIMER_PAUSED, BUG_TIMER_RESUMED, computeBugTimes, totalBugSeconds, type BugStatusMove, type BugTimeEntry, type BugTimes } from '../../domain/services/bug-time';

type Db = Pick<Prisma.TransactionClient, 'activity_logs' | 'bug_work_logs' | 'project_bugs'>;

const KNOWN = new Set([
  'new', 'open', 'ready_for_dev', 'dev_in_progress', 'ready_for_qa', 'qa_in_progress', 'done', 'not_a_bug',
  BUG_TIMER_PAUSED, BUG_TIMER_RESUMED,
]);

/** The time spent on a bug, from every status move, pause and resume in its history. */
export async function loadBugTimes(db: Db, bugId: number): Promise<BugTimes> {
  const rows = await db.activity_logs.findMany({
    where: { entity_type: 'BUG', entity_id: bugId },
    select: { event: true, details: true, performed_at: true, performed_by: true },
    orderBy: [{ performed_at: 'asc' }, { log_id: 'asc' }],
  });
  return computeBugTimes(toMoves(rows));
}

type HistoryRow = { event: string; details: unknown; performed_at: Date; performed_by: number | null };

const toMoves = (rows: HistoryRow[]): BugStatusMove[] =>
  rows
    .map((r) => ({ at: r.performed_at, to: String((r.details as { to_status?: string } | null)?.to_status ?? r.event), by: r.performed_by }))
    .filter((m) => KNOWN.has(m.to));

/**
 * Who worked on these bugs, when and for how long: every finished timed stretch plus the work logged by hand.
 * Used wherever people's hours are added up (timesheet, time reports), so bug work counts like task work.
 */
export async function loadBugTimeEntries(db: Db, bugIds: number[]): Promise<BugTimeEntry[]> {
  if (bugIds.length === 0) return [];
  const [rows, manual] = await Promise.all([
    db.activity_logs.findMany({
      where: { entity_type: 'BUG', entity_id: { in: bugIds } },
      select: { entity_id: true, event: true, details: true, performed_at: true, performed_by: true },
      orderBy: [{ performed_at: 'asc' }, { log_id: 'asc' }],
    }),
    db.bug_work_logs.findMany({
      where: { bug_id: { in: bugIds }, deleted_at: null },
      select: { bug_id: true, employee_id: true, category: true, started_at: true, duration_minutes: true },
    }),
  ]);
  const byBug = new Map<number, HistoryRow[]>();
  for (const r of rows) {
    const list = byBug.get(r.entity_id);
    if (list) list.push(r);
    else byBug.set(r.entity_id, [r]);
  }
  const entries: BugTimeEntry[] = [];
  for (const [bug_id, history] of byBug) {
    for (const s of computeBugTimes(toMoves(history)).sessions) {
      if (s.by !== null && s.seconds > 0) {
        entries.push({ bug_id, employee_id: s.by, kind: s.kind, started_at: s.from, seconds: s.seconds, rework: s.rework });
      }
    }
  }
  for (const m of manual) {
    entries.push({
      bug_id: m.bug_id,
      employee_id: m.employee_id,
      kind: m.category === 'qa' ? 'qa' : 'development',
      started_at: m.started_at,
      seconds: m.duration_minutes * 60,
      rework: false,
    });
  }
  return entries;
}

/** Keeps `total_time_minutes` (shown in lists) equal to the timed work plus the work logged by hand. */
export async function refreshBugTotal(db: Db, bugId: number, now = new Date()): Promise<void> {
  const [times, logged] = await Promise.all([
    loadBugTimes(db, bugId),
    db.bug_work_logs.aggregate({ where: { bug_id: bugId, deleted_at: null }, _sum: { duration_minutes: true } }),
  ]);
  await db.project_bugs.update({
    where: { bug_id: bugId },
    data: { total_time_minutes: Math.round(totalBugSeconds(times, now) / 60) + (logged._sum.duration_minutes ?? 0) },
  });
}
