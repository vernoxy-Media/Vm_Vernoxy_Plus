import type { Prisma } from '@prisma/client';
import { BUG_TIMER_PAUSED, BUG_TIMER_RESUMED, computeBugTimes, totalBugSeconds, type BugTimes } from '../../domain/services/bug-time';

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
  return computeBugTimes(
    rows
      .map((r) => ({ at: r.performed_at, to: String((r.details as { to_status?: string } | null)?.to_status ?? r.event), by: r.performed_by }))
      .filter((m) => KNOWN.has(m.to)),
  );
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
