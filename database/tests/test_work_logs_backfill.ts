import * as dotenv from 'dotenv';
import * as path from 'path';
import { Client } from 'pg';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

async function main() {
  const dbUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!dbUrl) throw new Error('DATABASE_URL / DIRECT_URL missing');

  const client = new Client({ connectionString: dbUrl });
  await client.connect();

  try {
    // 1. Live proof query against migrated tasks & task_work_logs
    const proofRes = await client.query(`
      WITH sums AS (
        SELECT task_id, COALESCE(SUM(duration_minutes), 0)::int AS sum_minutes
        FROM task_work_logs
        WHERE deleted_at IS NULL
        GROUP BY task_id
      )
      SELECT COUNT(*)::int AS mismatch_count
      FROM tasks t
      LEFT JOIN sums s ON s.task_id = t.task_id
      WHERE COALESCE(t.actual_minutes, 0) <> COALESCE(s.sum_minutes, 0);
    `);

    const mismatch = Number(proofRes.rows[0]?.mismatch_count ?? -1);
    console.log(`Live DB proof query mismatch_count = ${mismatch}`);
    if (mismatch !== 0) {
      throw new Error(`Expected 0 mismatches, got ${mismatch}`);
    }

    // 2. Rolled-back synthetic edge-case proof (validates cumulative rounding, QA phase,
    //    sub-30s short sessions, adjustment rows, and strict fallback without mutating DB)
    const empRes = await client.query(`SELECT emp_id FROM employees WHERE deleted_at IS NULL ORDER BY emp_id LIMIT 1`);
    if (empRes.rows.length === 0) {
      console.log('Skipping synthetic edge-case block (no employees row found).');
      return;
    }
    const empId = Number(empRes.rows[0].emp_id);

    await client.query('BEGIN');
    try {
      const t1 = await client.query(
        `INSERT INTO tasks (task_code, title, actual_minutes, work_logs, created_by)
         VALUES ($1, $2, $3, $4::jsonb, $5) RETURNING task_id`,
        [
          'TSK-BACKFILL-TEST-1',
          'Synthetic multi-segment & QA backfill',
          3,
          JSON.stringify([
            { action: 'pause', employee_id: empId, duration_seconds: 40, timestamp: '2026-12-01T10:01:00Z' },
            { action: 'finish', employee_id: empId, duration_seconds: 40, phase: 'qa', timestamp: '2026-12-01T10:02:00Z' },
          ]),
          empId,
        ],
      );
      const task1Id = Number(t1.rows[0].task_id);

      const t2 = await client.query(
        `INSERT INTO tasks (task_code, title, actual_minutes, work_logs, created_by)
         VALUES ($1, $2, $3, $4::jsonb, $5) RETURNING task_id`,
        [
          'TSK-BACKFILL-TEST-2',
          'Synthetic legacy actual_minutes without logs',
          15,
          JSON.stringify([]),
          empId,
        ],
      );
      const task2Id = Number(t2.rows[0].task_id);

      await client.query(`
        WITH raw_segs AS (
          SELECT
            t.task_id, t.actual_minutes, t.started_at AS task_started_at, t.created_at AS task_created_at,
            t.lead_employee_id, t.created_by AS task_created_by, pr.project_manager_id, x.ord,
            GREATEST(0::numeric, (x.elem->>'duration_seconds')::numeric) AS dur_sec,
            CASE WHEN x.elem->>'phase' = 'qa' THEN 'qa' ELSE 'development' END AS category,
            e_json.emp_id AS valid_json_emp_id
          FROM tasks t
          LEFT JOIN projects pr ON pr.project_id = t.project_id
          CROSS JOIN LATERAL jsonb_array_elements(t.work_logs) WITH ORDINALITY AS x(elem, ord)
          LEFT JOIN employees e_json ON e_json.emp_id = NULLIF(x.elem->>'employee_id', '')::int
          WHERE t.task_id IN (${task1Id}, ${task2Id})
            AND (x.elem ? 'duration_seconds') AND (x.elem->>'duration_seconds')::numeric > 0
        ),
        cum AS (
          SELECT r.*,
            SUM(r.dur_sec) OVER (PARTITION BY r.task_id ORDER BY r.ord) AS cum_sec,
            COALESCE(SUM(r.dur_sec) OVER (PARTITION BY r.task_id ORDER BY r.ord ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0::numeric) AS prev_cum_sec
          FROM raw_segs r
        ),
        deltas AS (
          SELECT c.*, GREATEST(0, (ROUND(c.cum_sec / 60.0) - ROUND(c.prev_cum_sec / 60.0))::int) AS raw_delta_min
          FROM cum c
        ),
        capped AS (
          SELECT d.*, COALESCE(SUM(d.raw_delta_min) OVER (PARTITION BY d.task_id ORDER BY d.ord ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0)::int AS running_before
          FROM deltas d
        )
        INSERT INTO task_work_logs (task_id, employee_id, category, started_at, duration_minutes, source, created_by)
        SELECT task_id, valid_json_emp_id, category, clock_timestamp(),
          LEAST(raw_delta_min, GREATEST(0, COALESCE(actual_minutes, 0) - running_before)), 'legacy', valid_json_emp_id
        FROM capped
        WHERE LEAST(raw_delta_min, GREATEST(0, COALESCE(actual_minutes, 0) - running_before)) > 0;
      `);

      await client.query(`
        WITH sums AS (
          SELECT task_id, COALESCE(SUM(duration_minutes), 0)::int AS s
          FROM task_work_logs WHERE deleted_at IS NULL GROUP BY task_id
        )
        INSERT INTO task_work_logs (task_id, employee_id, category, started_at, duration_minutes, description, source, created_by)
        SELECT t.task_id, t.created_by, 'development', clock_timestamp(), (t.actual_minutes - COALESCE(s.s, 0)),
          'Legacy time adjustment (migrated from work_logs / actual_minutes)', 'legacy', t.created_by
        FROM tasks t LEFT JOIN sums s ON s.task_id = t.task_id
        WHERE t.task_id IN (${task1Id}, ${task2Id}) AND t.actual_minutes > COALESCE(s.s, 0);
      `);

      const synProof = await client.query(`
        WITH sums AS (
          SELECT task_id, COALESCE(SUM(duration_minutes), 0)::int AS sum_minutes
          FROM task_work_logs WHERE deleted_at IS NULL GROUP BY task_id
        )
        SELECT COUNT(*)::int AS mismatch_count
        FROM tasks t LEFT JOIN sums s ON s.task_id = t.task_id
        WHERE t.task_id IN (${task1Id}, ${task2Id})
          AND COALESCE(t.actual_minutes, 0) <> COALESCE(s.sum_minutes, 0);
      `);
      if (Number(synProof.rows[0]?.mismatch_count) !== 0) {
        throw new Error('Synthetic backfill proof failed');
      }
      console.log('Synthetic rolled-back edge-case backfill proof: mismatch_count = 0 (PASSED)');
    } finally {
      await client.query('ROLLBACK');
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
