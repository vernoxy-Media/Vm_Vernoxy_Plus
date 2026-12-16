-- migrate:up

ALTER TABLE master_lookup
    ADD COLUMN IF NOT EXISTS label_inward varchar(150) NULL;

INSERT INTO master_lookup (lookup_type, code, label, label_inward, sort_order, is_active) VALUES
    ('task_link_type', 'blocks',     'blocks',     'is blocked by',    1, true),
    ('task_link_type', 'relates_to', 'relates to', NULL,               2, true),
    ('task_link_type', 'duplicates', 'duplicates', 'is duplicated by', 3, true),
    ('task_link_type', 'clones',     'clones',     'is cloned by',     4, true)
ON CONFLICT (lookup_type, code) WHERE deleted_at IS NULL DO NOTHING;

CREATE TABLE task_links (
    task_link_id integer GENERATED ALWAYS AS IDENTITY,
    source_task_id integer NOT NULL,
    target_task_id integer NOT NULL,
    link_type_id integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    created_by integer NULL,
    updated_at timestamptz NULL,
    updated_by integer NULL,
    deleted_at timestamptz NULL,
    deleted_by integer NULL,
    CONSTRAINT pk_task_links PRIMARY KEY (task_link_id),
    CONSTRAINT fk_task_links_source_task FOREIGN KEY (source_task_id) REFERENCES tasks(task_id),
    CONSTRAINT fk_task_links_target_task FOREIGN KEY (target_task_id) REFERENCES tasks(task_id),
    CONSTRAINT fk_task_links_link_type FOREIGN KEY (link_type_id) REFERENCES master_lookup(lookup_id),
    CONSTRAINT fk_task_links_created_by FOREIGN KEY (created_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_links_updated_by FOREIGN KEY (updated_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_links_deleted_by FOREIGN KEY (deleted_by) REFERENCES employees(emp_id),
    CONSTRAINT ck_task_links_no_self CHECK (source_task_id <> target_task_id),
    CONSTRAINT ck_task_links_soft_delete CHECK (deleted_by IS NULL OR deleted_at IS NOT NULL)
);

CREATE UNIQUE INDEX ux_task_links_active
    ON task_links (source_task_id, target_task_id, link_type_id)
    WHERE deleted_at IS NULL;

CREATE INDEX ix_task_links_source_active
    ON task_links (source_task_id)
    WHERE deleted_at IS NULL;

CREATE INDEX ix_task_links_target_active
    ON task_links (target_task_id)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_prevent_hard_delete_task_links
    BEFORE DELETE ON task_links
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_prevent_truncate_task_links
    BEFORE TRUNCATE ON task_links
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

CREATE TRIGGER trg_handle_update_audit_task_links
    BEFORE UPDATE ON task_links
    FOR EACH ROW EXECUTE FUNCTION fn_handle_update_audit();

GRANT SELECT, INSERT, UPDATE ON
    task_links
TO pulse_app;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO pulse_app;

-- migrate:down
REVOKE SELECT, INSERT, UPDATE ON
    task_links
FROM pulse_app;

DROP TRIGGER IF EXISTS trg_handle_update_audit_task_links ON task_links;
DROP TRIGGER IF EXISTS trg_prevent_truncate_task_links ON task_links;
DROP TRIGGER IF EXISTS trg_prevent_hard_delete_task_links ON task_links;

DROP TABLE IF EXISTS task_links;

UPDATE master_lookup
SET deleted_at = clock_timestamp(),
    updated_at = clock_timestamp()
WHERE lookup_type = 'task_link_type'
  AND deleted_at IS NULL;

ALTER TABLE master_lookup
    DROP COLUMN IF EXISTS label_inward;
