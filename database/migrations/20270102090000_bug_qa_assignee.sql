-- migrate:up

-- Who tests the fix of a bug. Empty means the person who reported it, which is how every bug worked until now.
ALTER TABLE project_bugs ADD COLUMN IF NOT EXISTS qa_assignee_id integer NULL;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_project_bugs_qa_assignee_id') THEN
        ALTER TABLE project_bugs ADD CONSTRAINT fk_project_bugs_qa_assignee_id FOREIGN KEY (qa_assignee_id) REFERENCES employees(emp_id);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS ix_project_bugs_qa_assignee_id
    ON project_bugs (qa_assignee_id)
    WHERE qa_assignee_id IS NOT NULL AND deleted_at IS NULL;

-- migrate:down

DROP INDEX IF EXISTS ix_project_bugs_qa_assignee_id;
ALTER TABLE project_bugs DROP CONSTRAINT IF EXISTS fk_project_bugs_qa_assignee_id;
ALTER TABLE project_bugs DROP COLUMN IF EXISTS qa_assignee_id;
