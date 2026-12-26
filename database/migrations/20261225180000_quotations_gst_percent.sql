-- migrate:up
ALTER TABLE quotations
    ADD COLUMN IF NOT EXISTS gst_percent NUMERIC(5, 2) NOT NULL DEFAULT 0;

ALTER TABLE quotations
    DROP CONSTRAINT IF EXISTS chk_quotations_gst_percent;

ALTER TABLE quotations
    ADD CONSTRAINT chk_quotations_gst_percent
    CHECK (gst_percent >= 0 AND gst_percent <= 100);

-- migrate:down
ALTER TABLE quotations DROP CONSTRAINT IF EXISTS chk_quotations_gst_percent;
ALTER TABLE quotations DROP COLUMN IF EXISTS gst_percent;
