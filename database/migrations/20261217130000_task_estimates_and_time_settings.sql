-- migrate:up

-- 1. Add remaining_estimate_minutes, qa_estimate_minutes, and overrun_notified_at to tasks
ALTER TABLE tasks
    ADD COLUMN IF NOT EXISTS remaining_estimate_minutes integer NULL,
    ADD COLUMN IF NOT EXISTS qa_estimate_minutes integer NULL,
    ADD COLUMN IF NOT EXISTS overrun_notified_at timestamptz NULL;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_tasks_remaining_estimate_non_neg') THEN
        ALTER TABLE tasks
            ADD CONSTRAINT ck_tasks_remaining_estimate_non_neg
            CHECK (remaining_estimate_minutes IS NULL OR (remaining_estimate_minutes >= 0 AND remaining_estimate_minutes <= 144000)) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_tasks_qa_estimate_non_neg') THEN
        ALTER TABLE tasks
            ADD CONSTRAINT ck_tasks_qa_estimate_non_neg
            CHECK (qa_estimate_minutes IS NULL OR (qa_estimate_minutes >= 0 AND qa_estimate_minutes <= 14400)) NOT VALID;
    END IF;
END $$;

-- 2. Seed time-tracking working-hours settings (8h/day, 5 days/week default)
INSERT INTO app_settings (setting_key, setting_value, description)
VALUES
    ('time_tracking_working_hours_per_day', '8', 'Working hours per day used by Jira-style duration parser/formatter (1d = Xh)'),
    ('time_tracking_working_days_per_week', '5', 'Working days per week used by Jira-style duration parser/formatter (1w = Xd)')
ON CONFLICT (lower(setting_key)) WHERE deleted_at IS NULL
DO NOTHING;

-- 3. Update fn_tasks_integrity() to lock new columns and permit controlled PM/Admin work-log updates on completed tasks
CREATE OR REPLACE FUNCTION fn_tasks_integrity()
RETURNS trigger AS $$
DECLARE
    v_allow_completed_work_log boolean := (current_setting('app.allow_completed_work_log', true) = 'true');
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
            AND NEW.rank IS NOT DISTINCT FROM OLD.rank
            AND NEW.due_date IS NOT DISTINCT FROM OLD.due_date
            AND NEW.start_date IS NOT DISTINCT FROM OLD.start_date
            AND NEW.allocated_minutes IS NOT DISTINCT FROM OLD.allocated_minutes
            AND NEW.remaining_estimate_minutes IS NOT DISTINCT FROM OLD.remaining_estimate_minutes
            AND NEW.qa_estimate_minutes IS NOT DISTINCT FROM OLD.qa_estimate_minutes
            AND NEW.overrun_notified_at IS NOT DISTINCT FROM OLD.overrun_notified_at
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
                (
                    (OLD.epic_id IS NOT NULL AND NEW.epic_id IS NULL AND NEW.rank IS NOT DISTINCT FROM OLD.rank)
                    OR (NEW.rank IS DISTINCT FROM OLD.rank AND NEW.epic_id IS NOT DISTINCT FROM OLD.epic_id)
                )
                AND NEW.actual_minutes IS NOT DISTINCT FROM OLD.actual_minutes
                AND NEW.remaining_estimate_minutes IS NOT DISTINCT FROM OLD.remaining_estimate_minutes
                AND NEW.overrun_notified_at IS NOT DISTINCT FROM OLD.overrun_notified_at
            )
            OR (
                v_allow_completed_work_log = true
                AND NEW.epic_id IS NOT DISTINCT FROM OLD.epic_id
                AND NEW.rank IS NOT DISTINCT FROM OLD.rank
            )
        )
        OR NOT (
            NEW.task_code IS NOT DISTINCT FROM OLD.task_code
            AND NEW.title IS NOT DISTINCT FROM OLD.title
            AND NEW.description IS NOT DISTINCT FROM OLD.description
            AND NEW.priority IS NOT DISTINCT FROM OLD.priority
            AND NEW.task_type_id IS NOT DISTINCT FROM OLD.task_type_id
            AND NEW.issue_type_id IS NOT DISTINCT FROM OLD.issue_type_id
            AND NEW.due_date IS NOT DISTINCT FROM OLD.due_date
            AND NEW.start_date IS NOT DISTINCT FROM OLD.start_date
            AND NEW.allocated_minutes IS NOT DISTINCT FROM OLD.allocated_minutes
            AND NEW.qa_estimate_minutes IS NOT DISTINCT FROM OLD.qa_estimate_minutes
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
            AND NEW.is_timer_running = false
            AND NEW.timer_started_at IS NULL
            AND NEW.timer_started_by IS NULL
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
                (OLD.epic_id IS NOT NULL AND NEW.epic_id IS NULL AND NEW.rank IS NOT DISTINCT FROM OLD.rank)
                OR (NEW.rank IS DISTINCT FROM OLD.rank AND NEW.epic_id IS NOT DISTINCT FROM OLD.epic_id)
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
            RAISE EXCEPTION 'Approved task is locked: cannot be updated';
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

UPDATE app_settings
SET deleted_at = clock_timestamp()
WHERE lower(setting_key) IN ('time_tracking_working_hours_per_day', 'time_tracking_working_days_per_week')
  AND deleted_at IS NULL;

ALTER TABLE tasks DROP CONSTRAINT IF EXISTS ck_tasks_qa_estimate_non_neg;
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS ck_tasks_remaining_estimate_non_neg;

ALTER TABLE tasks
    DROP COLUMN IF EXISTS overrun_notified_at,
    DROP COLUMN IF EXISTS qa_estimate_minutes,
    DROP COLUMN IF EXISTS remaining_estimate_minutes;
