-- migrate:up
-- The photos chosen for one quotation, as data URIs. DEV got these columns by hand, so they may exist already.
ALTER TABLE quotations
    ADD COLUMN IF NOT EXISTS cover_photo TEXT NULL,
    ADD COLUMN IF NOT EXISTS about_photo TEXT NULL,
    ADD COLUMN IF NOT EXISTS logo_photo  TEXT NULL;

-- migrate:down
ALTER TABLE quotations
    DROP COLUMN IF EXISTS cover_photo,
    DROP COLUMN IF EXISTS about_photo,
    DROP COLUMN IF EXISTS logo_photo;
