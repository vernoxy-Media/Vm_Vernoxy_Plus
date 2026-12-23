-- migrate:up

CREATE TABLE IF NOT EXISTS project_board_settings (
    project_id INTEGER PRIMARY KEY,
    swimlane VARCHAR(20) NOT NULL DEFAULT 'none',
    wip_limits JSONB NOT NULL DEFAULT '{}'::jsonb,
    card_fields JSONB NOT NULL DEFAULT '["story_points","labels","epic","due_date","fix_version","components","priority","assignee"]'::jsonb,
    quick_filters JSONB NOT NULL DEFAULT '[]'::jsonb,
    row_version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    created_by INTEGER,
    updated_at TIMESTAMPTZ(6),
    updated_by INTEGER,
    deleted_at TIMESTAMPTZ(6),
    deleted_by INTEGER,
    CONSTRAINT fk_project_board_settings_project
        FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE NOT VALID,
    CONSTRAINT fk_project_board_settings_created_by
        FOREIGN KEY (created_by) REFERENCES employees(emp_id) ON DELETE NO ACTION NOT VALID,
    CONSTRAINT fk_project_board_settings_updated_by
        FOREIGN KEY (updated_by) REFERENCES employees(emp_id) ON DELETE NO ACTION NOT VALID,
    CONSTRAINT fk_project_board_settings_deleted_by
        FOREIGN KEY (deleted_by) REFERENCES employees(emp_id) ON DELETE NO ACTION NOT VALID,
    CONSTRAINT ck_project_board_settings_swimlane
        CHECK (swimlane IN ('none', 'epic', 'assignee', 'priority')) NOT VALID,
    CONSTRAINT ck_project_board_settings_soft_delete
        CHECK ((deleted_at IS NULL AND deleted_by IS NULL) OR (deleted_at IS NOT NULL AND deleted_by IS NOT NULL)) NOT VALID
);

CREATE TRIGGER trg_prevent_hard_delete_project_board_settings
    BEFORE DELETE ON project_board_settings
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_prevent_truncate_project_board_settings
    BEFORE TRUNCATE ON project_board_settings
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

CREATE TRIGGER trg_handle_update_audit_project_board_settings
    BEFORE UPDATE ON project_board_settings
    FOR EACH ROW EXECUTE FUNCTION fn_handle_update_audit();

-- migrate:down

DROP TRIGGER IF EXISTS trg_handle_update_audit_project_board_settings ON project_board_settings;
DROP TRIGGER IF EXISTS trg_prevent_truncate_project_board_settings ON project_board_settings;
DROP TRIGGER IF EXISTS trg_prevent_hard_delete_project_board_settings ON project_board_settings;
DROP TABLE IF EXISTS project_board_settings;
