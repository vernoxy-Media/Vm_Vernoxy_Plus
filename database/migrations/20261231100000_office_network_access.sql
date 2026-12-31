-- migrate:up

-- Office network access: staff use the app from the office internet, Admins from anywhere, and an Admin can let one
-- person work from anywhere until a date. Starts switched off, so applying this changes nothing for anybody.

-- Allowed to work from anywhere until this moment; empty or in the past means office only.
ALTER TABLE employees ADD COLUMN IF NOT EXISTS remote_access_until timestamptz NULL;

CREATE INDEX IF NOT EXISTS ix_employees_remote_access_until
    ON employees (remote_access_until) WHERE remote_access_until IS NOT NULL;

-- One row only. mode: off = no check, monitor = only record who would be blocked, enforce = block.
CREATE TABLE IF NOT EXISTS network_access_settings (
    settings_id        smallint    NOT NULL DEFAULT 1,
    mode               varchar(10) NOT NULL DEFAULT 'off',
    allowed_networks   jsonb       NOT NULL DEFAULT '[]'::jsonb,
    admin_otp_outside  boolean     NOT NULL DEFAULT false,
    updated_at         timestamptz NULL,
    updated_by         integer     NULL,
    CONSTRAINT pk_network_access_settings PRIMARY KEY (settings_id),
    CONSTRAINT fk_network_access_settings_updated_by FOREIGN KEY (updated_by) REFERENCES employees(emp_id),
    CONSTRAINT ck_network_access_settings_single CHECK (settings_id = 1),
    CONSTRAINT ck_network_access_settings_mode CHECK (mode IN ('off', 'monitor', 'enforce')),
    CONSTRAINT ck_network_access_settings_networks CHECK (jsonb_typeof(allowed_networks) = 'array'),
    CONSTRAINT ck_network_access_settings_enforce CHECK (mode <> 'enforce' OR jsonb_array_length(allowed_networks) > 0)
);
INSERT INTO network_access_settings (settings_id) VALUES (1) ON CONFLICT DO NOTHING;

-- Who was blocked, who got access from anywhere, and who changed the settings. Rows are never changed.
CREATE TABLE IF NOT EXISTS network_access_events (
    event_id      bigint GENERATED ALWAYS AS IDENTITY,
    event_type    varchar(20)  NOT NULL,
    emp_id        integer      NULL,
    actor_emp_id  integer      NULL,
    ip_address    varchar(45)  NULL,
    details       jsonb        NOT NULL DEFAULT '{}'::jsonb,
    created_at    timestamptz  NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT pk_network_access_events PRIMARY KEY (event_id),
    CONSTRAINT fk_network_access_events_emp_id FOREIGN KEY (emp_id) REFERENCES employees(emp_id),
    CONSTRAINT fk_network_access_events_actor FOREIGN KEY (actor_emp_id) REFERENCES employees(emp_id),
    CONSTRAINT ck_network_access_events_type CHECK (
        event_type IN ('blocked', 'would_block', 'remote_granted', 'remote_revoked', 'settings_changed')
    )
);
CREATE INDEX IF NOT EXISTS ix_network_access_events_emp ON network_access_events (emp_id, event_id DESC);

CREATE OR REPLACE FUNCTION fn_prevent_network_access_event_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'network_access_events is append-only';
END;
$$;

CREATE TRIGGER trg_prevent_network_access_event_change
    BEFORE UPDATE OR DELETE ON network_access_events
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_network_access_event_change();

CREATE TRIGGER trg_prevent_truncate_network_access_events
    BEFORE TRUNCATE ON network_access_events
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

-- migrate:down

DROP TABLE IF EXISTS network_access_events;
DROP FUNCTION IF EXISTS fn_prevent_network_access_event_change();
DROP TABLE IF EXISTS network_access_settings;
DROP INDEX IF EXISTS ix_employees_remote_access_until;
ALTER TABLE employees DROP COLUMN IF EXISTS remote_access_until;
