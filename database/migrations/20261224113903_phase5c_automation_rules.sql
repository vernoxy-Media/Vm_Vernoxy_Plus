-- migrate:up

-- ============================================================================
-- 1. Project Automation Rules (Item 16)
-- ============================================================================

CREATE TABLE IF NOT EXISTS automation_rules (
    rule_id               SERIAL PRIMARY KEY,
    project_id            INTEGER      NOT NULL REFERENCES projects(project_id),
    name                  VARCHAR(150) NOT NULL,
    description           VARCHAR(500) NULL,
    is_enabled            BOOLEAN      NOT NULL DEFAULT true,
    disabled_reason       VARCHAR(50)  NULL,
    owner_emp_id          INTEGER      NOT NULL REFERENCES employees(emp_id),
    trigger_type          VARCHAR(40)  NOT NULL,
    definition_version    SMALLINT     NOT NULL DEFAULT 1,
    definition            JSONB        NOT NULL,
    allow_other_rules     BOOLEAN      NOT NULL DEFAULT false,
    notify_owner_on_error BOOLEAN      NOT NULL DEFAULT true,
    next_run_at           TIMESTAMPTZ(6) NULL,
    last_run_at           TIMESTAMPTZ(6) NULL,
    last_run_status       VARCHAR(30)  NULL,
    created_by            INTEGER      NULL REFERENCES employees(emp_id),
    updated_by            INTEGER      NULL REFERENCES employees(emp_id),
    created_at            TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    updated_at            TIMESTAMPTZ(6) NULL,
    deleted_at            TIMESTAMPTZ(6) NULL,
    deleted_by            INTEGER      NULL REFERENCES employees(emp_id),
    CONSTRAINT ck_automation_rules_name_nonempty CHECK (length(btrim(name)) > 0),
    CONSTRAINT ck_automation_rules_trigger_type CHECK (
        trigger_type IN ('issue_created', 'status_changed', 'field_changed', 'all_subtasks_done', 'scheduled', 'manual')
    ),
    CONSTRAINT ck_automation_rules_last_status CHECK (
        last_run_status IS NULL OR last_run_status IN ('SUCCESS', 'NO_ACTIONS', 'SOME_ERRORS', 'FAILED', 'LOOP_STOPPED', 'THROTTLED')
    )
);

CREATE INDEX IF NOT EXISTS ix_automation_rules_project_trigger
    ON automation_rules (project_id, trigger_type)
    WHERE deleted_at IS NULL AND is_enabled = true;

CREATE INDEX IF NOT EXISTS ix_automation_rules_project_all
    ON automation_rules (project_id, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_automation_rules_scheduled_due
    ON automation_rules (next_run_at)
    WHERE deleted_at IS NULL AND is_enabled = true AND trigger_type = 'scheduled';

CREATE TRIGGER trg_prevent_hard_delete_automation_rules
    BEFORE DELETE ON automation_rules
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_prevent_truncate_automation_rules
    BEFORE TRUNCATE ON automation_rules
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

CREATE TRIGGER trg_handle_update_audit_automation_rules
    BEFORE UPDATE ON automation_rules
    FOR EACH ROW EXECUTE FUNCTION fn_handle_update_audit();

-- ============================================================================
-- 2. Automation Event Queue (transactional outbox; pruned after 7 days)
-- ============================================================================

CREATE TABLE IF NOT EXISTS automation_event_queue (
    event_id         BIGSERIAL PRIMARY KEY,
    project_id       INTEGER      NOT NULL REFERENCES projects(project_id),
    task_id          INTEGER      NULL REFERENCES tasks(task_id),
    trigger_type     VARCHAR(40)  NOT NULL,
    initiator_emp_id INTEGER      NULL REFERENCES employees(emp_id),
    payload          JSONB        NOT NULL DEFAULT '{}'::jsonb,
    source_rule_id   INTEGER      NULL REFERENCES automation_rules(rule_id),
    chain_depth      INTEGER      NOT NULL DEFAULT 0,
    status           VARCHAR(20)  NOT NULL DEFAULT 'pending',
    attempts         INTEGER      NOT NULL DEFAULT 0,
    next_attempt_at  TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    claimed_at       TIMESTAMPTZ(6) NULL,
    last_error       TEXT         NULL,
    created_at       TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT ck_automation_queue_status CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
    CONSTRAINT ck_automation_queue_trigger CHECK (
        trigger_type IN ('issue_created', 'status_changed', 'field_changed', 'all_subtasks_done')
    )
);

CREATE INDEX IF NOT EXISTS ix_automation_queue_pending
    ON automation_event_queue (next_attempt_at, event_id)
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS ix_automation_queue_processing
    ON automation_event_queue (claimed_at)
    WHERE status = 'processing';

CREATE INDEX IF NOT EXISTS ix_automation_queue_prune
    ON automation_event_queue (created_at)
    WHERE status IN ('completed', 'failed');

-- ============================================================================
-- 3. Automation Executions & Action Results (audit log; pruned after 90 days)
-- ============================================================================

CREATE TABLE IF NOT EXISTS automation_executions (
    execution_id     BIGSERIAL PRIMARY KEY,
    rule_id          INTEGER      NOT NULL REFERENCES automation_rules(rule_id),
    project_id       INTEGER      NOT NULL REFERENCES projects(project_id),
    event_id         BIGINT       NULL REFERENCES automation_event_queue(event_id) ON DELETE SET NULL,
    trigger_type     VARCHAR(40)  NOT NULL,
    task_id          INTEGER      NULL REFERENCES tasks(task_id),
    issue_key        VARCHAR(30)  NULL,
    initiator_emp_id INTEGER      NULL REFERENCES employees(emp_id),
    status           VARCHAR(20)  NOT NULL,
    error_message    TEXT         NULL,
    started_at       TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    duration_ms      INTEGER      NOT NULL DEFAULT 0,
    chain_depth      INTEGER      NOT NULL DEFAULT 0,
    CONSTRAINT ck_automation_exec_status CHECK (
        status IN ('SUCCESS', 'NO_ACTIONS', 'SOME_ERRORS', 'FAILED', 'LOOP_STOPPED', 'THROTTLED')
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_automation_exec_event_rule
    ON automation_executions (event_id, rule_id)
    WHERE event_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS ix_automation_exec_rule_started
    ON automation_executions (rule_id, started_at DESC);

CREATE INDEX IF NOT EXISTS ix_automation_exec_project_started
    ON automation_executions (project_id, started_at DESC);

CREATE INDEX IF NOT EXISTS ix_automation_exec_throttle
    ON automation_executions (rule_id, project_id, started_at DESC);

CREATE TABLE IF NOT EXISTS automation_execution_actions (
    action_exec_id BIGSERIAL PRIMARY KEY,
    execution_id   BIGINT      NOT NULL REFERENCES automation_executions(execution_id) ON DELETE CASCADE,
    action_index   INTEGER     NOT NULL,
    action_type    VARCHAR(40) NOT NULL,
    status         VARCHAR(20) NOT NULL,
    message        TEXT        NULL,
    duration_ms    INTEGER     NOT NULL DEFAULT 0,
    CONSTRAINT ck_automation_exec_action_status CHECK (status IN ('SUCCESS', 'FAILED', 'SKIPPED'))
);

CREATE INDEX IF NOT EXISTS ix_automation_exec_actions_exec
    ON automation_execution_actions (execution_id, action_index);

-- ============================================================================
-- 4. Task Comments Attribution for Automation (author_emp_id stays NOT NULL)
-- ============================================================================

ALTER TABLE task_comments
    ADD COLUMN IF NOT EXISTS author_type VARCHAR(20) NOT NULL DEFAULT 'employee',
    ADD COLUMN IF NOT EXISTS automation_rule_id INTEGER NULL REFERENCES automation_rules(rule_id);

-- migrate:down

ALTER TABLE task_comments
    DROP COLUMN IF EXISTS automation_rule_id,
    DROP COLUMN IF EXISTS author_type;

DROP TABLE IF EXISTS automation_execution_actions;
DROP TABLE IF EXISTS automation_executions;
DROP TABLE IF EXISTS automation_event_queue;

DROP TRIGGER IF EXISTS trg_handle_update_audit_automation_rules ON automation_rules;
DROP TRIGGER IF EXISTS trg_prevent_truncate_automation_rules ON automation_rules;
DROP TRIGGER IF EXISTS trg_prevent_hard_delete_automation_rules ON automation_rules;
DROP TABLE IF EXISTS automation_rules;
