-- migrate:up

-- Jira-style issue keys: every project gets a short key (PWA) and its issues are numbered PWA-1, PWA-2, ...
-- Sub-tasks take the next number of their project too. Tasks outside a project keep TSK-YYYY-NNNN.

ALTER TABLE projects ADD COLUMN IF NOT EXISTS project_key VARCHAR(10);

-- The code a task had before it was given its project key, so old links, comments and searches still find it.
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS legacy_task_code VARCHAR(30);

-- Same rule as suggestProjectKey() in the API and the web: initials of up to 4 words, or the first 3 letters of one word.
CREATE OR REPLACE FUNCTION fn_suggest_project_key(p_name TEXT) RETURNS TEXT AS $$
DECLARE
    v_words TEXT[];
    v_base TEXT := '';
    v_w TEXT;
BEGIN
    v_words := ARRAY(
        SELECT w FROM regexp_split_to_table(upper(regexp_replace(coalesce(p_name, ''), '[^A-Za-z0-9]+', ' ', 'g')), '\s+') AS w
        WHERE w <> ''
    );
    IF array_length(v_words, 1) >= 2 THEN
        FOREACH v_w IN ARRAY v_words[1:4] LOOP
            v_base := v_base || left(v_w, 1);
        END LOOP;
    ELSIF array_length(v_words, 1) = 1 THEN
        v_base := left(v_words[1], 3);
    END IF;
    v_base := regexp_replace(v_base, '^[0-9]+', '');
    IF length(v_base) < 2 THEN
        v_base := left(regexp_replace(regexp_replace(upper(coalesce(p_name, '')), '[^A-Z0-9]', '', 'g'), '^[0-9]+', ''), 3);
    END IF;
    IF length(v_base) < 2 OR v_base IN ('TSK', 'BUG') THEN
        v_base := 'PRJ';
    END IF;
    RETURN v_base;
END;
$$ LANGUAGE plpgsql;

-- The suggested key, or the first free numbered variant of it (PWA, PWA2, PWA3, ...).
CREATE OR REPLACE FUNCTION fn_free_project_key(p_name TEXT) RETURNS TEXT AS $$
DECLARE
    v_base TEXT := fn_suggest_project_key(p_name);
    v_key TEXT := v_base;
    v_n INT := 1;
BEGIN
    WHILE EXISTS (SELECT 1 FROM projects WHERE project_key = v_key) LOOP
        v_n := v_n + 1;
        v_key := left(v_base, 10 - length(v_n::text)) || v_n::text;
    END LOOP;
    RETURN v_key;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN SELECT project_id, project_name FROM projects WHERE project_key IS NULL ORDER BY project_id LOOP
        UPDATE projects SET project_key = fn_free_project_key(r.project_name) WHERE project_id = r.project_id;
    END LOOP;
END $$;

ALTER TABLE projects ALTER COLUMN project_key SET NOT NULL;

-- A project inserted without a key (scripts, seeds, tests) gets the suggested one. The app always sends a key.
CREATE OR REPLACE FUNCTION fn_projects_default_key() RETURNS trigger AS $$
BEGIN
    IF NEW.project_key IS NULL OR btrim(NEW.project_key) = '' THEN
        NEW.project_key := fn_free_project_key(NEW.project_name);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_projects_default_key
    BEFORE INSERT ON projects
    FOR EACH ROW EXECUTE FUNCTION fn_projects_default_key();
ALTER TABLE projects ADD CONSTRAINT ck_projects_project_key CHECK (project_key ~ '^[A-Z][A-Z0-9]{1,9}$');
-- A key is never reused, not even after the project is deleted: its issue keys stay unique.
CREATE UNIQUE INDEX IF NOT EXISTS ux_projects_project_key ON projects (project_key);

-- Renumber the issues of every project in the order they were created. Triggers are off for this one-time
-- rewrite: the completed-task lock would refuse it, and updated_at must not change.
ALTER TABLE tasks DISABLE TRIGGER USER;
ALTER TABLE project_discussions DISABLE TRIGGER USER;

WITH numbered AS (
    SELECT t.task_id,
           p.project_key || '-' || ROW_NUMBER() OVER (PARTITION BY t.project_id ORDER BY t.created_at, t.task_id) AS new_code
    FROM tasks t
    JOIN projects p ON p.project_id = t.project_id
    WHERE t.project_id IS NOT NULL
)
UPDATE tasks t
SET legacy_task_code = t.task_code,
    task_code = n.new_code
FROM numbered n
WHERE n.task_id = t.task_id;

-- Old issue comments in the team chat start with "[TSK-2026-0016] ". Point them at the new key.
UPDATE project_discussions d
SET message = '[' || t.task_code || ']' || substr(d.message, length(t.legacy_task_code) + 3)
FROM tasks t
WHERE t.project_id = d.project_id
  AND t.legacy_task_code IS NOT NULL
  AND d.message LIKE '[' || t.legacy_task_code || ']%';

ALTER TABLE project_discussions ENABLE TRIGGER USER;
ALTER TABLE tasks ENABLE TRIGGER USER;

-- Each project's next issue number.
INSERT INTO entity_counters (entity_type, counter_key, last_number)
SELECT 'PROJECT_ISSUE', t.project_id::text, COUNT(*)
FROM tasks t
WHERE t.project_id IS NOT NULL
GROUP BY t.project_id
ON CONFLICT (entity_type, counter_key) DO UPDATE SET last_number = GREATEST(entity_counters.last_number, EXCLUDED.last_number);

CREATE INDEX IF NOT EXISTS ix_tasks_legacy_task_code ON tasks (legacy_task_code) WHERE legacy_task_code IS NOT NULL;

-- migrate:down

ALTER TABLE tasks DISABLE TRIGGER USER;
ALTER TABLE project_discussions DISABLE TRIGGER USER;

UPDATE project_discussions d
SET message = '[' || t.legacy_task_code || ']' || substr(d.message, length(t.task_code) + 3)
FROM tasks t
WHERE t.project_id = d.project_id
  AND t.legacy_task_code IS NOT NULL
  AND d.message LIKE '[' || t.task_code || ']%';

-- Issues created after the up migration have no older code: give them a TSK code of the year they were made.
WITH fresh AS (
    SELECT task_id,
           'TSK-' || extract(year FROM created_at)::int || '-K' || lpad(task_id::text, 6, '0') AS code
    FROM tasks
    WHERE project_id IS NOT NULL AND legacy_task_code IS NULL
)
UPDATE tasks t SET legacy_task_code = f.code FROM fresh f WHERE f.task_id = t.task_id;

UPDATE tasks SET task_code = legacy_task_code WHERE legacy_task_code IS NOT NULL;

ALTER TABLE project_discussions ENABLE TRIGGER USER;
ALTER TABLE tasks ENABLE TRIGGER USER;

DELETE FROM entity_counters WHERE entity_type = 'PROJECT_ISSUE';
DROP INDEX IF EXISTS ix_tasks_legacy_task_code;
ALTER TABLE tasks DROP COLUMN IF EXISTS legacy_task_code;
DROP TRIGGER IF EXISTS trg_projects_default_key ON projects;
DROP FUNCTION IF EXISTS fn_projects_default_key();
DROP FUNCTION IF EXISTS fn_free_project_key(TEXT);
DROP FUNCTION IF EXISTS fn_suggest_project_key(TEXT);
DROP INDEX IF EXISTS ux_projects_project_key;
ALTER TABLE projects DROP CONSTRAINT IF EXISTS ck_projects_project_key;
ALTER TABLE projects DROP COLUMN IF EXISTS project_key;
