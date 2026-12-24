/**
 * Shared helper for resolving a task by its current key (`tasks.task_code`),
 * pre-project-key code (`tasks.legacy_task_code`), or any historical key
 * recorded when the task was moved between projects (`task_key_history.old_task_code`).
 */
export async function findTaskByAnyKey(
  db: any,
  rawKey: string,
): Promise<{ task_id: number; project_id: number | null; task_code: string } | null> {
  const key = rawKey.trim();
  if (!key) return null;

  const rows: Array<{ task_id: number; project_id: number | null; task_code: string }> =
    await db.$queryRawUnsafe(
      `SELECT t.task_id, t.project_id, t.task_code
       FROM tasks t
       WHERE t.deleted_at IS NULL
         AND (
           lower(t.task_code) = lower($1)
           OR lower(COALESCE(t.legacy_task_code, '')) = lower($1)
           OR EXISTS (
             SELECT 1 FROM task_key_history tkh
             WHERE tkh.task_id = t.task_id
               AND lower(tkh.old_task_code) = lower($1)
           )
         )
       ORDER BY
         CASE
           WHEN lower(t.task_code) = lower($1) THEN 0
           WHEN lower(COALESCE(t.legacy_task_code, '')) = lower($1) THEN 1
           ELSE 2
         END,
         t.task_id DESC
       LIMIT 1;`,
      key,
    );

  const row = rows[0];
  if (!row) return null;
  return {
    task_id: Number(row.task_id),
    project_id: row.project_id != null ? Number(row.project_id) : null,
    task_code: String(row.task_code),
  };
}
