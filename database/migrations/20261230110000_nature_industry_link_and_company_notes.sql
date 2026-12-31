-- migrate:up
-- 1. A Nature of Business can belong to an Industry (Settings > Nature of Business).
--    NULL means it fits every industry, so the rows that exist today keep showing everywhere.
ALTER TABLE master_lookup ADD COLUMN IF NOT EXISTS industry_id integer;
ALTER TABLE master_lookup ADD CONSTRAINT fk_master_lookup_industry FOREIGN KEY (industry_id) REFERENCES industries(industry_id);
CREATE INDEX IF NOT EXISTS ix_master_lookup_industry ON master_lookup (industry_id) WHERE industry_id IS NOT NULL;

-- 2. A note can be written on a company that has no lead (Company Details > Notes).
ALTER TABLE crm_lead_notes ALTER COLUMN lead_id DROP NOT NULL;
ALTER TABLE crm_lead_notes ADD CONSTRAINT ck_crm_notes_owner CHECK (lead_id IS NOT NULL OR company_id IS NOT NULL);
CREATE INDEX IF NOT EXISTS ix_crm_notes_company ON crm_lead_notes (company_id) WHERE deleted_at IS NULL;

-- migrate:down
-- Stops with an error when company-only notes exist: they are never deleted silently.
ALTER TABLE crm_lead_notes ALTER COLUMN lead_id SET NOT NULL;
DROP INDEX IF EXISTS ix_crm_notes_company;
ALTER TABLE crm_lead_notes DROP CONSTRAINT IF EXISTS ck_crm_notes_owner;
DROP INDEX IF EXISTS ix_master_lookup_industry;
ALTER TABLE master_lookup DROP CONSTRAINT IF EXISTS fk_master_lookup_industry;
ALTER TABLE master_lookup DROP COLUMN IF EXISTS industry_id;
