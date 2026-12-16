-- migrate:up

-- 1. Track actual start and completion timestamps on project_sprints for Burndown & Sprint Reports
ALTER TABLE project_sprints
    ADD COLUMN IF NOT EXISTS started_at timestamptz NULL,
    ADD COLUMN IF NOT EXISTS completed_at timestamptz NULL;

UPDATE project_sprints
SET completed_at = COALESCE(completed_at, updated_at, end_date::timestamptz),
    started_at = COALESCE(started_at, created_at, start_date::timestamptz)
WHERE status = 'completed'
  AND deleted_at IS NULL;

UPDATE project_sprints
SET started_at = COALESCE(started_at, updated_at, created_at)
WHERE status = 'active'
  AND deleted_at IS NULL;

-- 2. Append-only sprint_scope_events ledger
CREATE TABLE sprint_scope_events (
    event_id bigint GENERATED ALWAYS AS IDENTITY,
    sprint_id integer NOT NULL,
    task_id integer NOT NULL,
    event_type varchar(30) NOT NULL,
    old_points numeric(5,1) NULL,
    new_points numeric(5,1) NULL,
    occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    actor_emp_id integer NULL,
    CONSTRAINT pk_sprint_scope_events PRIMARY KEY (event_id),
    CONSTRAINT fk_sprint_scope_events_sprint FOREIGN KEY (sprint_id) REFERENCES project_sprints(sprint_id),
    CONSTRAINT fk_sprint_scope_events_task FOREIGN KEY (task_id) REFERENCES tasks(task_id),
    CONSTRAINT fk_sprint_scope_events_actor FOREIGN KEY (actor_emp_id) REFERENCES employees(emp_id),
    CONSTRAINT ck_sprint_scope_events_type CHECK (
        event_type IN ('added', 'removed', 'completed', 'reopened', 'points_changed')
    )
);

CREATE INDEX ix_sprint_scope_events_sprint_time
    ON sprint_scope_events (sprint_id, occurred_at ASC, event_id ASC);

CREATE INDEX ix_sprint_scope_events_task
    ON sprint_scope_events (task_id, occurred_at ASC);

CREATE OR REPLACE FUNCTION fn_prevent_sprint_scope_events_mutation()
RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'sprint_scope_events is append-only: updates and deletes are strictly prohibited';
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_prevent_update_delete_sprint_scope_events
    BEFORE UPDATE OR DELETE ON sprint_scope_events
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_sprint_scope_events_mutation();

CREATE TRIGGER trg_prevent_truncate_sprint_scope_events
    BEFORE TRUNCATE ON sprint_scope_events
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

GRANT SELECT, INSERT ON sprint_scope_events TO pulse_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO pulse_app;

-- migrate:down

REVOKE SELECT, INSERT ON sprint_scope_events FROM pulse_app;

DROP TRIGGER IF EXISTS trg_prevent_truncate_sprint_scope_events ON sprint_scope_events;
DROP TRIGGER IF EXISTS trg_prevent_update_delete_sprint_scope_events ON sprint_scope_events;
DROP FUNCTION IF EXISTS fn_prevent_sprint_scope_events_mutation();

DROP INDEX IF EXISTS ix_sprint_scope_events_task;
DROP INDEX IF EXISTS ix_sprint_scope_events_sprint_time;
DROP TABLE IF EXISTS sprint_scope_events;

ALTER TABLE project_sprints
    DROP COLUMN IF EXISTS completed_at,
    DROP COLUMN IF EXISTS started_at;
