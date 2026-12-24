-- migrate:up

CREATE TABLE IF NOT EXISTS task_key_history (
    history_id     BIGSERIAL    NOT NULL,
    task_id        INT          NOT NULL,
    old_task_code  VARCHAR(30)  NOT NULL,
    new_task_code  VARCHAR(30)  NOT NULL,
    old_project_id INT          NULL,
    new_project_id INT          NULL,
    moved_by       INT          NULL,
    moved_at       TIMESTAMPTZ  NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT pk_task_key_history PRIMARY KEY (history_id),
    CONSTRAINT fk_task_key_history_task FOREIGN KEY (task_id) REFERENCES tasks(task_id) ON DELETE CASCADE,
    CONSTRAINT fk_task_key_history_old_project FOREIGN KEY (old_project_id) REFERENCES projects(project_id),
    CONSTRAINT fk_task_key_history_new_project FOREIGN KEY (new_project_id) REFERENCES projects(project_id),
    CONSTRAINT fk_task_key_history_moved_by FOREIGN KEY (moved_by) REFERENCES employees(emp_id)
);

CREATE INDEX IF NOT EXISTS ix_task_key_history_old_code
    ON task_key_history (lower(old_task_code));

CREATE INDEX IF NOT EXISTS ix_task_key_history_task_id
    ON task_key_history (task_id);

-- Update fn_tasks_integrity() starting from 20261217170000_project_versions.sql:
-- 1) task_code changes require vernoxy.allow_task_move = 'on' (set only inside Move transaction).
-- 2) Completed sub-tasks (OLD.parent_task_id IS NOT NULL) may move with their non-completed parent
--    when vernoxy.allow_task_move = 'on'. Completed top-level tasks remain locked.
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

    IF NEW.fix_version_id IS NOT NULL THEN
        IF NEW.parent_task_id IS NOT NULL THEN
            RAISE EXCEPTION 'Sub-tasks cannot have an explicit fix_version_id';
        END IF;
        PERFORM 1 FROM project_versions
        WHERE version_id = NEW.fix_version_id
          AND deleted_at IS NULL
          AND project_id = NEW.project_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'fix_version_id % must belong to an active version of the same project', NEW.fix_version_id;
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

    IF NEW.task_code IS DISTINCT FROM OLD.task_code
       AND current_setting('vernoxy.allow_task_move', true) IS DISTINCT FROM 'on' THEN
        RAISE EXCEPTION 'task_code cannot be changed directly';
    END IF;

    IF OLD.stage = 'completed' AND NEW.stage <> 'completed' THEN
        IF NOT (
            NEW.stage = 'in_progress'
            AND NEW.completed_at IS NULL
            AND NEW.completed_by IS NULL
            AND NEW.self_approved = false
            AND NEW.review_note IS NOT NULL
            AND length(btrim(NEW.review_note)) > 0
            AND NEW.task_code IS NOT DISTINCT FROM OLD.task_code
            AND NEW.title IS NOT DISTINCT FROM OLD.title
            AND NEW.description IS NOT DISTINCT FROM OLD.description
            AND NEW.priority IS NOT DISTINCT FROM OLD.priority
            AND NEW.task_type_id IS NOT DISTINCT FROM OLD.task_type_id
            AND NEW.issue_type_id IS NOT DISTINCT FROM OLD.issue_type_id
            AND NEW.epic_id IS NOT DISTINCT FROM OLD.epic_id
            AND NEW.fix_version_id IS NOT DISTINCT FROM OLD.fix_version_id
            AND NEW.rank IS NOT DISTINCT FROM OLD.rank
            AND NEW.due_date IS NOT DISTINCT FROM OLD.due_date
            AND NEW.start_date IS NOT DISTINCT FROM OLD.start_date
            AND NEW.allocated_minutes IS NOT DISTINCT FROM OLD.allocated_minutes
            AND NEW.requested_at IS NOT DISTINCT FROM OLD.requested_at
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
            AND NEW.timer_started_by IS NOT DISTINCT FROM OLD.timer_started_by
            AND NEW.work_logs IS NOT DISTINCT FROM OLD.work_logs
            AND NEW.sprint_id IS NOT DISTINCT FROM OLD.sprint_id
            AND NEW.qa_assignee_id IS NOT DISTINCT FROM OLD.qa_assignee_id
            AND NEW.story_points IS NOT DISTINCT FROM OLD.story_points
            AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at
            AND NEW.deleted_by IS NOT DISTINCT FROM OLD.deleted_by
        ) THEN
            RAISE EXCEPTION 'Approved task is locked and cannot be moved to any other stage';
        END IF;
    END IF;

    IF OLD.stage = 'completed' AND NEW.stage = 'completed' THEN
        IF current_setting('vernoxy.allow_task_move', true) = 'on'
           AND OLD.parent_task_id IS NOT NULL
           AND NEW.parent_task_id IS NOT DISTINCT FROM OLD.parent_task_id
           AND NEW.title IS NOT DISTINCT FROM OLD.title
           AND NEW.description IS NOT DISTINCT FROM OLD.description
           AND NEW.priority IS NOT DISTINCT FROM OLD.priority
           AND NEW.task_type_id IS NOT DISTINCT FROM OLD.task_type_id
           AND NEW.issue_type_id IS NOT DISTINCT FROM OLD.issue_type_id
           AND NEW.stage IS NOT DISTINCT FROM OLD.stage
           AND NEW.completed_at IS NOT DISTINCT FROM OLD.completed_at
           AND NEW.completed_by IS NOT DISTINCT FROM OLD.completed_by
           AND NEW.self_approved IS NOT DISTINCT FROM OLD.self_approved
           AND NEW.actual_minutes IS NOT DISTINCT FROM OLD.actual_minutes
           AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at
           AND NEW.deleted_by IS NOT DISTINCT FROM OLD.deleted_by THEN
            NULL;
        ELSIF NOT (
            (
                (OLD.epic_id IS NOT NULL AND NEW.epic_id IS NULL AND NEW.rank IS NOT DISTINCT FROM OLD.rank AND NEW.fix_version_id IS NOT DISTINCT FROM OLD.fix_version_id)
                OR (NEW.rank IS DISTINCT FROM OLD.rank AND NEW.epic_id IS NOT DISTINCT FROM OLD.epic_id AND NEW.fix_version_id IS NOT DISTINCT FROM OLD.fix_version_id)
                OR (OLD.fix_version_id IS NOT NULL AND NEW.fix_version_id IS NULL AND NEW.epic_id IS NOT DISTINCT FROM OLD.epic_id AND NEW.rank IS NOT DISTINCT FROM OLD.rank)
            )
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
            AND NEW.timer_started_by IS NOT DISTINCT FROM OLD.timer_started_by
            AND NEW.work_logs IS NOT DISTINCT FROM OLD.work_logs
            AND NEW.sprint_id IS NOT DISTINCT FROM OLD.sprint_id
            AND NEW.qa_assignee_id IS NOT DISTINCT FROM OLD.qa_assignee_id
            AND NEW.story_points IS NOT DISTINCT FROM OLD.story_points
            AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at
            AND NEW.deleted_by IS NOT DISTINCT FROM OLD.deleted_by
        ) THEN
            RAISE EXCEPTION 'Approved task is locked and cannot be updated';
        END IF;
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
        ELSIF OLD.stage = 'completed' AND NEW.stage <> 'in_progress' THEN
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
                WHERE task_id = NEW.task_id AND employee_id = NEW.completed_by AND deleted_at IS NULL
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

    IF NEW.fix_version_id IS NOT NULL THEN
        IF NEW.parent_task_id IS NOT NULL THEN
            RAISE EXCEPTION 'Sub-tasks cannot have an explicit fix_version_id';
        END IF;
        PERFORM 1 FROM project_versions
        WHERE version_id = NEW.fix_version_id
          AND deleted_at IS NULL
          AND project_id = NEW.project_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'fix_version_id % must belong to an active version of the same project', NEW.fix_version_id;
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
        IF NOT (
            NEW.stage = 'in_progress'
            AND NEW.completed_at IS NULL
            AND NEW.completed_by IS NULL
            AND NEW.self_approved = false
            AND NEW.review_note IS NOT NULL
            AND length(btrim(NEW.review_note)) > 0
            AND NEW.task_code IS NOT DISTINCT FROM OLD.task_code
            AND NEW.title IS NOT DISTINCT FROM OLD.title
            AND NEW.description IS NOT DISTINCT FROM OLD.description
            AND NEW.priority IS NOT DISTINCT FROM OLD.priority
            AND NEW.task_type_id IS NOT DISTINCT FROM OLD.task_type_id
            AND NEW.issue_type_id IS NOT DISTINCT FROM OLD.issue_type_id
            AND NEW.epic_id IS NOT DISTINCT FROM OLD.epic_id
            AND NEW.fix_version_id IS NOT DISTINCT FROM OLD.fix_version_id
            AND NEW.rank IS NOT DISTINCT FROM OLD.rank
            AND NEW.due_date IS NOT DISTINCT FROM OLD.due_date
            AND NEW.start_date IS NOT DISTINCT FROM OLD.start_date
            AND NEW.allocated_minutes IS NOT DISTINCT FROM OLD.allocated_minutes
            AND NEW.requested_at IS NOT DISTINCT FROM OLD.requested_at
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
            AND NEW.timer_started_by IS NOT DISTINCT FROM OLD.timer_started_by
            AND NEW.work_logs IS NOT DISTINCT FROM OLD.work_logs
            AND NEW.sprint_id IS NOT DISTINCT FROM OLD.sprint_id
            AND NEW.qa_assignee_id IS NOT DISTINCT FROM OLD.qa_assignee_id
            AND NEW.story_points IS NOT DISTINCT FROM OLD.story_points
            AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at
            AND NEW.deleted_by IS NOT DISTINCT FROM OLD.deleted_by
        ) THEN
            RAISE EXCEPTION 'Approved task is locked and cannot be moved to any other stage';
        END IF;
    END IF;

    IF OLD.stage = 'completed' AND NEW.stage = 'completed' THEN
        IF NOT (
            (
                (OLD.epic_id IS NOT NULL AND NEW.epic_id IS NULL AND NEW.rank IS NOT DISTINCT FROM OLD.rank AND NEW.fix_version_id IS NOT DISTINCT FROM OLD.fix_version_id)
                OR (NEW.rank IS DISTINCT FROM OLD.rank AND NEW.epic_id IS NOT DISTINCT FROM OLD.epic_id AND NEW.fix_version_id IS NOT DISTINCT FROM OLD.fix_version_id)
                OR (OLD.fix_version_id IS NOT NULL AND NEW.fix_version_id IS NULL AND NEW.epic_id IS NOT DISTINCT FROM OLD.epic_id AND NEW.rank IS NOT DISTINCT FROM OLD.rank)
            )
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
            AND NEW.timer_started_by IS NOT DISTINCT FROM OLD.timer_started_by
            AND NEW.work_logs IS NOT DISTINCT FROM OLD.work_logs
            AND NEW.sprint_id IS NOT DISTINCT FROM OLD.sprint_id
            AND NEW.qa_assignee_id IS NOT DISTINCT FROM OLD.qa_assignee_id
            AND NEW.story_points IS NOT DISTINCT FROM OLD.story_points
            AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at
            AND NEW.deleted_by IS NOT DISTINCT FROM OLD.deleted_by
        ) THEN
            RAISE EXCEPTION 'Approved task is locked and cannot be updated';
        END IF;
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
        ELSIF OLD.stage = 'completed' AND NEW.stage <> 'in_progress' THEN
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
                WHERE task_id = NEW.task_id AND employee_id = NEW.completed_by AND deleted_at IS NULL
            ) THEN
                RAISE EXCEPTION 'Assignee cannot approve their own task';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP INDEX IF EXISTS ix_task_key_history_task_id;
DROP INDEX IF EXISTS ix_task_key_history_old_code;
DROP TABLE IF EXISTS task_key_history;
