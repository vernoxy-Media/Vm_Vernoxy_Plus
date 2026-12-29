-- migrate:up
ALTER TABLE payroll_salary_slips
    ADD COLUMN IF NOT EXISTS snapshot_data JSONB NULL;

-- migrate:down
ALTER TABLE payroll_salary_slips
    DROP COLUMN IF EXISTS snapshot_data;
