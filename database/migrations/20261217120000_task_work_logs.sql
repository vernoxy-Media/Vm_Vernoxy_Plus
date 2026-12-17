-- migrate:up

-- 1. Relational task_work_logs table (foundation for Phase 3 time tracking)
CREATE TABLE task_work_logs (
    work_log_id integer GENERATED ALWAYS AS IDENTITY,
    task_id integer NOT NULL,
    employee_id integer NOT NULL,
    category varchar(20) NOT NULL,
    started_at timestamptz NOT NULL,
    duration_minutes integer NOT NULL,
    description text NULL,
    source varchar(20) NOT NULL,
    edited_at timestamptz NULL,
    edited_by integer NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    created_by integer NULL,
    updated_at timestamptz NULL,
    updated_by integer NULL,
    deleted_at timestamptz NULL,
    deleted_by integer NULL,
    CONSTRAINT pk_task_work_logs PRIMARY KEY (work_log_id),
    CONSTRAINT fk_task_work_logs_task_id FOREIGN KEY (task_id) REFERENCES tasks(task_id),
    CONSTRAINT fk_task_work_logs_employee_id FOREIGN KEY (employee_id) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_work_logs_edited_by FOREIGN KEY (edited_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_work_logs_created_by FOREIGN KEY (created_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_work_logs_updated_by FOREIGN KEY (updated_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_work_logs_deleted_by FOREIGN KEY (deleted_by) REFERENCES employees(emp_id),
    CONSTRAINT ck_task_work_logs_category CHECK (category IN ('development', 'qa', 'bug_fix')),
    CONSTRAINT ck_task_work_logs_source CHECK (source IN ('timer', 'manual', 'legacy')),
    CONSTRAINT ck_task_work_logs_duration_positive CHECK (duration_minutes > 0),
    CONSTRAINT ck_task_work_logs_description_len CHECK (description IS NULL OR (length(description) <= 2000 AND position('\0' in description) = 0)),
    CONSTRAINT ck_task_work_logs_soft_delete CHECK (deleted_by IS NULL OR deleted_at IS NOT NULL)
);

CREATE INDEX ix_task_work_logs_task_id
    ON task_work_logs (task_id)
    WHERE deleted_at IS NULL;

CREATE INDEX ix_task_work_logs_emp_started
    ON task_work_logs (employee_id, started_at)
    WHERE deleted_at IS NULL;

CREATE INDEX ix_task_work_logs_category
    ON task_work_logs (category)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_prevent_hard_delete_task_work_logs
    BEFORE DELETE ON task_work_logs
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_prevent_truncate_task_work_logs
    BEFORE TRUNCATE ON task_work_logs
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

CREATE TRIGGER trg_handle_update_audit_task_work_logs
    BEFORE UPDATE ON task_work_logs
    FOR EACH ROW EXECUTE FUNCTION fn_handle_update_audit();

GRANT SELECT, INSERT, UPDATE ON task_work_logs TO pulse_app;
GRANT SELECT ON task_work_logs TO pulse_readonly;

-- 2. Track active timer owner cleanly without reading JSON work_logs
ALTER TABLE tasks
    ADD COLUMN IF NOT EXISTS timer_started_by integer NULL;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tasks_timer_started_by') THEN
        ALTER TABLE tasks
            ADD CONSTRAINT fk_tasks_timer_started_by FOREIGN KEY (timer_started_by) REFERENCES employees(emp_id);
    END IF;
END $$;

-- Backfill timer_started_by for any currently running tasks (non-completed only)
UPDATE tasks t
SET timer_started_by = sub.resolved_emp_id
FROM (
    SELECT
        tk.task_id,
        COALESCE(
            (
                SELECT e.emp_id
                FROM jsonb_array_elements(tk.work_logs) WITH ORDINALITY AS x(elem, ord)
                JOIN employees e ON e.emp_id = CASE
                    WHEN (x.elem->>'employee_id') ~ '^\d+$' THEN (x.elem->>'employee_id')::int
                    ELSE NULL
                END
                WHERE x.elem->>'action' IN ('start', 'resume')
                ORDER BY x.ord DESC
                LIMIT 1
            ),
            (SELECT ta.employee_id FROM task_assignees ta WHERE ta.task_id = tk.task_id AND ta.deleted_at IS NULL ORDER BY ta.task_assignee_id ASC LIMIT 1),
            tk.lead_employee_id,
            tk.created_by,
            pr.project_manager_id
        ) AS resolved_emp_id
    FROM tasks tk
    LEFT JOIN projects pr ON pr.project_id = tk.project_id
    WHERE tk.is_timer_running = true
      AND tk.stage <> 'completed'
) sub
WHERE t.task_id = sub.task_id
  AND t.timer_started_by IS NULL
  AND sub.resolved_emp_id IS NOT NULL;

-- 3. Update fn_tasks_integrity() to lock timer_started_by on completed tasks
CREATE OR REPLACE FUNCTION fn_tasks_integrity()
RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
        RETURN NEW;
    END IF;

    IF NEW.task_type_id IS NOT NULL THEN
        PERFORM 1 FROM master_lookup
        WHERE lookup_id = NEW.task_type_id
          AND lookup_type = 'task_type'
          AND is_active = true
          AND deleted_at IS NULL;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'task_type_id % must reference an active master_lookup of type task_type', NEW.task_type_id;
        END IF;
    END IF;

    IF NEW.issue_type_id IS NOT NULL THEN
        IF NEW.parent_task_id IS NOT NULL THEN
            RAISE EXCEPTION 'Sub-tasks cannot have an explicit issue_type_id';
        END IF;
        PERFORM 1 FROM master_lookup
        WHERE lookup_id = NEW.issue_type_id
          AND lookup_type = 'issue_type'
          AND is_active = true
          AND deleted_at IS NULL;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'issue_type_id % must reference an active master_lookup of type issue_type', NEW.issue_type_id;
        END IF;
    END IF;

    IF NEW.epic_id IS NOT NULL THEN
        IF NEW.parent_task_id IS NOT NULL THEN
            RAISE EXCEPTION 'Sub-tasks cannot have an explicit epic_id';
        END IF;
        PERFORM 1 FROM project_epics
        WHERE epic_id = NEW.epic_id
          AND deleted_at IS NULL
          AND project_id = NEW.project_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'epic_id % must belong to an active epic of the same project', NEW.epic_id;
        END IF;
    END IF;

    IF TG_OP = 'INSERT' THEN
        IF NEW.stage = 'requested' AND NEW.requested_at IS NULL THEN
            NEW.requested_at := clock_timestamp();
        END IF;
        IF NEW.stage = 'hold' AND (NEW.hold_reason IS NULL OR length(btrim(NEW.hold_reason)) = 0) THEN
            RAISE EXCEPTION 'Hold reason is mandatory when placing a task on hold';
        END IF;
        RETURN NEW;
    END IF;

    NEW.row_version := OLD.row_version + 1;

    IF OLD.stage = 'completed' AND NEW.stage <> 'completed' THEN
        IF NOT (
            NEW.stage = 'in_progress'
            AND NEW.completed_at IS NULL
            AND NEW.completed_by IS NULL
            AND NEW.self_approved = false
            AND NEW.review_note IS NOT NULL
            AND length(btrim(NEW.review_note)) > 0
            AND NEW.task_code IS NOT DISTINCT FROM OLD.task_code
            AND NEW.title IS NOT DISTINCT FROM OLD.title
            AND NEW.description IS NOT DISTINCT FROM OLD.description
            AND NEW.priority IS NOT DISTINCT FROM OLD.priority
            AND NEW.task_type_id IS NOT DISTINCT FROM OLD.task_type_id
            AND NEW.issue_type_id IS NOT DISTINCT FROM OLD.issue_type_id
            AND NEW.epic_id IS NOT DISTINCT FROM OLD.epic_id
            AND NEW.rank IS NOT DISTINCT FROM OLD.rank
            AND NEW.due_date IS NOT DISTINCT FROM OLD.due_date
            AND NEW.start_date IS NOT DISTINCT FROM OLD.start_date
            AND NEW.allocated_minutes IS NOT DISTINCT FROM OLD.allocated_minutes
            AND NEW.requested_at IS NOT DISTINCT FROM OLD.requested_at
            AND NEW.project_id IS NOT DISTINCT FROM OLD.project_id
            AND NEW.hold_reason IS NOT DISTINCT FROM OLD.hold_reason
            AND NEW.source IS NOT DISTINCT FROM OLD.source
            AND NEW.parent_task_id IS NOT DISTINCT FROM OLD.parent_task_id
            AND NEW.lead_employee_id IS NOT DISTINCT FROM OLD.lead_employee_id
            AND NEW.has_sub_tasks IS NOT DISTINCT FROM OLD.has_sub_tasks
            AND NEW.other_task_type IS NOT DISTINCT FROM OLD.other_task_type
            AND NEW.started_at IS NOT DISTINCT FROM OLD.started_at
            AND NEW.actual_minutes IS NOT DISTINCT FROM OLD.actual_minutes
            AND NEW.is_timer_running IS NOT DISTINCT FROM OLD.is_timer_running
            AND NEW.timer_started_at IS NOT DISTINCT FROM OLD.timer_started_at
            AND NEW.timer_started_by IS NOT DISTINCT FROM OLD.timer_started_by
            AND NEW.work_logs IS NOT DISTINCT FROM OLD.work_logs
            AND NEW.sprint_id IS NOT DISTINCT FROM OLD.sprint_id
            AND NEW.qa_assignee_id IS NOT DISTINCT FROM OLD.qa_assignee_id
            AND NEW.story_points IS NOT DISTINCT FROM OLD.story_points
            AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at
            AND NEW.deleted_by IS NOT DISTINCT FROM OLD.deleted_by
        ) THEN
            RAISE EXCEPTION 'Approved task is locked and cannot be moved to any other stage';
        END IF;
    END IF;

    IF OLD.stage = 'completed' AND NEW.stage = 'completed' THEN
        IF NOT (
            (
                (OLD.epic_id IS NOT NULL AND NEW.epic_id IS NULL AND NEW.rank IS NOT DISTINCT FROM OLD.rank)
                OR (NEW.rank IS DISTINCT FROM OLD.rank AND NEW.epic_id IS NOT DISTINCT FROM OLD.epic_id)
            )
            AND NEW.task_code IS NOT DISTINCT FROM OLD.task_code
            AND NEW.title IS NOT DISTINCT FROM OLD.title
            AND NEW.description IS NOT DISTINCT FROM OLD.description
            AND NEW.priority IS NOT DISTINCT FROM OLD.priority
            AND NEW.task_type_id IS NOT DISTINCT FROM OLD.task_type_id
            AND NEW.issue_type_id IS NOT DISTINCT FROM OLD.issue_type_id
            AND NEW.due_date IS NOT DISTINCT FROM OLD.due_date
            AND NEW.start_date IS NOT DISTINCT FROM OLD.start_date
            AND NEW.allocated_minutes IS NOT DISTINCT FROM OLD.allocated_minutes
            AND NEW.stage IS NOT DISTINCT FROM OLD.stage
            AND NEW.review_note IS NOT DISTINCT FROM OLD.review_note
            AND NEW.requested_at IS NOT DISTINCT FROM OLD.requested_at
            AND NEW.completed_at IS NOT DISTINCT FROM OLD.completed_at
            AND NEW.completed_by IS NOT DISTINCT FROM OLD.completed_by
            AND NEW.self_approved IS NOT DISTINCT FROM OLD.self_approved
            AND NEW.project_id IS NOT DISTINCT FROM OLD.project_id
            AND NEW.hold_reason IS NOT DISTINCT FROM OLD.hold_reason
            AND NEW.source IS NOT DISTINCT FROM OLD.source
            AND NEW.parent_task_id IS NOT DISTINCT FROM OLD.parent_task_id
            AND NEW.lead_employee_id IS NOT DISTINCT FROM OLD.lead_employee_id
            AND NEW.has_sub_tasks IS NOT DISTINCT FROM OLD.has_sub_tasks
            AND NEW.other_task_type IS NOT DISTINCT FROM OLD.other_task_type
            AND NEW.started_at IS NOT DISTINCT FROM OLD.started_at
            AND NEW.actual_minutes IS NOT DISTINCT FROM OLD.actual_minutes
            AND NEW.is_timer_running IS NOT DISTINCT FROM OLD.is_timer_running
            AND NEW.timer_started_at IS NOT DISTINCT FROM OLD.timer_started_at
            AND NEW.timer_started_by IS NOT DISTINCT FROM OLD.timer_started_by
            AND NEW.work_logs IS NOT DISTINCT FROM OLD.work_logs
            AND NEW.sprint_id IS NOT DISTINCT FROM OLD.sprint_id
            AND NEW.qa_assignee_id IS NOT DISTINCT FROM OLD.qa_assignee_id
            AND NEW.story_points IS NOT DISTINCT FROM OLD.story_points
            AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at
            AND NEW.deleted_by IS NOT DISTINCT FROM OLD.deleted_by
        ) THEN
            RAISE EXCEPTION 'Approved task is locked: cannot be updated';
        END IF;
    END IF;

    IF OLD.stage <> NEW.stage THEN
        IF OLD.stage = 'assigned' AND NEW.stage NOT IN ('in_progress', 'hold') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        ELSIF OLD.stage = 'in_progress' AND NEW.stage NOT IN ('hold', 'in_qa', 'requested') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        ELSIF OLD.stage = 'in_qa' AND NEW.stage NOT IN ('requested', 'in_progress') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        ELSIF OLD.stage = 'hold' AND NEW.stage NOT IN ('assigned', 'in_progress') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        ELSIF OLD.stage = 'requested' AND NEW.stage NOT IN ('in_progress', 'completed') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        ELSIF OLD.stage = 'completed' AND NEW.stage <> 'in_progress' THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        END IF;

        IF NEW.stage = 'hold' AND (NEW.hold_reason IS NULL OR length(btrim(NEW.hold_reason)) = 0) THEN
            RAISE EXCEPTION 'Hold reason is mandatory when placing a task on hold';
        END IF;

        IF NEW.stage = 'requested' THEN
            NEW.requested_at := COALESCE(NEW.requested_at, clock_timestamp());
        END IF;

        IF NEW.stage = 'completed' THEN
            NEW.completed_at := COALESCE(NEW.completed_at, clock_timestamp());
            IF NEW.completed_by IS NULL THEN
                NEW.completed_by := NEW.updated_by;
            END IF;
        END IF;
    END IF;

    IF OLD.stage = 'requested' AND NEW.stage = 'completed' THEN
        IF NEW.completed_by IS NULL THEN
            RAISE EXCEPTION 'Completed task must specify completed_by';
        END IF;
        IF NEW.self_approved = false THEN
            IF EXISTS (
                SELECT 1 FROM task_assignees
                WHERE task_id = NEW.task_id AND employee_id = NEW.completed_by AND deleted_at IS NULL
            ) THEN
                RAISE EXCEPTION 'Assignee cannot approve their own task';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 4. Backfill task_work_logs from tasks.work_logs JSON + actual_minutes reconciliation
--    Never mutates tasks.actual_minutes, never writes activity_logs, never sends notifications.
--    Strict employee fallback: JSON employee_id -> first assignee -> lead -> created_by -> project PM (aborts if NULL).
DO $$
DECLARE
    v_unresolved_seg integer := 0;
    v_unresolved_adj integer := 0;
    v_mismatch integer := 0;
    v_fb_json integer := 0;
    v_fb_assignee integer := 0;
    v_fb_lead integer := 0;
    v_fb_creator integer := 0;
    v_fb_pm integer := 0;
BEGIN
    CREATE TEMP TABLE tmp_seg_backfill ON COMMIT DROP AS
    WITH raw_segs AS (
        SELECT
            t.task_id,
            t.actual_minutes,
            t.started_at AS task_started_at,
            t.created_at AS task_created_at,
            t.lead_employee_id,
            t.created_by AS task_created_by,
            pr.project_manager_id,
            x.ord,
            GREATEST(0::numeric, (x.elem->>'duration_seconds')::numeric) AS dur_sec,
            CASE WHEN x.elem->>'phase' = 'qa' THEN 'qa' ELSE 'development' END AS category,
            NULLIF(btrim(x.elem->>'note'), '') AS description,
            CASE
                WHEN (x.elem->>'timestamp') ~ '^\d{4}-\d{2}-\d{2}' THEN (x.elem->>'timestamp')::timestamptz
                ELSE NULL
            END AS end_ts,
            e_json.emp_id AS valid_json_emp_id,
            (
                SELECT ta.employee_id
                FROM task_assignees ta
                WHERE ta.task_id = t.task_id AND ta.deleted_at IS NULL
                ORDER BY ta.task_assignee_id ASC
                LIMIT 1
            ) AS first_assignee_id
        FROM tasks t
        LEFT JOIN projects pr ON pr.project_id = t.project_id
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(t.work_logs) = 'array' THEN t.work_logs ELSE '[]'::jsonb END
        ) WITH ORDINALITY AS x(elem, ord)
        LEFT JOIN employees e_json ON e_json.emp_id = CASE
            WHEN (x.elem->>'employee_id') ~ '^\d+$' THEN (x.elem->>'employee_id')::int
            ELSE NULL
        END
        WHERE (x.elem ? 'duration_seconds')
          AND (x.elem->>'duration_seconds') ~ '^\d+(\.\d+)?$'
          AND (x.elem->>'duration_seconds')::numeric > 0
    ),
    cum AS (
        SELECT
            r.*,
            SUM(r.dur_sec) OVER (PARTITION BY r.task_id ORDER BY r.ord) AS cum_sec,
            COALESCE(SUM(r.dur_sec) OVER (PARTITION BY r.task_id ORDER BY r.ord ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0::numeric) AS prev_cum_sec
        FROM raw_segs r
    ),
    deltas AS (
        SELECT
            c.*,
            GREATEST(0, (ROUND(c.cum_sec / 60.0) - ROUND(c.prev_cum_sec / 60.0))::int) AS raw_delta_min
        FROM cum c
    ),
    capped AS (
        SELECT
            d.*,
            COALESCE(SUM(d.raw_delta_min) OVER (PARTITION BY d.task_id ORDER BY d.ord ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0)::int AS running_before
        FROM deltas d
    ),
    final_segs AS (
        SELECT
            cp.*,
            LEAST(cp.raw_delta_min, GREATEST(0, COALESCE(cp.actual_minutes, 0) - cp.running_before)) AS duration_minutes,
            COALESCE(
                cp.valid_json_emp_id,
                cp.first_assignee_id,
                cp.lead_employee_id,
                cp.task_created_by,
                cp.project_manager_id
            ) AS resolved_emp_id,
            CASE
                WHEN cp.valid_json_emp_id IS NOT NULL THEN 'json'
                WHEN cp.first_assignee_id IS NOT NULL THEN 'assignee'
                WHEN cp.lead_employee_id IS NOT NULL THEN 'lead'
                WHEN cp.task_created_by IS NOT NULL THEN 'created_by'
                WHEN cp.project_manager_id IS NOT NULL THEN 'pm'
                ELSE 'unresolved'
            END AS fb_tier,
            COALESCE(
                cp.end_ts - make_interval(secs => cp.dur_sec::double precision),
                cp.task_started_at,
                cp.task_created_at,
                clock_timestamp()
            ) AS resolved_started_at,
            COALESCE(cp.end_ts, cp.task_started_at, cp.task_created_at, clock_timestamp()) AS resolved_created_at
        FROM capped cp
    )
    SELECT * FROM final_segs WHERE duration_minutes > 0;

    SELECT COUNT(*)::int INTO v_unresolved_seg FROM tmp_seg_backfill WHERE resolved_emp_id IS NULL;
    IF v_unresolved_seg > 0 THEN
        RAISE EXCEPTION 'Backfill aborted: % segment row(s) have no resolvable employee_id', v_unresolved_seg;
    END IF;

    INSERT INTO task_work_logs (
        task_id, employee_id, category, started_at, duration_minutes,
        description, source, created_at, created_by
    )
    SELECT
        task_id, resolved_emp_id, category, resolved_started_at, duration_minutes,
        description, 'legacy', resolved_created_at, resolved_emp_id
    FROM tmp_seg_backfill
    ORDER BY task_id, ord;

    -- Adjustment rows for any task where actual_minutes > SUM(segment duration_minutes)
    CREATE TEMP TABLE tmp_adj_backfill ON COMMIT DROP AS
    WITH seg_sums AS (
        SELECT task_id, COALESCE(SUM(duration_minutes), 0)::int AS seg_sum
        FROM task_work_logs
        WHERE deleted_at IS NULL
        GROUP BY task_id
    ),
    last_raw AS (
        SELECT DISTINCT ON (t.task_id)
            t.task_id,
            e_json.emp_id AS last_json_emp_id,
            CASE WHEN x.elem->>'phase' = 'qa' THEN 'qa' ELSE 'development' END AS last_phase,
            CASE
                WHEN (x.elem->>'timestamp') ~ '^\d{4}-\d{2}-\d{2}'
                THEN (x.elem->>'timestamp')::timestamptz - make_interval(secs => GREATEST(0::numeric, COALESCE((x.elem->>'duration_seconds')::numeric, 0))::double precision)
                ELSE NULL
            END AS last_seg_started_at
        FROM tasks t
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(t.work_logs) = 'array' THEN t.work_logs ELSE '[]'::jsonb END
        ) WITH ORDINALITY AS x(elem, ord)
        LEFT JOIN employees e_json ON e_json.emp_id = CASE
            WHEN (x.elem->>'employee_id') ~ '^\d+$' THEN (x.elem->>'employee_id')::int
            ELSE NULL
        END
        ORDER BY t.task_id, x.ord DESC
    ),
    qa_only_check AS (
        SELECT
            t.task_id,
            BOOL_AND(x.elem->>'phase' = 'qa') AS all_qa
        FROM tasks t
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(t.work_logs) = 'array' THEN t.work_logs ELSE '[]'::jsonb END
        ) AS x(elem)
        WHERE (x.elem ? 'duration_seconds')
          AND (x.elem->>'duration_seconds') ~ '^\d+(\.\d+)?$'
          AND (x.elem->>'duration_seconds')::numeric > 0
        GROUP BY t.task_id
    ),
    candidates AS (
        SELECT
            t.task_id,
            (COALESCE(t.actual_minutes, 0) - COALESCE(ss.seg_sum, 0))::int AS adj_minutes,
            CASE WHEN COALESCE(qc.all_qa, false) THEN 'qa' ELSE 'development' END AS category,
            lr.last_json_emp_id,
            (
                SELECT ta.employee_id
                FROM task_assignees ta
                WHERE ta.task_id = t.task_id AND ta.deleted_at IS NULL
                ORDER BY ta.task_assignee_id ASC
                LIMIT 1
            ) AS first_assignee_id,
            t.lead_employee_id,
            t.created_by AS task_created_by,
            pr.project_manager_id,
            COALESCE(lr.last_seg_started_at, t.started_at, t.created_at, clock_timestamp()) AS resolved_started_at,
            COALESCE(t.updated_at, t.created_at, clock_timestamp()) AS resolved_created_at
        FROM tasks t
        LEFT JOIN projects pr ON pr.project_id = t.project_id
        LEFT JOIN seg_sums ss ON ss.task_id = t.task_id
        LEFT JOIN last_raw lr ON lr.task_id = t.task_id
        LEFT JOIN qa_only_check qc ON qc.task_id = t.task_id
        WHERE COALESCE(t.actual_minutes, 0) > COALESCE(ss.seg_sum, 0)
    )
    SELECT
        c.*,
        COALESCE(
            c.last_json_emp_id,
            c.first_assignee_id,
            c.lead_employee_id,
            c.task_created_by,
            c.project_manager_id
        ) AS resolved_emp_id,
        CASE
            WHEN c.last_json_emp_id IS NOT NULL THEN 'json'
            WHEN c.first_assignee_id IS NOT NULL THEN 'assignee'
            WHEN c.lead_employee_id IS NOT NULL THEN 'lead'
            WHEN c.task_created_by IS NOT NULL THEN 'created_by'
            WHEN c.project_manager_id IS NOT NULL THEN 'pm'
            ELSE 'unresolved'
        END AS fb_tier
    FROM candidates c;

    SELECT COUNT(*)::int INTO v_unresolved_adj FROM tmp_adj_backfill WHERE resolved_emp_id IS NULL;
    IF v_unresolved_adj > 0 THEN
        RAISE EXCEPTION 'Backfill aborted: % adjustment row(s) have no resolvable employee_id', v_unresolved_adj;
    END IF;

    INSERT INTO task_work_logs (
        task_id, employee_id, category, started_at, duration_minutes,
        description, source, created_at, created_by
    )
    SELECT
        task_id, resolved_emp_id, category, resolved_started_at, adj_minutes,
        'Legacy time adjustment (migrated from work_logs / actual_minutes)',
        'legacy', resolved_created_at, resolved_emp_id
    FROM tmp_adj_backfill
    ORDER BY task_id;

    -- Fallback diagnostics
    SELECT
        COALESCE(SUM(CASE WHEN fb_tier = 'json' THEN 1 ELSE 0 END), 0)::int,
        COALESCE(SUM(CASE WHEN fb_tier = 'assignee' THEN 1 ELSE 0 END), 0)::int,
        COALESCE(SUM(CASE WHEN fb_tier = 'lead' THEN 1 ELSE 0 END), 0)::int,
        COALESCE(SUM(CASE WHEN fb_tier = 'created_by' THEN 1 ELSE 0 END), 0)::int,
        COALESCE(SUM(CASE WHEN fb_tier = 'pm' THEN 1 ELSE 0 END), 0)::int
    INTO v_fb_json, v_fb_assignee, v_fb_lead, v_fb_creator, v_fb_pm
    FROM (
        SELECT fb_tier FROM tmp_seg_backfill
        UNION ALL
        SELECT fb_tier FROM tmp_adj_backfill
    ) all_rows;

    -- Proof invariant: 0 tasks may differ from actual_minutes
    WITH sums AS (
        SELECT task_id, COALESCE(SUM(duration_minutes), 0)::int AS sum_minutes
        FROM task_work_logs
        WHERE deleted_at IS NULL
        GROUP BY task_id
    )
    SELECT COUNT(*)::int INTO v_mismatch
    FROM tasks t
    LEFT JOIN sums s ON s.task_id = t.task_id
    WHERE COALESCE(t.actual_minutes, 0) <> COALESCE(s.sum_minutes, 0);

    RAISE NOTICE 'task_work_logs backfill complete: json=%, assignee=%, lead=%, created_by=%, pm=%, mismatch=%',
        v_fb_json, v_fb_assignee, v_fb_lead, v_fb_creator, v_fb_pm, v_mismatch;

    IF v_mismatch <> 0 THEN
        RAISE EXCEPTION 'Backfill proof failed: % task(s) have actual_minutes <> SUM(duration_minutes)', v_mismatch;
    END IF;
END $$;

-- migrate:down

CREATE OR REPLACE FUNCTION fn_tasks_integrity()
RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
        RETURN NEW;
    END IF;

    IF NEW.task_type_id IS NOT NULL THEN
        PERFORM 1 FROM master_lookup
        WHERE lookup_id = NEW.task_type_id
          AND lookup_type = 'task_type'
          AND is_active = true
          AND deleted_at IS NULL;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'task_type_id % must reference an active master_lookup of type task_type', NEW.task_type_id;
        END IF;
    END IF;

    IF NEW.issue_type_id IS NOT NULL THEN
        IF NEW.parent_task_id IS NOT NULL THEN
            RAISE EXCEPTION 'Sub-tasks cannot have an explicit issue_type_id';
        END IF;
        PERFORM 1 FROM master_lookup
        WHERE lookup_id = NEW.issue_type_id
          AND lookup_type = 'issue_type'
          AND is_active = true
          AND deleted_at IS NULL;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'issue_type_id % must reference an active master_lookup of type issue_type', NEW.issue_type_id;
        END IF;
    END IF;

    IF NEW.epic_id IS NOT NULL THEN
        IF NEW.parent_task_id IS NOT NULL THEN
            RAISE EXCEPTION 'Sub-tasks cannot have an explicit epic_id';
        END IF;
        PERFORM 1 FROM project_epics
        WHERE epic_id = NEW.epic_id
          AND deleted_at IS NULL
          AND project_id = NEW.project_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'epic_id % must belong to an active epic of the same project', NEW.epic_id;
        END IF;
    END IF;

    IF TG_OP = 'INSERT' THEN
        IF NEW.stage = 'requested' AND NEW.requested_at IS NULL THEN
            NEW.requested_at := clock_timestamp();
        END IF;
        IF NEW.stage = 'hold' AND (NEW.hold_reason IS NULL OR length(btrim(NEW.hold_reason)) = 0) THEN
            RAISE EXCEPTION 'Hold reason is mandatory when placing a task on hold';
        END IF;
        RETURN NEW;
    END IF;

    NEW.row_version := OLD.row_version + 1;

    IF OLD.stage = 'completed' AND NEW.stage <> 'completed' THEN
        IF NOT (
            NEW.stage = 'in_progress'
            AND NEW.completed_at IS NULL
            AND NEW.completed_by IS NULL
            AND NEW.self_approved = false
            AND NEW.review_note IS NOT NULL
            AND length(btrim(NEW.review_note)) > 0
            AND NEW.task_code IS NOT DISTINCT FROM OLD.task_code
            AND NEW.title IS NOT DISTINCT FROM OLD.title
            AND NEW.description IS NOT DISTINCT FROM OLD.description
            AND NEW.priority IS NOT DISTINCT FROM OLD.priority
            AND NEW.task_type_id IS NOT DISTINCT FROM OLD.task_type_id
            AND NEW.issue_type_id IS NOT DISTINCT FROM OLD.issue_type_id
            AND NEW.epic_id IS NOT DISTINCT FROM OLD.epic_id
            AND NEW.rank IS NOT DISTINCT FROM OLD.rank
            AND NEW.due_date IS NOT DISTINCT FROM OLD.due_date
            AND NEW.start_date IS NOT DISTINCT FROM OLD.start_date
            AND NEW.allocated_minutes IS NOT DISTINCT FROM OLD.allocated_minutes
            AND NEW.requested_at IS NOT DISTINCT FROM OLD.requested_at
            AND NEW.project_id IS NOT DISTINCT FROM OLD.project_id
            AND NEW.hold_reason IS NOT DISTINCT FROM OLD.hold_reason
            AND NEW.source IS NOT DISTINCT FROM OLD.source
            AND NEW.parent_task_id IS NOT DISTINCT FROM OLD.parent_task_id
            AND NEW.lead_employee_id IS NOT DISTINCT FROM OLD.lead_employee_id
            AND NEW.has_sub_tasks IS NOT DISTINCT FROM OLD.has_sub_tasks
            AND NEW.other_task_type IS NOT DISTINCT FROM OLD.other_task_type
            AND NEW.started_at IS NOT DISTINCT FROM OLD.started_at
            AND NEW.actual_minutes IS NOT DISTINCT FROM OLD.actual_minutes
            AND NEW.is_timer_running IS NOT DISTINCT FROM OLD.is_timer_running
            AND NEW.timer_started_at IS NOT DISTINCT FROM OLD.timer_started_at
            AND NEW.work_logs IS NOT DISTINCT FROM OLD.work_logs
            AND NEW.sprint_id IS NOT DISTINCT FROM OLD.sprint_id
            AND NEW.qa_assignee_id IS NOT DISTINCT FROM OLD.qa_assignee_id
            AND NEW.story_points IS NOT DISTINCT FROM OLD.story_points
            AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at
            AND NEW.deleted_by IS NOT DISTINCT FROM OLD.deleted_by
        ) THEN
            RAISE EXCEPTION 'Approved task is locked and cannot be moved to any other stage';
        END IF;
    END IF;

    IF OLD.stage = 'completed' AND NEW.stage = 'completed' THEN
        IF NOT (
            (
                (OLD.epic_id IS NOT NULL AND NEW.epic_id IS NULL AND NEW.rank IS NOT DISTINCT FROM OLD.rank)
                OR (NEW.rank IS DISTINCT FROM OLD.rank AND NEW.epic_id IS NOT DISTINCT FROM OLD.epic_id)
            )
            AND NEW.task_code IS NOT DISTINCT FROM OLD.task_code
            AND NEW.title IS NOT DISTINCT FROM OLD.title
            AND NEW.description IS NOT DISTINCT FROM OLD.description
            AND NEW.priority IS NOT DISTINCT FROM OLD.priority
            AND NEW.task_type_id IS NOT DISTINCT FROM OLD.task_type_id
            AND NEW.issue_type_id IS NOT DISTINCT FROM OLD.issue_type_id
            AND NEW.due_date IS NOT DISTINCT FROM OLD.due_date
            AND NEW.start_date IS NOT DISTINCT FROM OLD.start_date
            AND NEW.allocated_minutes IS NOT DISTINCT FROM OLD.allocated_minutes
            AND NEW.stage IS NOT DISTINCT FROM OLD.stage
            AND NEW.review_note IS NOT DISTINCT FROM OLD.review_note
            AND NEW.requested_at IS NOT DISTINCT FROM OLD.requested_at
            AND NEW.completed_at IS NOT DISTINCT FROM OLD.completed_at
            AND NEW.completed_by IS NOT DISTINCT FROM OLD.completed_by
            AND NEW.self_approved IS NOT DISTINCT FROM OLD.self_approved
            AND NEW.project_id IS NOT DISTINCT FROM OLD.project_id
            AND NEW.hold_reason IS NOT DISTINCT FROM OLD.hold_reason
            AND NEW.source IS NOT DISTINCT FROM OLD.source
            AND NEW.parent_task_id IS NOT DISTINCT FROM OLD.parent_task_id
            AND NEW.lead_employee_id IS NOT DISTINCT FROM OLD.lead_employee_id
            AND NEW.has_sub_tasks IS NOT DISTINCT FROM OLD.has_sub_tasks
            AND NEW.other_task_type IS NOT DISTINCT FROM OLD.other_task_type
            AND NEW.started_at IS NOT DISTINCT FROM OLD.started_at
            AND NEW.actual_minutes IS NOT DISTINCT FROM OLD.actual_minutes
            AND NEW.is_timer_running IS NOT DISTINCT FROM OLD.is_timer_running
            AND NEW.timer_started_at IS NOT DISTINCT FROM OLD.timer_started_at
            AND NEW.work_logs IS NOT DISTINCT FROM OLD.work_logs
            AND NEW.sprint_id IS NOT DISTINCT FROM OLD.sprint_id
            AND NEW.qa_assignee_id IS NOT DISTINCT FROM OLD.qa_assignee_id
            AND NEW.story_points IS NOT DISTINCT FROM OLD.story_points
            AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at
            AND NEW.deleted_by IS NOT DISTINCT FROM OLD.deleted_by
        ) THEN
            RAISE EXCEPTION 'Approved task is locked: cannot be updated';
        END IF;
    END IF;

    IF OLD.stage <> NEW.stage THEN
        IF OLD.stage = 'assigned' AND NEW.stage NOT IN ('in_progress', 'hold') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        ELSIF OLD.stage = 'in_progress' AND NEW.stage NOT IN ('hold', 'in_qa', 'requested') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        ELSIF OLD.stage = 'in_qa' AND NEW.stage NOT IN ('requested', 'in_progress') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        ELSIF OLD.stage = 'hold' AND NEW.stage NOT IN ('assigned', 'in_progress') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        ELSIF OLD.stage = 'requested' AND NEW.stage NOT IN ('in_progress', 'completed') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        ELSIF OLD.stage = 'completed' AND NEW.stage <> 'in_progress' THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        END IF;

        IF NEW.stage = 'hold' AND (NEW.hold_reason IS NULL OR length(btrim(NEW.hold_reason)) = 0) THEN
            RAISE EXCEPTION 'Hold reason is mandatory when placing a task on hold';
        END IF;

        IF NEW.stage = 'requested' THEN
            NEW.requested_at := COALESCE(NEW.requested_at, clock_timestamp());
        END IF;

        IF NEW.stage = 'completed' THEN
            NEW.completed_at := COALESCE(NEW.completed_at, clock_timestamp());
            IF NEW.completed_by IS NULL THEN
                NEW.completed_by := NEW.updated_by;
            END IF;
        END IF;
    END IF;

    IF OLD.stage = 'requested' AND NEW.stage = 'completed' THEN
        IF NEW.completed_by IS NULL THEN
            RAISE EXCEPTION 'Completed task must specify completed_by';
        END IF;
        IF NEW.self_approved = false THEN
            IF EXISTS (
                SELECT 1 FROM task_assignees
                WHERE task_id = NEW.task_id AND employee_id = NEW.completed_by AND deleted_at IS NULL
            ) THEN
                RAISE EXCEPTION 'Assignee cannot approve their own task';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

ALTER TABLE tasks DROP CONSTRAINT IF EXISTS fk_tasks_timer_started_by;
ALTER TABLE tasks DROP COLUMN IF EXISTS timer_started_by;

REVOKE SELECT ON task_work_logs FROM pulse_readonly;
REVOKE SELECT, INSERT, UPDATE ON task_work_logs FROM pulse_app;

DROP TRIGGER IF EXISTS trg_handle_update_audit_task_work_logs ON task_work_logs;
DROP TRIGGER IF EXISTS trg_prevent_truncate_task_work_logs ON task_work_logs;
DROP TRIGGER IF EXISTS trg_prevent_hard_delete_task_work_logs ON task_work_logs;

DROP INDEX IF EXISTS ix_task_work_logs_category;
DROP INDEX IF EXISTS ix_task_work_logs_emp_started;
DROP INDEX IF EXISTS ix_task_work_logs_task_id;

DROP TABLE IF EXISTS task_work_logs;
