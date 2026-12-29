-- migrate:up
ALTER TABLE quotations
    ADD COLUMN IF NOT EXISTS lead_id INT REFERENCES leads(lead_id) ON DELETE SET NULL;

ALTER TABLE quotations
    DROP CONSTRAINT IF EXISTS chk_quotations_owner;

ALTER TABLE quotations
    ADD CONSTRAINT chk_quotations_owner
    CHECK (client_id IS NOT NULL OR lead_id IS NOT NULL) NOT VALID;

CREATE INDEX IF NOT EXISTS idx_quotations_lead_id
    ON quotations (lead_id)
    WHERE deleted_at IS NULL;

-- migrate:down
DROP INDEX IF EXISTS idx_quotations_lead_id;
ALTER TABLE quotations DROP CONSTRAINT IF EXISTS chk_quotations_owner;
ALTER TABLE quotations DROP COLUMN IF EXISTS lead_id;
