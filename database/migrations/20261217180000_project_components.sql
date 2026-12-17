-- migrate:up

CREATE TABLE IF NOT EXISTS project_components (
    component_id SERIAL PRIMARY KEY,
    project_id INTEGER NOT NULL,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    lead_emp_id INTEGER,
    default_assignee VARCHAR(20) NOT NULL DEFAULT 'none',
    row_version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    created_by INTEGER,
    updated_at TIMESTAMPTZ(6),
    updated_by INTEGER,
    deleted_at TIMESTAMPTZ(6),
    deleted_by INTEGER,
    CONSTRAINT fk_project_components_project
        FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE NOT VALID,
    CONSTRAINT fk_project_components_lead
        FOREIGN KEY (lead_emp_id) REFERENCES employees(emp_id) ON DELETE NO ACTION NOT VALID,
    CONSTRAINT fk_project_components_created_by
        FOREIGN KEY (created_by) REFERENCES employees(emp_id) ON DELETE NO ACTION NOT VALID,
    CONSTRAINT fk_project_components_updated_by
        FOREIGN KEY (updated_by) REFERENCES employees(emp_id) ON DELETE NO ACTION NOT VALID,
    CONSTRAINT fk_project_components_deleted_by
        FOREIGN KEY (deleted_by) REFERENCES employees(emp_id) ON DELETE NO ACTION NOT VALID,
    CONSTRAINT ck_project_components_default_assignee
        CHECK (default_assignee IN ('none', 'component_lead', 'project_lead')) NOT VALID,
    CONSTRAINT ck_project_components_name_nonempty
        CHECK (length(btrim(name)) > 0) NOT VALID
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_project_components_project_name
    ON project_components (project_id, lower(btrim(name)))
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_project_components_project
    ON project_components (project_id)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_prevent_hard_delete_project_components
    BEFORE DELETE ON project_components
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_prevent_truncate_project_components
    BEFORE TRUNCATE ON project_components
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

CREATE TRIGGER trg_handle_update_audit_project_components
    BEFORE UPDATE ON project_components
    FOR EACH ROW EXECUTE FUNCTION fn_handle_update_audit();

-- Many-to-many join between tasks (including sub-tasks) and components
CREATE TABLE IF NOT EXISTS task_components (
    id SERIAL PRIMARY KEY,
    task_id INTEGER NOT NULL,
    component_id INTEGER NOT NULL,
    created_at TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    created_by INTEGER,
    deleted_at TIMESTAMPTZ(6),
    deleted_by INTEGER,
    CONSTRAINT fk_task_components_task
        FOREIGN KEY (task_id) REFERENCES tasks(task_id) ON DELETE CASCADE NOT VALID,
    CONSTRAINT fk_task_components_component
        FOREIGN KEY (component_id) REFERENCES project_components(component_id) ON DELETE CASCADE NOT VALID,
    CONSTRAINT fk_task_components_created_by
        FOREIGN KEY (created_by) REFERENCES employees(emp_id) ON DELETE NO ACTION NOT VALID,
    CONSTRAINT fk_task_components_deleted_by
        FOREIGN KEY (deleted_by) REFERENCES employees(emp_id) ON DELETE NO ACTION NOT VALID
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_task_components_unique
    ON task_components (task_id, component_id)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_task_components_component
    ON task_components (component_id)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_prevent_hard_delete_task_components
    BEFORE DELETE ON task_components
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_prevent_truncate_task_components
    BEFORE TRUNCATE ON task_components
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

-- migrate:down

DROP TRIGGER IF EXISTS trg_prevent_truncate_task_components ON task_components;
DROP TRIGGER IF EXISTS trg_prevent_hard_delete_task_components ON task_components;
DROP INDEX IF EXISTS ix_task_components_component;
DROP INDEX IF EXISTS ux_task_components_unique;
DROP TABLE IF EXISTS task_components;

DROP TRIGGER IF EXISTS trg_handle_update_audit_project_components ON project_components;
DROP TRIGGER IF EXISTS trg_prevent_truncate_project_components ON project_components;
DROP TRIGGER IF EXISTS trg_prevent_hard_delete_project_components ON project_components;
DROP INDEX IF EXISTS ix_project_components_project;
DROP INDEX IF EXISTS ux_project_components_project_name;
DROP TABLE IF EXISTS project_components;
