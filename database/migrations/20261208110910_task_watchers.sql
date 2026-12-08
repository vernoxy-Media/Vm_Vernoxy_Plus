-- migrate:up

CREATE TABLE task_watchers (
    task_watcher_id integer GENERATED ALWAYS AS IDENTITY,
    task_id integer NOT NULL,
    employee_id integer NOT NULL,
    added_by integer NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    created_by integer NULL,
    updated_at timestamptz NULL,
    updated_by integer NULL,
    deleted_at timestamptz NULL,
    deleted_by integer NULL,
    CONSTRAINT pk_task_watchers PRIMARY KEY (task_watcher_id),
    CONSTRAINT fk_task_watchers_task_id FOREIGN KEY (task_id) REFERENCES tasks(task_id),
    CONSTRAINT fk_task_watchers_employee_id FOREIGN KEY (employee_id) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_watchers_added_by FOREIGN KEY (added_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_watchers_created_by FOREIGN KEY (created_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_watchers_updated_by FOREIGN KEY (updated_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_watchers_deleted_by FOREIGN KEY (deleted_by) REFERENCES employees(emp_id),
    CONSTRAINT ck_task_watchers_soft_delete CHECK (deleted_by IS NULL OR deleted_at IS NOT NULL)
);

CREATE UNIQUE INDEX ux_task_watchers_active
    ON task_watchers (task_id, employee_id)
    WHERE deleted_at IS NULL;

CREATE INDEX ix_task_watchers_employee
    ON task_watchers (employee_id)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_prevent_hard_delete_task_watchers
    BEFORE DELETE ON task_watchers
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_prevent_truncate_task_watchers
    BEFORE TRUNCATE ON task_watchers
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

CREATE TRIGGER trg_handle_update_audit_task_watchers
    BEFORE UPDATE ON task_watchers
    FOR EACH ROW EXECUTE FUNCTION fn_handle_update_audit();

GRANT SELECT, INSERT, UPDATE ON
    task_watchers
TO pulse_app;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO pulse_app;

-- Backfill watchers only for open (not completed, not deleted) tasks:
-- reporter (created_by), assignees, lead, and QA assignee.
INSERT INTO task_watchers (task_id, employee_id, added_by, created_by)
SELECT DISTINCT src.task_id, src.employee_id, src.added_by, src.added_by
FROM (
    SELECT t.task_id, t.created_by AS employee_id, t.created_by AS added_by
    FROM tasks t
    WHERE t.deleted_at IS NULL
      AND t.stage <> 'completed'
      AND t.created_by IS NOT NULL

    UNION

    SELECT t.task_id, ta.employee_id, t.created_by AS added_by
    FROM tasks t
    JOIN task_assignees ta ON ta.task_id = t.task_id AND ta.deleted_at IS NULL
    WHERE t.deleted_at IS NULL
      AND t.stage <> 'completed'

    UNION

    SELECT t.task_id, t.lead_employee_id AS employee_id, t.created_by AS added_by
    FROM tasks t
    WHERE t.deleted_at IS NULL
      AND t.stage <> 'completed'
      AND t.lead_employee_id IS NOT NULL

    UNION

    SELECT t.task_id, t.qa_assignee_id AS employee_id, t.created_by AS added_by
    FROM tasks t
    WHERE t.deleted_at IS NULL
      AND t.stage <> 'completed'
      AND t.qa_assignee_id IS NOT NULL
) src
JOIN employees e ON e.emp_id = src.employee_id AND e.deleted_at IS NULL AND e.status = 'Active'
ON CONFLICT (task_id, employee_id) WHERE deleted_at IS NULL DO NOTHING;

-- migrate:down
REVOKE SELECT, INSERT, UPDATE ON
    task_watchers
FROM pulse_app;

DROP TRIGGER IF EXISTS trg_handle_update_audit_task_watchers ON task_watchers;
DROP TRIGGER IF EXISTS trg_prevent_truncate_task_watchers ON task_watchers;
DROP TRIGGER IF EXISTS trg_prevent_hard_delete_task_watchers ON task_watchers;
DROP TABLE IF EXISTS task_watchers;
