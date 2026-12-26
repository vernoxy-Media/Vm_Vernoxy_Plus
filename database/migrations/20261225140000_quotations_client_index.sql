-- migrate:up
CREATE INDEX IF NOT EXISTS idx_quotations_client_id
    ON quotations (client_id)
    WHERE deleted_at IS NULL;

-- migrate:down
DROP INDEX IF EXISTS idx_quotations_client_id;
