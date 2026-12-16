-- migrate:up

-- 1. Project-scoped issue labels
CREATE TABLE project_labels (
    label_id integer GENERATED ALWAYS AS IDENTITY,
    project_id integer NOT NULL,
    name varchar(40) NOT NULL,
    color varchar(24) NOT NULL,
    description varchar(200) NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    created_by integer NULL,
    updated_at timestamptz NULL,
    updated_by integer NULL,
    deleted_at timestamptz NULL,
    deleted_by integer NULL,
    CONSTRAINT pk_project_labels PRIMARY KEY (label_id),
    CONSTRAINT fk_project_labels_project_id FOREIGN KEY (project_id) REFERENCES projects(project_id),
    CONSTRAINT fk_project_labels_created_by FOREIGN KEY (created_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_project_labels_updated_by FOREIGN KEY (updated_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_project_labels_deleted_by FOREIGN KEY (deleted_by) REFERENCES employees(emp_id),
    CONSTRAINT ck_project_labels_name_len CHECK (length(btrim(name)) >= 1 AND length(name) <= 40),
    CONSTRAINT ck_project_labels_color CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
    CONSTRAINT ck_project_labels_soft_delete CHECK (deleted_by IS NULL OR deleted_at IS NOT NULL)
);

CREATE UNIQUE INDEX ux_project_labels_project_name
    ON project_labels (project_id, lower(btrim(name)))
    WHERE deleted_at IS NULL;

CREATE INDEX ix_project_labels_project
    ON project_labels (project_id)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_prevent_hard_delete_project_labels
    BEFORE DELETE ON project_labels
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_prevent_truncate_project_labels
    BEFORE TRUNCATE ON project_labels
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

CREATE TRIGGER trg_handle_update_audit_project_labels
    BEFORE UPDATE ON project_labels
    FOR EACH ROW EXECUTE FUNCTION fn_handle_update_audit();

-- 2. Many-to-many assignment between project tasks and project labels
CREATE TABLE task_label_assignments (
    assignment_id integer GENERATED ALWAYS AS IDENTITY,
    task_id integer NOT NULL,
    label_id integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    created_by integer NULL,
    updated_at timestamptz NULL,
    updated_by integer NULL,
    deleted_at timestamptz NULL,
    deleted_by integer NULL,
    CONSTRAINT pk_task_label_assignments PRIMARY KEY (assignment_id),
    CONSTRAINT fk_task_label_assignments_task_id FOREIGN KEY (task_id) REFERENCES tasks(task_id),
    CONSTRAINT fk_task_label_assignments_label_id FOREIGN KEY (label_id) REFERENCES project_labels(label_id),
    CONSTRAINT fk_task_label_assignments_created_by FOREIGN KEY (created_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_label_assignments_updated_by FOREIGN KEY (updated_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_label_assignments_deleted_by FOREIGN KEY (deleted_by) REFERENCES employees(emp_id),
    CONSTRAINT ck_task_label_assignments_soft_delete CHECK (deleted_by IS NULL OR deleted_at IS NOT NULL)
);

CREATE UNIQUE INDEX ux_task_label_assignments_active
    ON task_label_assignments (task_id, label_id)
    WHERE deleted_at IS NULL;

CREATE INDEX ix_task_label_assignments_label
    ON task_label_assignments (label_id)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_prevent_hard_delete_task_label_assignments
    BEFORE DELETE ON task_label_assignments
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_prevent_truncate_task_label_assignments
    BEFORE TRUNCATE ON task_label_assignments
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

CREATE TRIGGER trg_handle_update_audit_task_label_assignments
    BEFORE UPDATE ON task_label_assignments
    FOR EACH ROW EXECUTE FUNCTION fn_handle_update_audit();

GRANT SELECT, INSERT, UPDATE ON
    project_labels,
    task_label_assignments
TO pulse_app;

-- migrate:down
REVOKE SELECT, INSERT, UPDATE ON
    project_labels,
    task_label_assignments
FROM pulse_app;

DROP TRIGGER IF EXISTS trg_handle_update_audit_task_label_assignments ON task_label_assignments;
DROP TRIGGER IF EXISTS trg_prevent_truncate_task_label_assignments ON task_label_assignments;
DROP TRIGGER IF EXISTS trg_prevent_hard_delete_task_label_assignments ON task_label_assignments;
DROP TABLE IF EXISTS task_label_assignments;

DROP TRIGGER IF EXISTS trg_handle_update_audit_project_labels ON project_labels;
DROP TRIGGER IF EXISTS trg_prevent_truncate_project_labels ON project_labels;
DROP TRIGGER IF EXISTS trg_prevent_hard_delete_project_labels ON project_labels;
DROP TABLE IF EXISTS project_labels;
