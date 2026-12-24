-- migrate:up

-- ============================================================================
-- 1. Custom fields (Item 17)
-- ============================================================================

CREATE TABLE IF NOT EXISTS project_custom_fields (
    field_id     SERIAL PRIMARY KEY,
    project_id   INTEGER      NOT NULL REFERENCES projects(project_id),
    name         VARCHAR(100) NOT NULL,
    field_type   VARCHAR(20)  NOT NULL,
    description  VARCHAR(500) NULL,
    is_required  BOOLEAN      NOT NULL DEFAULT false,
    position     INTEGER      NOT NULL DEFAULT 0,
    is_archived  BOOLEAN      NOT NULL DEFAULT false,
    created_by   INTEGER      NULL REFERENCES employees(emp_id),
    updated_by   INTEGER      NULL REFERENCES employees(emp_id),
    created_at   TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    updated_at   TIMESTAMPTZ(6) NULL,
    deleted_at   TIMESTAMPTZ(6) NULL,
    deleted_by   INTEGER      NULL REFERENCES employees(emp_id),
    CONSTRAINT ck_project_custom_fields_type CHECK (
        field_type IN ('short_text', 'paragraph', 'number', 'date', 'single_select', 'multi_select', 'user')
    ),
    CONSTRAINT ck_project_custom_fields_name_nonempty CHECK (length(btrim(name)) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_project_custom_fields_project_name
    ON project_custom_fields (project_id, lower(btrim(name)))
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_project_custom_fields_project_pos
    ON project_custom_fields (project_id, position)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_prevent_hard_delete_project_custom_fields
    BEFORE DELETE ON project_custom_fields
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_prevent_truncate_project_custom_fields
    BEFORE TRUNCATE ON project_custom_fields
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

CREATE TRIGGER trg_handle_update_audit_project_custom_fields
    BEFORE UPDATE ON project_custom_fields
    FOR EACH ROW EXECUTE FUNCTION fn_handle_update_audit();

CREATE TABLE IF NOT EXISTS project_custom_field_options (
    option_id    SERIAL PRIMARY KEY,
    field_id     INTEGER      NOT NULL REFERENCES project_custom_fields(field_id) ON DELETE CASCADE,
    label        VARCHAR(120) NOT NULL,
    color        VARCHAR(20)  NULL,
    position     INTEGER      NOT NULL DEFAULT 0,
    is_archived  BOOLEAN      NOT NULL DEFAULT false,
    created_at   TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    deleted_at   TIMESTAMPTZ(6) NULL,
    CONSTRAINT ck_project_custom_field_options_label_nonempty CHECK (length(btrim(label)) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_custom_field_options_label
    ON project_custom_field_options (field_id, lower(btrim(label)))
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_custom_field_options_field_pos
    ON project_custom_field_options (field_id, position)
    WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS task_custom_field_values (
    value_id     BIGSERIAL PRIMARY KEY,
    task_id      INTEGER      NOT NULL REFERENCES tasks(task_id) ON DELETE CASCADE,
    field_id     INTEGER      NOT NULL REFERENCES project_custom_fields(field_id) ON DELETE CASCADE,
    value_type   VARCHAR(20)  NOT NULL,
    text_value   TEXT         NULL,
    number_value NUMERIC(18, 4) NULL,
    date_value   DATE         NULL,
    option_id    INTEGER      NULL REFERENCES project_custom_field_options(option_id),
    employee_id  INTEGER      NULL REFERENCES employees(emp_id),
    created_by   INTEGER      NULL REFERENCES employees(emp_id),
    updated_by   INTEGER      NULL REFERENCES employees(emp_id),
    created_at   TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    updated_at   TIMESTAMPTZ(6) NULL,
    deleted_at   TIMESTAMPTZ(6) NULL,
    deleted_by   INTEGER      NULL REFERENCES employees(emp_id),
    CONSTRAINT ck_task_cfv_value_type CHECK (
        value_type IN ('short_text', 'paragraph', 'number', 'date', 'single_select', 'multi_select', 'user')
    ),
    CONSTRAINT chk_task_cfv_type_columns CHECK (
        (value_type IN ('short_text', 'paragraph') AND text_value IS NOT NULL AND number_value IS NULL AND date_value IS NULL AND option_id IS NULL AND employee_id IS NULL)
        OR (value_type = 'number' AND number_value IS NOT NULL AND text_value IS NULL AND date_value IS NULL AND option_id IS NULL AND employee_id IS NULL)
        OR (value_type = 'date' AND date_value IS NOT NULL AND text_value IS NULL AND number_value IS NULL AND option_id IS NULL AND employee_id IS NULL)
        OR (value_type IN ('single_select', 'multi_select') AND option_id IS NOT NULL AND text_value IS NULL AND number_value IS NULL AND date_value IS NULL AND employee_id IS NULL)
        OR (value_type = 'user' AND employee_id IS NOT NULL AND text_value IS NULL AND number_value IS NULL AND date_value IS NULL AND option_id IS NULL)
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_task_cfv_single
    ON task_custom_field_values (task_id, field_id)
    WHERE deleted_at IS NULL AND value_type <> 'multi_select';

CREATE UNIQUE INDEX IF NOT EXISTS uq_task_cfv_multi
    ON task_custom_field_values (task_id, field_id, option_id)
    WHERE deleted_at IS NULL AND value_type = 'multi_select';

CREATE INDEX IF NOT EXISTS ix_task_cfv_field_id
    ON task_custom_field_values (field_id)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_task_cfv_task_id
    ON task_custom_field_values (task_id)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_prevent_hard_delete_task_custom_field_values
    BEFORE DELETE ON task_custom_field_values
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_prevent_truncate_task_custom_field_values
    BEFORE TRUNCATE ON task_custom_field_values
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

CREATE TRIGGER trg_handle_update_audit_task_custom_field_values
    BEFORE UPDATE ON task_custom_field_values
    FOR EACH ROW EXECUTE FUNCTION fn_handle_update_audit();

-- ============================================================================
-- 2. Recurring tasks (Item 20)
-- ============================================================================

CREATE TABLE IF NOT EXISTS task_recurrences (
    recurrence_id        SERIAL PRIMARY KEY,
    project_id           INTEGER      NOT NULL REFERENCES projects(project_id),
    template_task_id     INTEGER      NOT NULL REFERENCES tasks(task_id),
    frequency            VARCHAR(20)  NOT NULL,
    interval_count       INTEGER      NOT NULL DEFAULT 1,
    days_of_week         SMALLINT[]   NULL,
    day_of_month         SMALLINT     NULL,
    is_last_day_of_month BOOLEAN      NOT NULL DEFAULT false,
    start_date           DATE         NOT NULL,
    end_type             VARCHAR(20)  NOT NULL,
    end_date             DATE         NULL,
    max_occurrences      INTEGER      NULL,
    occurrences_created  INTEGER      NOT NULL DEFAULT 0,
    due_offset_days      INTEGER      NOT NULL DEFAULT 0,
    next_run_date        DATE         NULL,
    status               VARCHAR(20)  NOT NULL DEFAULT 'active',
    pause_reason         VARCHAR(300) NULL,
    last_error           VARCHAR(500) NULL,
    last_run_at          TIMESTAMPTZ(6) NULL,
    created_by           INTEGER      NOT NULL REFERENCES employees(emp_id),
    updated_by           INTEGER      NULL REFERENCES employees(emp_id),
    created_at           TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    updated_at           TIMESTAMPTZ(6) NULL,
    deleted_at           TIMESTAMPTZ(6) NULL,
    deleted_by           INTEGER      NULL REFERENCES employees(emp_id),
    CONSTRAINT ck_task_recurrences_frequency CHECK (frequency IN ('daily', 'weekly', 'monthly')),
    CONSTRAINT ck_task_recurrences_interval CHECK (interval_count >= 1 AND interval_count <= 365),
    CONSTRAINT ck_task_recurrences_dom CHECK (day_of_month IS NULL OR (day_of_month >= 1 AND day_of_month <= 31)),
    CONSTRAINT ck_task_recurrences_end_type CHECK (end_type IN ('never', 'on_date', 'after_count')),
    CONSTRAINT ck_task_recurrences_max_occ CHECK (max_occurrences IS NULL OR max_occurrences >= 1),
    CONSTRAINT ck_task_recurrences_due_offset CHECK (due_offset_days >= 0 AND due_offset_days <= 365),
    CONSTRAINT ck_task_recurrences_status CHECK (status IN ('active', 'paused', 'completed'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_task_recurrences_template
    ON task_recurrences (template_task_id)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_task_recurrences_due
    ON task_recurrences (status, next_run_date)
    WHERE deleted_at IS NULL AND status = 'active';

CREATE TRIGGER trg_prevent_hard_delete_task_recurrences
    BEFORE DELETE ON task_recurrences
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_prevent_truncate_task_recurrences
    BEFORE TRUNCATE ON task_recurrences
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

CREATE TRIGGER trg_handle_update_audit_task_recurrences
    BEFORE UPDATE ON task_recurrences
    FOR EACH ROW EXECUTE FUNCTION fn_handle_update_audit();

CREATE TABLE IF NOT EXISTS task_recurrence_runs (
    run_id          BIGSERIAL PRIMARY KEY,
    recurrence_id   INTEGER      NOT NULL REFERENCES task_recurrences(recurrence_id) ON DELETE CASCADE,
    occurrence_date DATE         NOT NULL,
    created_task_id INTEGER      NULL REFERENCES tasks(task_id),
    status          VARCHAR(20)  NOT NULL DEFAULT 'created',
    note            VARCHAR(500) NULL,
    created_at      TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT ck_task_recurrence_runs_status CHECK (status IN ('created', 'skipped', 'failed')),
    CONSTRAINT uq_task_recurrence_runs_occ UNIQUE (recurrence_id, occurrence_date)
);

-- ============================================================================
-- 3. Email notifications & preferences (Item 22)
-- ============================================================================

CREATE TABLE IF NOT EXISTS notification_preferences (
    pref_id     SERIAL PRIMARY KEY,
    employee_id INTEGER      NOT NULL REFERENCES employees(emp_id) ON DELETE CASCADE,
    event_key   VARCHAR(40)  NOT NULL,
    channel     VARCHAR(20)  NOT NULL,
    enabled     BOOLEAN      NOT NULL,
    updated_at  TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT ck_notification_prefs_event CHECK (
        event_key IN ('issue_assigned', 'issue_mentioned', 'issue_commented', 'issue_status_changed', 'issue_moved', 'issue_due_digest')
    ),
    CONSTRAINT ck_notification_prefs_channel CHECK (channel IN ('in_app', 'email')),
    CONSTRAINT uq_notification_prefs_emp_event_channel UNIQUE (employee_id, event_key, channel)
);

ALTER TABLE employees
    ADD COLUMN IF NOT EXISTS email_digest_mode VARCHAR(20) NOT NULL DEFAULT 'instant';

ALTER TABLE employees
    DROP CONSTRAINT IF EXISTS ck_employees_email_digest_mode;

ALTER TABLE employees
    ADD CONSTRAINT ck_employees_email_digest_mode
    CHECK (email_digest_mode IN ('instant', 'daily_digest', 'never')) NOT VALID;

CREATE TABLE IF NOT EXISTS email_outbox (
    outbox_id       BIGSERIAL PRIMARY KEY,
    recipient_id    INTEGER      NOT NULL REFERENCES employees(emp_id),
    recipient_email VARCHAR(255) NOT NULL,
    event_key       VARCHAR(40)  NOT NULL,
    task_id         INTEGER      NULL REFERENCES tasks(task_id) ON DELETE SET NULL,
    task_code       VARCHAR(30)  NULL,
    task_title      VARCHAR(300) NULL,
    actor_id        INTEGER      NULL REFERENCES employees(emp_id),
    actor_name      VARCHAR(150) NULL,
    summary_line    TEXT         NOT NULL,
    comment_body    TEXT         NULL,
    dedupe_key      VARCHAR(120) NULL,
    status          VARCHAR(20)  NOT NULL DEFAULT 'pending',
    attempts        INTEGER      NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    send_after      TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    claimed_at      TIMESTAMPTZ(6) NULL,
    sent_at         TIMESTAMPTZ(6) NULL,
    last_error      TEXT         NULL,
    created_at      TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT ck_email_outbox_status CHECK (status IN ('pending', 'processing', 'sent', 'failed'))
);

CREATE INDEX IF NOT EXISTS ix_email_outbox_pending
    ON email_outbox (send_after, next_attempt_at)
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS ix_email_outbox_processing
    ON email_outbox (claimed_at)
    WHERE status = 'processing';

CREATE UNIQUE INDEX IF NOT EXISTS uq_email_outbox_dedupe
    ON email_outbox (recipient_id, dedupe_key)
    WHERE dedupe_key IS NOT NULL;


-- migrate:down

DROP INDEX IF EXISTS uq_email_outbox_dedupe;
DROP INDEX IF EXISTS ix_email_outbox_processing;
DROP INDEX IF EXISTS ix_email_outbox_pending;
DROP TABLE IF EXISTS email_outbox;

ALTER TABLE employees DROP CONSTRAINT IF EXISTS ck_employees_email_digest_mode;
ALTER TABLE employees DROP COLUMN IF EXISTS email_digest_mode;

DROP TABLE IF EXISTS notification_preferences;

DROP TABLE IF EXISTS task_recurrence_runs;
DROP TRIGGER IF EXISTS trg_handle_update_audit_task_recurrences ON task_recurrences;
DROP TRIGGER IF EXISTS trg_prevent_truncate_task_recurrences ON task_recurrences;
DROP TRIGGER IF EXISTS trg_prevent_hard_delete_task_recurrences ON task_recurrences;
DROP INDEX IF EXISTS ix_task_recurrences_due;
DROP INDEX IF EXISTS uq_task_recurrences_template;
DROP TABLE IF EXISTS task_recurrences;

DROP TRIGGER IF EXISTS trg_handle_update_audit_task_custom_field_values ON task_custom_field_values;
DROP TRIGGER IF EXISTS trg_prevent_truncate_task_custom_field_values ON task_custom_field_values;
DROP TRIGGER IF EXISTS trg_prevent_hard_delete_task_custom_field_values ON task_custom_field_values;
DROP INDEX IF EXISTS ix_task_cfv_task_id;
DROP INDEX IF EXISTS ix_task_cfv_field_id;
DROP INDEX IF EXISTS uq_task_cfv_multi;
DROP INDEX IF EXISTS uq_task_cfv_single;
DROP TABLE IF EXISTS task_custom_field_values;

DROP INDEX IF EXISTS ix_custom_field_options_field_pos;
DROP INDEX IF EXISTS uq_custom_field_options_label;
DROP TABLE IF EXISTS project_custom_field_options;

DROP TRIGGER IF EXISTS trg_handle_update_audit_project_custom_fields ON project_custom_fields;
DROP TRIGGER IF EXISTS trg_prevent_truncate_project_custom_fields ON project_custom_fields;
DROP TRIGGER IF EXISTS trg_prevent_hard_delete_project_custom_fields ON project_custom_fields;
DROP INDEX IF EXISTS ix_project_custom_fields_project_pos;
DROP INDEX IF EXISTS uq_project_custom_fields_project_name;
DROP TABLE IF EXISTS project_custom_fields;
