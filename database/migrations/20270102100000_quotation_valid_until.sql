-- migrate:up

-- The last day the offer can be accepted. Empty means the quotation names no such day, as before.
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS valid_until date NULL;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_quotations_valid_until') THEN
        ALTER TABLE quotations ADD CONSTRAINT ck_quotations_valid_until CHECK (valid_until IS NULL OR valid_until >= quotation_date);
    END IF;
END $$;

-- migrate:down

ALTER TABLE quotations DROP CONSTRAINT IF EXISTS ck_quotations_valid_until;
ALTER TABLE quotations DROP COLUMN IF EXISTS valid_until;
