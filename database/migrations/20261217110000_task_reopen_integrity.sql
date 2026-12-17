-- migrate:up

-- Update fn_tasks_integrity() to permit explicit Reopen transitions (completed -> in_progress)
-- with cleared completion metadata and non-blank reason in review_note, while keeping all
-- other fields on completed tasks locked (except system epic_id NULLing and rank updates).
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

    -- 4. Approved/Completed task lock:
    --    a) Only Reopen (completed -> in_progress with cleared completion fields & non-blank review_note) is allowed.
    --    b) While staying completed, only system clearing epic_id -> NULL or updating rank is allowed.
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

    -- 5. Stage transition matrix (Section 3.3 BFD, QA step, and explicit Reopen)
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

    -- 6. Self-approval guard: Task creator/assignee cannot approve unless self_approved = true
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
        RAISE EXCEPTION 'Approved task is locked and cannot be moved to any other stage';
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
