-- migrate:up

-- 1. Saved Filters (cross-project Jira-style issue filters)
CREATE TABLE IF NOT EXISTS saved_filters (
    filter_id integer GENERATED ALWAYS AS IDENTITY,
    name varchar(100) NOT NULL,
    owner_emp_id integer NOT NULL,
    share_scope varchar(20) NOT NULL DEFAULT 'private',
    project_id integer NULL,
    criteria jsonb NOT NULL DEFAULT '{}'::jsonb,
    row_version integer NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    created_by integer NULL,
    updated_at timestamptz NULL,
    updated_by integer NULL,
    deleted_at timestamptz NULL,
    deleted_by integer NULL,
    CONSTRAINT pk_saved_filters PRIMARY KEY (filter_id),
    CONSTRAINT fk_saved_filters_owner FOREIGN KEY (owner_emp_id) REFERENCES employees(emp_id),
    CONSTRAINT fk_saved_filters_project FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE,
    CONSTRAINT fk_saved_filters_created_by FOREIGN KEY (created_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_saved_filters_updated_by FOREIGN KEY (updated_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_saved_filters_deleted_by FOREIGN KEY (deleted_by) REFERENCES employees(emp_id),
    CONSTRAINT ck_saved_filters_name_non_blank CHECK (length(btrim(name)) > 0),
    CONSTRAINT ck_saved_filters_share_scope CHECK (share_scope IN ('private', 'project')),
    CONSTRAINT ck_saved_filters_project_scope CHECK (
        (share_scope = 'private' AND project_id IS NULL)
        OR (share_scope = 'project' AND project_id IS NOT NULL)
    ),
    CONSTRAINT ck_saved_filters_soft_delete CHECK (deleted_by IS NULL OR deleted_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS ix_saved_filters_owner
    ON saved_filters (owner_emp_id)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_saved_filters_project
    ON saved_filters (project_id)
    WHERE deleted_at IS NULL AND share_scope = 'project';

CREATE TRIGGER trg_prevent_hard_delete_saved_filters
    BEFORE DELETE ON saved_filters
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_prevent_truncate_saved_filters
    BEFORE TRUNCATE ON saved_filters
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

CREATE TRIGGER trg_handle_update_audit_saved_filters
    BEFORE UPDATE ON saved_filters
    FOR EACH ROW EXECUTE FUNCTION fn_handle_update_audit();

GRANT SELECT, INSERT, UPDATE ON saved_filters TO pulse_app;

-- 2. Saved Filter Stars (per-employee favourites)
CREATE TABLE IF NOT EXISTS saved_filter_stars (
    star_id integer GENERATED ALWAYS AS IDENTITY,
    filter_id integer NOT NULL,
    emp_id integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    created_by integer NULL,
    deleted_at timestamptz NULL,
    deleted_by integer NULL,
    CONSTRAINT pk_saved_filter_stars PRIMARY KEY (star_id),
    CONSTRAINT fk_saved_filter_stars_filter FOREIGN KEY (filter_id) REFERENCES saved_filters(filter_id) ON DELETE CASCADE,
    CONSTRAINT fk_saved_filter_stars_emp FOREIGN KEY (emp_id) REFERENCES employees(emp_id),
    CONSTRAINT fk_saved_filter_stars_created_by FOREIGN KEY (created_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_saved_filter_stars_deleted_by FOREIGN KEY (deleted_by) REFERENCES employees(emp_id),
    CONSTRAINT ck_saved_filter_stars_soft_delete CHECK (deleted_by IS NULL OR deleted_at IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_saved_filter_stars_active
    ON saved_filter_stars (filter_id, emp_id)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_saved_filter_stars_emp
    ON saved_filter_stars (emp_id)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_prevent_hard_delete_saved_filter_stars
    BEFORE DELETE ON saved_filter_stars
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_prevent_truncate_saved_filter_stars
    BEFORE TRUNCATE ON saved_filter_stars
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

GRANT SELECT, INSERT, UPDATE ON saved_filter_stars TO pulse_app;

-- 3. Search indexes on tasks (pg_trgm already enabled in 20261009100001)
CREATE INDEX IF NOT EXISTS ix_tasks_task_code_trgm
    ON tasks USING gin (lower(task_code) gin_trgm_ops)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_tasks_description_trgm
    ON tasks USING gin (lower(description) gin_trgm_ops)
    WHERE deleted_at IS NULL AND description IS NOT NULL;

CREATE INDEX IF NOT EXISTS ix_tasks_created_by
    ON tasks (created_by)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_tasks_updated_at
    ON tasks (updated_at DESC NULLS LAST, task_id DESC)
    WHERE deleted_at IS NULL;

-- migrate:down

DROP INDEX IF EXISTS ix_tasks_updated_at;
DROP INDEX IF EXISTS ix_tasks_created_by;
DROP INDEX IF EXISTS ix_tasks_description_trgm;
DROP INDEX IF EXISTS ix_tasks_task_code_trgm;

DROP TRIGGER IF EXISTS trg_prevent_truncate_saved_filter_stars ON saved_filter_stars;
DROP TRIGGER IF EXISTS trg_prevent_hard_delete_saved_filter_stars ON saved_filter_stars;
DROP TABLE IF EXISTS saved_filter_stars;

DROP TRIGGER IF EXISTS trg_handle_update_audit_saved_filters ON saved_filters;
DROP TRIGGER IF EXISTS trg_prevent_truncate_saved_filters ON saved_filters;
DROP TRIGGER IF EXISTS trg_prevent_hard_delete_saved_filters ON saved_filters;
DROP TABLE IF EXISTS saved_filters;
