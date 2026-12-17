-- migrate:up

-- 1. Seed Jira issue types in master_lookup (separate from task_type work category)
INSERT INTO master_lookup (lookup_type, code, label, sort_order, is_active) VALUES
    ('issue_type', 'story', 'Story', 10, true),
    ('issue_type', 'task',  'Task',  20, true),
    ('issue_type', 'bug',   'Bug',   30, true)
ON CONFLICT (lookup_type, code) WHERE deleted_at IS NULL DO NOTHING;

-- 2. Add nullable tasks.issue_type_id (NULL on parent tasks displays as Task; rows with parent_task_id display as Sub-task)
ALTER TABLE tasks
    ADD COLUMN IF NOT EXISTS issue_type_id integer NULL;

ALTER TABLE tasks
    ADD CONSTRAINT fk_tasks_issue_type_id
    FOREIGN KEY (issue_type_id) REFERENCES master_lookup(lookup_id);

ALTER TABLE tasks
    ADD CONSTRAINT ck_tasks_subtask_no_issue_type
    CHECK (parent_task_id IS NULL OR issue_type_id IS NULL) NOT VALID;

CREATE INDEX IF NOT EXISTS ix_tasks_issue_type_id
    ON tasks (issue_type_id)
    WHERE deleted_at IS NULL AND issue_type_id IS NOT NULL;

-- 3. Protect issue_type lookup rows from soft-delete while active tasks reference them
CREATE OR REPLACE FUNCTION fn_protect_issue_type_lookup()
RETURNS trigger AS $$
BEGIN
    IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL AND OLD.lookup_type = 'issue_type' THEN
        IF EXISTS (SELECT 1 FROM tasks WHERE issue_type_id = OLD.lookup_id AND deleted_at IS NULL) THEN
            RAISE EXCEPTION 'Cannot soft-delete issue_type lookup % while active tasks reference it', OLD.lookup_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_protect_issue_type_lookup
    BEFORE UPDATE ON master_lookup
    FOR EACH ROW
    EXECUTE FUNCTION fn_protect_issue_type_lookup();

-- 4. Teach fn_tasks_integrity() to validate issue_type_id when provided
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

    -- 4. Approved/Completed task lock: Approved task CANNOT move to any stage or be edited
    IF OLD.stage = 'completed' AND NEW.stage <> 'completed' THEN
        RAISE EXCEPTION 'Approved task is locked and cannot be moved to any other stage';
    END IF;
    IF OLD.stage = 'completed' AND NEW.stage = 'completed' THEN
        RAISE EXCEPTION 'Approved task is locked: cannot be updated';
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

DROP TRIGGER IF EXISTS trg_protect_issue_type_lookup ON master_lookup;
DROP FUNCTION IF EXISTS fn_protect_issue_type_lookup();

DROP INDEX IF EXISTS ix_tasks_issue_type_id;

ALTER TABLE tasks
    DROP CONSTRAINT IF EXISTS ck_tasks_subtask_no_issue_type;

ALTER TABLE tasks
    DROP CONSTRAINT IF EXISTS fk_tasks_issue_type_id;

ALTER TABLE tasks
    DROP COLUMN IF EXISTS issue_type_id;

UPDATE master_lookup
SET deleted_at = clock_timestamp(),
    updated_at = clock_timestamp()
WHERE lookup_type = 'issue_type'
  AND deleted_at IS NULL;
