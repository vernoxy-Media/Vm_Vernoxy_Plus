-- migrate:up

-- Atomic monthly sequence for Quotation Offer Numbers:
-- Vernoxy Media/{Company}/{Service}/{MMYY}/{001}/{00}
CREATE TABLE quotation_offer_sequences (
    offer_month CHAR(4) PRIMARY KEY,
    last_seq    INT     NOT NULL DEFAULT 0,
    CONSTRAINT chk_quotation_offer_sequences_month CHECK (offer_month ~ '^[0-9]{4}$')
);

CREATE TABLE quotations (
    quotation_id          SERIAL PRIMARY KEY,
    offer_number          VARCHAR(200) NOT NULL,
    offer_sequence_month  CHAR(4)      NOT NULL,
    offer_sequence_no     INT          NOT NULL,
    revision              INT          NOT NULL DEFAULT 0,
    root_quotation_id     INT REFERENCES quotations(quotation_id),
    parent_quotation_id   INT REFERENCES quotations(quotation_id),
    quotation_date        DATE         NOT NULL DEFAULT CURRENT_DATE,
    status                VARCHAR(20)  NOT NULL DEFAULT 'draft',
    template_id           INT REFERENCES quotation_templates(template_id) ON DELETE SET NULL,
    service_type          VARCHAR(150) NOT NULL,
    project_id            INT REFERENCES projects(project_id) ON DELETE SET NULL,
    client_id             INT REFERENCES clients(client_id) ON DELETE SET NULL,
    company_id            INT REFERENCES companies(company_id) ON DELETE SET NULL,
    contact_person        VARCHAR(150),
    kind_attn_client_name VARCHAR(150),
    kind_attn_company_name VARCHAR(150) NOT NULL,
    kind_attn_location    VARCHAR(200),
    prepared_by_emp_id    INT REFERENCES employees(emp_id),
    prepared_by_name      VARCHAR(150) NOT NULL,
    prepared_by_date      DATE         NOT NULL DEFAULT CURRENT_DATE,
    prepared_by_email     VARCHAR(150),
    prepared_by_phone     VARCHAR(40),
    title                 VARCHAR(250) NOT NULL,
    about_us              TEXT         NOT NULL,
    major_services        TEXT         NOT NULL,
    system_overview       TEXT,
    key_highlights        TEXT,
    objective             TEXT,
    terms_and_conditions  TEXT,
    signature_block       TEXT,
    created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by            INT REFERENCES employees(emp_id),
    updated_at            TIMESTAMPTZ,
    updated_by            INT REFERENCES employees(emp_id),
    deleted_at            TIMESTAMPTZ,
    deleted_by            INT REFERENCES employees(emp_id),
    CONSTRAINT chk_quotations_status CHECK (status IN ('draft', 'sent', 'accepted', 'rejected')),
    CONSTRAINT chk_quotations_revision CHECK (revision >= 0),
    CONSTRAINT chk_quotations_company_name CHECK (btrim(kind_attn_company_name) <> ''),
    CONSTRAINT chk_quotations_service_type CHECK (btrim(service_type) <> ''),
    CONSTRAINT chk_quotations_title CHECK (btrim(title) <> ''),
    CONSTRAINT chk_quotations_prepared_by_name CHECK (btrim(prepared_by_name) <> '')
);

CREATE UNIQUE INDEX uq_quotations_offer_number
    ON quotations (offer_number)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_quotations_status
    ON quotations (status)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_quotations_root_revision
    ON quotations (root_quotation_id, revision DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_quotations_template_id
    ON quotations (template_id)
    WHERE deleted_at IS NULL;

CREATE TABLE quotation_items (
    item_id       SERIAL PRIMARY KEY,
    quotation_id  INT          NOT NULL REFERENCES quotations(quotation_id) ON DELETE CASCADE,
    sr_no         INT          NOT NULL,
    service_name  VARCHAR(200) NOT NULL,
    description   TEXT,
    key_features  TEXT,
    unit          VARCHAR(60),
    amount        NUMERIC(12, 2),
    amount_note   VARCHAR(120),
    sort_order    INT          NOT NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_quotation_items_service_name CHECK (btrim(service_name) <> '')
);

CREATE INDEX idx_quotation_items_quotation_sort
    ON quotation_items (quotation_id, sort_order, item_id);

-- migrate:down
DROP TABLE IF EXISTS quotation_items;
DROP TABLE IF EXISTS quotations;
DROP TABLE IF EXISTS quotation_offer_sequences;
