-- migrate:up

-- Why and when a task timer was last stopped by the system (not by the person):
--   break        attendance "Start break"           (offered again on "Resume work")
--   punch_out    attendance "Punch out"
--   switched     the person started another task (one running timer per person)
--   max_session  ran longer than the working hours of a day (forgotten timer)
--   day_end      still running after the day it was started on (forgotten timer)
-- Cleared when the timer is started again.
ALTER TABLE tasks
    ADD COLUMN IF NOT EXISTS timer_paused_reason varchar(20) NULL,
    ADD COLUMN IF NOT EXISTS timer_paused_at timestamptz NULL,
    ADD COLUMN IF NOT EXISTS timer_paused_by integer NULL;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_tasks_timer_paused_reason') THEN
        ALTER TABLE tasks
            ADD CONSTRAINT ck_tasks_timer_paused_reason
            CHECK (timer_paused_reason IS NULL OR timer_paused_reason IN ('break', 'punch_out', 'switched', 'max_session', 'day_end')) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tasks_timer_paused_by') THEN
        ALTER TABLE tasks
            ADD CONSTRAINT fk_tasks_timer_paused_by
            FOREIGN KEY (timer_paused_by) REFERENCES employees(emp_id) NOT VALID;
    END IF;
END $$;

-- Finds a person's running timer quickly (one running timer per person, checked on every start)
CREATE INDEX IF NOT EXISTS ix_tasks_running_timer_by
    ON tasks (timer_started_by)
    WHERE is_timer_running = true AND deleted_at IS NULL;

-- migrate:down

DROP INDEX IF EXISTS ix_tasks_running_timer_by;
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS fk_tasks_timer_paused_by;
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS ck_tasks_timer_paused_reason;
ALTER TABLE tasks
    DROP COLUMN IF EXISTS timer_paused_by,
    DROP COLUMN IF EXISTS timer_paused_at,
    DROP COLUMN IF EXISTS timer_paused_reason;
