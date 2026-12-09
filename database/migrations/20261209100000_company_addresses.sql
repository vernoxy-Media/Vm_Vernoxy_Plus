-- migrate:up

-- More addresses for a company besides the primary one on `companies`
-- (branch offices, plants / factories, warehouses, billing address...).
CREATE TABLE company_addresses (
    address_id      SERIAL PRIMARY KEY,
    company_id      INT          NOT NULL REFERENCES companies(company_id),
    label           VARCHAR(60)  NOT NULL,
    full_address    TEXT,
    city            VARCHAR(100),
    state           VARCHAR(100),
    country         VARCHAR(100),
    pin             VARCHAR(20),
    google_maps_url TEXT,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by      INT REFERENCES employees(emp_id),
    updated_at      TIMESTAMPTZ,
    updated_by      INT REFERENCES employees(emp_id),
    deleted_at      TIMESTAMPTZ,
    deleted_by      INT REFERENCES employees(emp_id),
    CONSTRAINT chk_company_addresses_label CHECK (btrim(label) <> ''),
    CONSTRAINT chk_company_addresses_has_place CHECK (
        deleted_at IS NOT NULL
        OR coalesce(btrim(full_address), '') <> ''
        OR coalesce(btrim(city), '') <> ''
    )
);

CREATE INDEX idx_company_addresses_company ON company_addresses (company_id) WHERE deleted_at IS NULL;

-- migrate:down

DROP TABLE IF EXISTS company_addresses;
