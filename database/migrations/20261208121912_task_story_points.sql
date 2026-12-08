-- migrate:up

ALTER TABLE tasks
    ADD COLUMN IF NOT EXISTS story_points NUMERIC(5,1) NULL;

ALTER TABLE tasks
    ADD CONSTRAINT ck_tasks_story_points_non_negative
    CHECK (story_points IS NULL OR story_points >= 0) NOT VALID;

-- migrate:down
ALTER TABLE tasks
    DROP CONSTRAINT IF EXISTS ck_tasks_story_points_non_negative;

ALTER TABLE tasks
    DROP COLUMN IF EXISTS story_points;
