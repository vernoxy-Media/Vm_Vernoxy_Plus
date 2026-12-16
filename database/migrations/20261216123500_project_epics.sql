-- migrate:up

-- 1. Create project_epics table (Jira-style epics scoped per project)
CREATE TABLE project_epics (
    epic_id integer GENERATED ALWAYS AS IDENTITY,
    project_id integer NOT NULL,
    epic_key varchar(30) NOT NULL,
    name varchar(150) NOT NULL,
    summary text NULL,
    color varchar(20) NOT NULL DEFAULT '#6554C0',
    start_date date NULL,
    due_date date NULL,
    status_category varchar(20) NOT NULL DEFAULT 'todo',
    owner_emp_id integer NULL,
    row_version integer NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    created_by integer NULL,
    updated_at timestamptz NULL,
    updated_by integer NULL,
    deleted_at timestamptz NULL,
    deleted_by integer NULL,
    CONSTRAINT pk_project_epics PRIMARY KEY (epic_id),
    CONSTRAINT fk_project_epics_project FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE,
    CONSTRAINT fk_project_epics_owner FOREIGN KEY (owner_emp_id) REFERENCES employees(emp_id),
    CONSTRAINT fk_project_epics_created_by FOREIGN KEY (created_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_project_epics_updated_by FOREIGN KEY (updated_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_project_epics_deleted_by FOREIGN KEY (deleted_by) REFERENCES employees(emp_id),
    CONSTRAINT ck_project_epics_name_non_blank CHECK (length(btrim(name)) > 0),
    CONSTRAINT ck_project_epics_status_category CHECK (status_category IN ('todo', 'in_progress', 'done')),
    CONSTRAINT ck_project_epics_dates CHECK (start_date IS NULL OR due_date IS NULL OR start_date <= due_date),
    CONSTRAINT ck_project_epics_soft_delete CHECK (deleted_by IS NULL OR deleted_at IS NOT NULL)
);

CREATE UNIQUE INDEX ux_project_epics_project_key
    ON project_epics (project_id, epic_key)
    WHERE deleted_at IS NULL;

CREATE INDEX ix_project_epics_project_active
    ON project_epics (project_id)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_prevent_hard_delete_project_epics
    BEFORE DELETE ON project_epics
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_prevent_truncate_project_epics
    BEFORE TRUNCATE ON project_epics
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

CREATE TRIGGER trg_handle_update_audit_project_epics
    BEFORE UPDATE ON project_epics
    FOR EACH ROW EXECUTE FUNCTION fn_handle_update_audit();

-- 2. Add nullable epic_id on tasks (sub-tasks inherit epic from parent and cannot hold their own)
ALTER TABLE tasks
    ADD COLUMN IF NOT EXISTS epic_id integer NULL;

ALTER TABLE tasks
    ADD CONSTRAINT fk_tasks_epic_id
    FOREIGN KEY (epic_id) REFERENCES project_epics(epic_id);

ALTER TABLE tasks
    ADD CONSTRAINT ck_tasks_subtask_no_epic
    CHECK (parent_task_id IS NULL OR epic_id IS NULL) NOT VALID;

CREATE INDEX IF NOT EXISTS ix_tasks_epic_id
    ON tasks (epic_id)
    WHERE deleted_at IS NULL AND epic_id IS NOT NULL;

-- 3. Update fn_tasks_integrity() to validate epic_id and allow clearing epic_id on completed tasks when epic is deleted
CREATE OR REPLACE FUNCTION fn_tasks_integrity()
RETURNS trigger AS $$
BEGIN
    -- If row is being soft-deleted, skip business logic
    IF TG_OP = 'UPDATE' AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
        RETURN NEW;
    END IF;

    -- 1a. Validate task_type_id (work category) if provided
    IF NEW.task_type_id IS NOT NULL THEN
        PERFORM 1 FROM master_lookup
        WHERE lookup_id = NEW.task_type_id
          AND lookup_type = 'task_type'
          AND is_active = true
          AND deleted_at IS NULL;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'task_type_id % must reference an active master_lookup of type task_type', NEW.task_type_id;
        END IF;
    END IF;

    -- 1b. Validate issue_type_id if provided (not allowed on sub-tasks)
    IF NEW.issue_type_id IS NOT NULL THEN
        IF NEW.parent_task_id IS NOT NULL THEN
            RAISE EXCEPTION 'Sub-tasks cannot have an explicit issue_type_id';
        END IF;
        PERFORM 1 FROM master_lookup
        WHERE lookup_id = NEW.issue_type_id
          AND lookup_type = 'issue_type'
          AND is_active = true
          AND deleted_at IS NULL;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'issue_type_id % must reference an active master_lookup of type issue_type', NEW.issue_type_id;
        END IF;
    END IF;

    -- 1c. Validate epic_id if provided (not allowed on sub-tasks; must belong to same project)
    IF NEW.epic_id IS NOT NULL THEN
        IF NEW.parent_task_id IS NOT NULL THEN
            RAISE EXCEPTION 'Sub-tasks cannot have an explicit epic_id';
        END IF;
        PERFORM 1 FROM project_epics
        WHERE epic_id = NEW.epic_id
          AND deleted_at IS NULL
          AND project_id = NEW.project_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'epic_id % must belong to an active epic of the same project', NEW.epic_id;
        END IF;
    END IF;

    -- 2. On INSERT
    IF TG_OP = 'INSERT' THEN
        IF NEW.stage = 'requested' AND NEW.requested_at IS NULL THEN
            NEW.requested_at := clock_timestamp();
        END IF;
        IF NEW.stage = 'hold' AND (NEW.hold_reason IS NULL OR length(btrim(NEW.hold_reason)) = 0) THEN
            RAISE EXCEPTION 'Hold reason is mandatory when placing a task on hold';
        END IF;
        RETURN NEW;
    END IF;

    -- 3. On UPDATE: Auto-increment row_version
    NEW.row_version := OLD.row_version + 1;

    -- 4. Approved/Completed task lock: Approved task CANNOT move to any stage or be edited,
    --    except system maintenance clearing epic_id to NULL when its epic is deleted.
    IF OLD.stage = 'completed' AND NEW.stage <> 'completed' THEN
        RAISE EXCEPTION 'Approved task is locked and cannot be moved to any other stage';
    END IF;
    IF OLD.stage = 'completed' AND NEW.stage = 'completed' THEN
        IF NOT (
            OLD.epic_id IS NOT NULL
            AND NEW.epic_id IS NULL
            AND NEW.task_code IS NOT DISTINCT FROM OLD.task_code
            AND NEW.title IS NOT DISTINCT FROM OLD.title
            AND NEW.description IS NOT DISTINCT FROM OLD.description
            AND NEW.priority IS NOT DISTINCT FROM OLD.priority
            AND NEW.task_type_id IS NOT DISTINCT FROM OLD.task_type_id
            AND NEW.issue_type_id IS NOT DISTINCT FROM OLD.issue_type_id
            AND NEW.due_date IS NOT DISTINCT FROM OLD.due_date
            AND NEW.start_date IS NOT DISTINCT FROM OLD.start_date
            AND NEW.allocated_minutes IS NOT DISTINCT FROM OLD.allocated_minutes
            AND NEW.stage IS NOT DISTINCT FROM OLD.stage
            AND NEW.review_note IS NOT DISTINCT FROM OLD.review_note
            AND NEW.requested_at IS NOT DISTINCT FROM OLD.requested_at
            AND NEW.completed_at IS NOT DISTINCT FROM OLD.completed_at
            AND NEW.completed_by IS NOT DISTINCT FROM OLD.completed_by
            AND NEW.self_approved IS NOT DISTINCT FROM OLD.self_approved
            AND NEW.project_id IS NOT DISTINCT FROM OLD.project_id
            AND NEW.hold_reason IS NOT DISTINCT FROM OLD.hold_reason
            AND NEW.source IS NOT DISTINCT FROM OLD.source
            AND NEW.parent_task_id IS NOT DISTINCT FROM OLD.parent_task_id
            AND NEW.lead_employee_id IS NOT DISTINCT FROM OLD.lead_employee_id
            AND NEW.has_sub_tasks IS NOT DISTINCT FROM OLD.has_sub_tasks
            AND NEW.other_task_type IS NOT DISTINCT FROM OLD.other_task_type
            AND NEW.started_at IS NOT DISTINCT FROM OLD.started_at
            AND NEW.actual_minutes IS NOT DISTINCT FROM OLD.actual_minutes
            AND NEW.is_timer_running IS NOT DISTINCT FROM OLD.is_timer_running
            AND NEW.timer_started_at IS NOT DISTINCT FROM OLD.timer_started_at
            AND NEW.work_logs IS NOT DISTINCT FROM OLD.work_logs
            AND NEW.sprint_id IS NOT DISTINCT FROM OLD.sprint_id
            AND NEW.qa_assignee_id IS NOT DISTINCT FROM OLD.qa_assignee_id
            AND NEW.story_points IS NOT DISTINCT FROM OLD.story_points
            AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at
            AND NEW.deleted_by IS NOT DISTINCT FROM OLD.deleted_by
        ) THEN
            RAISE EXCEPTION 'Approved task is locked: cannot be updated';
        END IF;
    END IF;

    -- 5. Stage transition matrix (Section 3.3 BFD, plus the QA step)
    IF OLD.stage <> NEW.stage THEN
        IF OLD.stage = 'assigned' AND NEW.stage NOT IN ('in_progress', 'hold') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        ELSIF OLD.stage = 'in_progress' AND NEW.stage NOT IN ('hold', 'in_qa', 'requested') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        ELSIF OLD.stage = 'in_qa' AND NEW.stage NOT IN ('requested', 'in_progress') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        ELSIF OLD.stage = 'hold' AND NEW.stage NOT IN ('assigned', 'in_progress') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        ELSIF OLD.stage = 'requested' AND NEW.stage NOT IN ('in_progress', 'completed') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        END IF;

        IF NEW.stage = 'hold' AND (NEW.hold_reason IS NULL OR length(btrim(NEW.hold_reason)) = 0) THEN
            RAISE EXCEPTION 'Hold reason is mandatory when placing a task on hold';
        END IF;

        IF NEW.stage = 'requested' THEN
            NEW.requested_at := COALESCE(NEW.requested_at, clock_timestamp());
        END IF;

        IF NEW.stage = 'completed' THEN
            NEW.completed_at := COALESCE(NEW.completed_at, clock_timestamp());
            IF NEW.completed_by IS NULL THEN
                NEW.completed_by := NEW.updated_by;
            END IF;
        END IF;
    END IF;

    -- 6. Self-approval guard: Task creator/assignee cannot approve unless admin
    IF OLD.stage = 'requested' AND NEW.stage = 'completed' THEN
        IF NEW.completed_by IS NULL THEN
            RAISE EXCEPTION 'Completed task must specify completed_by';
        END IF;
        IF NEW.self_approved = false THEN
            IF EXISTS (
                SELECT 1 FROM task_assignees
                WHERE task_id = NEW.task_id AND employee_id = NEW.completed_by
            ) THEN
                RAISE EXCEPTION 'Assignee cannot approve their own task';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

GRANT SELECT, INSERT, UPDATE ON project_epics TO pulse_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO pulse_app;

-- migrate:down

CREATE OR REPLACE FUNCTION fn_tasks_integrity()
RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
        RETURN NEW;
    END IF;

    IF NEW.task_type_id IS NOT NULL THEN
        PERFORM 1 FROM master_lookup
        WHERE lookup_id = NEW.task_type_id
          AND lookup_type = 'task_type'
          AND is_active = true
          AND deleted_at IS NULL;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'task_type_id % must reference an active master_lookup of type task_type', NEW.task_type_id;
        END IF;
    END IF;

    IF NEW.issue_type_id IS NOT NULL THEN
        IF NEW.parent_task_id IS NOT NULL THEN
            RAISE EXCEPTION 'Sub-tasks cannot have an explicit issue_type_id';
        END IF;
        PERFORM 1 FROM master_lookup
        WHERE lookup_id = NEW.issue_type_id
          AND lookup_type = 'issue_type'
          AND is_active = true
          AND deleted_at IS NULL;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'issue_type_id % must reference an active master_lookup of type issue_type', NEW.issue_type_id;
        END IF;
    END IF;

    IF TG_OP = 'INSERT' THEN
        IF NEW.stage = 'requested' AND NEW.requested_at IS NULL THEN
            NEW.requested_at := clock_timestamp();
        END IF;
        IF NEW.stage = 'hold' AND (NEW.hold_reason IS NULL OR length(btrim(NEW.hold_reason)) = 0) THEN
            RAISE EXCEPTION 'Hold reason is mandatory when placing a task on hold';
        END IF;
        RETURN NEW;
    END IF;

    NEW.row_version := OLD.row_version + 1;

    IF OLD.stage = 'completed' AND NEW.stage <> 'completed' THEN
        RAISE EXCEPTION 'Approved task is locked and cannot be moved to any other stage';
    END IF;
    IF OLD.stage = 'completed' AND NEW.stage = 'completed' THEN
        RAISE EXCEPTION 'Approved task is locked: cannot be updated';
    END IF;

    IF OLD.stage <> NEW.stage THEN
        IF OLD.stage = 'assigned' AND NEW.stage NOT IN ('in_progress', 'hold') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        ELSIF OLD.stage = 'in_progress' AND NEW.stage NOT IN ('hold', 'in_qa', 'requested') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        ELSIF OLD.stage = 'in_qa' AND NEW.stage NOT IN ('requested', 'in_progress') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        ELSIF OLD.stage = 'hold' AND NEW.stage NOT IN ('assigned', 'in_progress') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        ELSIF OLD.stage = 'requested' AND NEW.stage NOT IN ('in_progress', 'completed') THEN
            RAISE EXCEPTION 'Invalid stage transition from % to %', OLD.stage, NEW.stage;
        END IF;

        IF NEW.stage = 'hold' AND (NEW.hold_reason IS NULL OR length(btrim(NEW.hold_reason)) = 0) THEN
            RAISE EXCEPTION 'Hold reason is mandatory when placing a task on hold';
        END IF;

        IF NEW.stage = 'requested' THEN
            NEW.requested_at := COALESCE(NEW.requested_at, clock_timestamp());
        END IF;

        IF NEW.stage = 'completed' THEN
            NEW.completed_at := COALESCE(NEW.completed_at, clock_timestamp());
            IF NEW.completed_by IS NULL THEN
                NEW.completed_by := NEW.updated_by;
            END IF;
        END IF;
    END IF;

    IF OLD.stage = 'requested' AND NEW.stage = 'completed' THEN
        IF NEW.completed_by IS NULL THEN
            RAISE EXCEPTION 'Completed task must specify completed_by';
        END IF;
        IF NEW.self_approved = false THEN
            IF EXISTS (
                SELECT 1 FROM task_assignees
                WHERE task_id = NEW.task_id AND employee_id = NEW.completed_by
            ) THEN
                RAISE EXCEPTION 'Assignee cannot approve their own task';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP INDEX IF EXISTS ix_tasks_epic_id;
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS ck_tasks_subtask_no_epic;
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS fk_tasks_epic_id;
ALTER TABLE tasks DROP COLUMN IF EXISTS epic_id;

DROP TRIGGER IF EXISTS trg_handle_update_audit_project_epics ON project_epics;
DROP TRIGGER IF EXISTS trg_prevent_truncate_project_epics ON project_epics;
DROP TRIGGER IF EXISTS trg_prevent_hard_delete_project_epics ON project_epics;
DROP INDEX IF EXISTS ix_project_epics_project_active;
DROP INDEX IF EXISTS ux_project_epics_project_key;
DROP TABLE IF EXISTS project_epics;
