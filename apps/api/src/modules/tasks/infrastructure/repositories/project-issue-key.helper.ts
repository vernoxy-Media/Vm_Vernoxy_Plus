import { formatIssueKey } from '../../domain/services/task-rules';

/**
 * Creating an issue (with its sub-tasks, calendar events and key counter) takes many round trips; on a remote
 * database Prisma's default 5 s transaction limit is too tight, so these transactions get more room.
 */
export const ISSUE_CREATE_TX = { maxWait: 10_000, timeout: 20_000 } as const;

/**
 * Takes the next issue number of a project and returns its Jira-style key, e.g. PWA-12.
 * Top-level issues and sub-tasks share one counter per project, as in Jira.
 * Pass the transaction client when the task is created inside one, so a rollback gives the number back.
 */
export async function nextProjectIssueKeyTx(db: any, projectId: number): Promise<string> {
  const rows: Array<{ project_key: string | null; last_number: number }> = await db.$queryRawUnsafe(
    `WITH c AS (
       INSERT INTO entity_counters (entity_type, counter_key, last_number)
       VALUES ('PROJECT_ISSUE', $1, 1)
       ON CONFLICT (entity_type, counter_key)
       DO UPDATE SET last_number = entity_counters.last_number + 1
       RETURNING last_number
     )
     SELECT p.project_key, c.last_number FROM c CROSS JOIN projects p WHERE p.project_id = $2;`,
    String(projectId),
    projectId,
  );
  const row = rows[0];
  if (!row?.project_key) throw new Error(`Project #${projectId} has no project key.`);
  return formatIssueKey(row.project_key, Number(row.last_number));
}
