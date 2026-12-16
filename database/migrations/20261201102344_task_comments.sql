-- migrate:up

-- 1. Task comments (supports top-level comments and 1-level replies on any task or sub-task)
CREATE TABLE task_comments (
    comment_id integer GENERATED ALWAYS AS IDENTITY,
    task_id integer NOT NULL,
    parent_comment_id integer NULL,
    author_emp_id integer NOT NULL,
    body text NOT NULL,
    mentioned_emp_ids integer[] NOT NULL DEFAULT '{}',
    is_edited boolean NOT NULL DEFAULT false,
    edited_at timestamptz NULL,
    legacy_discussion_id bigint NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    created_by integer NULL,
    updated_at timestamptz NULL,
    updated_by integer NULL,
    deleted_at timestamptz NULL,
    deleted_by integer NULL,
    CONSTRAINT pk_task_comments PRIMARY KEY (comment_id),
    CONSTRAINT fk_task_comments_task_id FOREIGN KEY (task_id) REFERENCES tasks(task_id),
    CONSTRAINT fk_task_comments_parent_comment_id FOREIGN KEY (parent_comment_id) REFERENCES task_comments(comment_id),
    CONSTRAINT fk_task_comments_author_emp_id FOREIGN KEY (author_emp_id) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_comments_created_by FOREIGN KEY (created_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_comments_updated_by FOREIGN KEY (updated_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_comments_deleted_by FOREIGN KEY (deleted_by) REFERENCES employees(emp_id),
    CONSTRAINT ck_task_comments_body_len CHECK (length(btrim(body)) >= 1 AND length(body) <= 10000),
    CONSTRAINT ck_task_comments_soft_delete CHECK (deleted_by IS NULL OR deleted_at IS NOT NULL)
);

CREATE INDEX ix_task_comments_task_created
    ON task_comments (task_id, created_at ASC, comment_id ASC)
    WHERE deleted_at IS NULL;

CREATE INDEX ix_task_comments_parent
    ON task_comments (parent_comment_id)
    WHERE deleted_at IS NULL AND parent_comment_id IS NOT NULL;

CREATE UNIQUE INDEX ux_task_comments_legacy_discussion
    ON task_comments (legacy_discussion_id)
    WHERE legacy_discussion_id IS NOT NULL;

CREATE TRIGGER trg_prevent_hard_delete_task_comments
    BEFORE DELETE ON task_comments
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_prevent_truncate_task_comments
    BEFORE TRUNCATE ON task_comments
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

CREATE TRIGGER trg_handle_update_audit_task_comments
    BEFORE UPDATE ON task_comments
    FOR EACH ROW EXECUTE FUNCTION fn_handle_update_audit();

-- 2. Task comment emoji reactions (separate table, soft-delete safe)
CREATE TABLE task_comment_reactions (
    reaction_id integer GENERATED ALWAYS AS IDENTITY,
    comment_id integer NOT NULL,
    employee_id integer NOT NULL,
    emoji varchar(32) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    created_by integer NULL,
    updated_at timestamptz NULL,
    updated_by integer NULL,
    deleted_at timestamptz NULL,
    deleted_by integer NULL,
    CONSTRAINT pk_task_comment_reactions PRIMARY KEY (reaction_id),
    CONSTRAINT fk_task_comment_reactions_comment_id FOREIGN KEY (comment_id) REFERENCES task_comments(comment_id),
    CONSTRAINT fk_task_comment_reactions_employee_id FOREIGN KEY (employee_id) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_comment_reactions_created_by FOREIGN KEY (created_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_comment_reactions_updated_by FOREIGN KEY (updated_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_comment_reactions_deleted_by FOREIGN KEY (deleted_by) REFERENCES employees(emp_id),
    CONSTRAINT ck_task_comment_reactions_emoji CHECK (length(btrim(emoji)) >= 1),
    CONSTRAINT ck_task_comment_reactions_soft_delete CHECK (deleted_by IS NULL OR deleted_at IS NOT NULL)
);

CREATE UNIQUE INDEX ux_task_comment_reactions_unique
    ON task_comment_reactions (comment_id, employee_id, emoji)
    WHERE deleted_at IS NULL;

CREATE INDEX ix_task_comment_reactions_comment
    ON task_comment_reactions (comment_id)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_prevent_hard_delete_task_comment_reactions
    BEFORE DELETE ON task_comment_reactions
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_hard_delete();

CREATE TRIGGER trg_prevent_truncate_task_comment_reactions
    BEFORE TRUNCATE ON task_comment_reactions
    FOR EACH STATEMENT EXECUTE FUNCTION fn_prevent_truncate();

CREATE TRIGGER trg_handle_update_audit_task_comment_reactions
    BEFORE UPDATE ON task_comment_reactions
    FOR EACH ROW EXECUTE FUNCTION fn_handle_update_audit();

-- 3. Grants for pulse_app
GRANT SELECT, INSERT, UPDATE ON
    task_comments,
    task_comment_reactions
TO pulse_app;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO pulse_app;

-- 4. One-time idempotent copy of legacy "[TSK-YYYY-NNNN]" issue comments from project_discussions.
--    Original project_discussions rows and their PROJECT_DISCUSSION attachments are left untouched.
INSERT INTO task_comments (
    task_id,
    author_emp_id,
    body,
    legacy_discussion_id,
    created_at,
    created_by
)
SELECT
    t.task_id,
    pd.sender_emp_id,
    left(
        COALESCE(
            NULLIF(btrim(regexp_replace(pd.message, '^\[TSK-[0-9]{4}-[0-9]+(?:-[0-9]+)?\]\s*', '')), ''),
            'Attached files'
        ),
        10000
    ),
    pd.message_id,
    pd.created_at,
    pd.sender_emp_id
FROM project_discussions pd
JOIN tasks t
    ON t.project_id = pd.project_id
   AND t.deleted_at IS NULL
   AND t.task_code = (regexp_match(pd.message, '^\[(TSK-[0-9]{4}-[0-9]+(?:-[0-9]+)?)\]'))[1]
WHERE pd.deleted_at IS NULL
  AND pd.message ~ '^\[TSK-[0-9]{4}-[0-9]+(?:-[0-9]+)?\]\s*'
  AND NOT EXISTS (
      SELECT 1 FROM task_comments tc WHERE tc.legacy_discussion_id = pd.message_id
  );

-- Copy attachment metadata for migrated legacy issue comments into unified attachments (entity_type = 'TASK_COMMENT')
INSERT INTO attachments (
    entity_type,
    entity_id,
    file_name,
    file_url,
    file_size_bytes,
    mime_type,
    display_order,
    created_at,
    created_by
)
SELECT
    'TASK_COMMENT',
    tc.comment_id,
    left(COALESCE(NULLIF(btrim(src.file_name), ''), NULLIF(btrim(elem->>'name'), ''), 'file'), 255),
    left(COALESCE(NULLIF(btrim(src.file_url), ''), NULLIF(btrim(elem->>'url'), ''), ''), 500),
    GREATEST(1, LEAST(26214400, COALESCE(src.file_size_bytes, NULLIF((elem->>'size')::bigint, 0), 1))),
    left(COALESCE(NULLIF(btrim(src.mime_type), ''), NULLIF(btrim(elem->>'mime'), ''), 'application/octet-stream'), 100),
    att.ord::int,
    tc.created_at,
    tc.author_emp_id
FROM task_comments tc
JOIN project_discussions pd ON pd.message_id = tc.legacy_discussion_id
CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(pd.attachments) = 'array' THEN pd.attachments ELSE '[]'::jsonb END
) WITH ORDINALITY AS att(elem, ord)
LEFT JOIN attachments src ON src.attachment_id = NULLIF(elem->>'attachment_id', '')::int
WHERE tc.legacy_discussion_id IS NOT NULL
  AND COALESCE(NULLIF(btrim(src.file_url), ''), NULLIF(btrim(elem->>'url'), '')) IS NOT NULL
  AND NOT EXISTS (
      SELECT 1
      FROM attachments existing
      WHERE existing.entity_type = 'TASK_COMMENT'
        AND existing.entity_id = tc.comment_id
        AND existing.display_order = att.ord::int
        AND existing.deleted_at IS NULL
  );

-- migrate:down
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM attachments WHERE entity_type = 'TASK_COMMENT') THEN
        ALTER TABLE attachments DISABLE TRIGGER trg_prevent_hard_delete_attachments;
        DELETE FROM attachments WHERE entity_type = 'TASK_COMMENT';
        ALTER TABLE attachments ENABLE TRIGGER trg_prevent_hard_delete_attachments;
    END IF;
END $$;

REVOKE SELECT, INSERT, UPDATE ON
    task_comments,
    task_comment_reactions
FROM pulse_app;

DROP TRIGGER IF EXISTS trg_handle_update_audit_task_comment_reactions ON task_comment_reactions;
DROP TRIGGER IF EXISTS trg_prevent_truncate_task_comment_reactions ON task_comment_reactions;
DROP TRIGGER IF EXISTS trg_prevent_hard_delete_task_comment_reactions ON task_comment_reactions;
DROP TABLE IF EXISTS task_comment_reactions;

DROP TRIGGER IF EXISTS trg_handle_update_audit_task_comments ON task_comments;
DROP TRIGGER IF EXISTS trg_prevent_truncate_task_comments ON task_comments;
DROP TRIGGER IF EXISTS trg_prevent_hard_delete_task_comments ON task_comments;
DROP TABLE IF EXISTS task_comments;
