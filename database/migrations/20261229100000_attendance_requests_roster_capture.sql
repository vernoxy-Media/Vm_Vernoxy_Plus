-- migrate:up

-- A biometric device can write a day too
ALTER TYPE attendance_source ADD VALUE IF NOT EXISTS 'biometric';

-- 1. Requests that need approval: work from home, remote, on duty, partial day and overtime
CREATE SEQUENCE attendance_request_seq;

CREATE TABLE attendance_requests (
    request_id integer GENERATED ALWAYS AS IDENTITY,
    request_no varchar(20) NOT NULL DEFAULT ('REQ-' || lpad(nextval('attendance_request_seq')::text, 4, '0')),
    emp_id integer NOT NULL,
    kind varchar(20) NOT NULL,
    from_date date NOT NULL,
    to_date date NOT NULL,
    day_part varchar(20) NOT NULL DEFAULT 'FULL_DAY',
    partial_kind varchar(20) NULL,
    start_time time NULL,
    minutes integer NULL,
    place varchar(150) NULL,
    reason varchar(500) NOT NULL,
    status varchar(20) NOT NULL DEFAULT 'pending',
    decided_at timestamptz NULL,
    decided_by integer NULL,
    decision_note varchar(250) NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    created_by integer NULL,
    updated_at timestamptz NULL,
    CONSTRAINT pk_attendance_requests PRIMARY KEY (request_id),
    CONSTRAINT ux_attendance_requests_no UNIQUE (request_no),
    CONSTRAINT fk_attendance_requests_emp FOREIGN KEY (emp_id) REFERENCES employees(emp_id),
    CONSTRAINT fk_attendance_requests_decided_by FOREIGN KEY (decided_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_attendance_requests_created_by FOREIGN KEY (created_by) REFERENCES employees(emp_id),
    CONSTRAINT ck_attendance_requests_kind CHECK (kind IN ('wfh', 'remote', 'on_duty', 'partial_day', 'overtime')),
    CONSTRAINT ck_attendance_requests_range CHECK (to_date >= from_date),
    CONSTRAINT ck_attendance_requests_part CHECK (day_part IN ('FULL_DAY', 'FIRST_HALF', 'SECOND_HALF')),
    CONSTRAINT ck_attendance_requests_status CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
    CONSTRAINT ck_attendance_requests_minutes CHECK (minutes IS NULL OR minutes BETWEEN 1 AND 1440),
    CONSTRAINT ck_attendance_requests_partial CHECK (
        (kind = 'partial_day' AND partial_kind IN ('late_arrival', 'early_leaving', 'time_off') AND minutes IS NOT NULL AND from_date = to_date)
        OR (kind <> 'partial_day' AND partial_kind IS NULL)
    ),
    CONSTRAINT ck_attendance_requests_overtime CHECK (kind <> 'overtime' OR (minutes IS NOT NULL AND from_date = to_date))
);
CREATE INDEX ix_attendance_requests_emp_dates ON attendance_requests (emp_id, from_date, to_date);
CREATE INDEX ix_attendance_requests_status ON attendance_requests (status, created_at DESC);

CREATE TABLE attendance_request_approvals (
    approval_id integer GENERATED ALWAYS AS IDENTITY,
    request_id integer NOT NULL,
    level integer NOT NULL,
    level_name varchar(50) NOT NULL,
    approver_id integer NULL,
    action varchar(20) NOT NULL DEFAULT 'pending',
    comment varchar(250) NULL,
    action_at timestamptz NULL,
    CONSTRAINT pk_attendance_request_approvals PRIMARY KEY (approval_id),
    CONSTRAINT ux_attendance_request_approvals_level UNIQUE (request_id, level),
    CONSTRAINT fk_attendance_request_approvals_request FOREIGN KEY (request_id) REFERENCES attendance_requests(request_id) ON DELETE CASCADE,
    CONSTRAINT fk_attendance_request_approvals_approver FOREIGN KEY (approver_id) REFERENCES employees(emp_id),
    CONSTRAINT ck_attendance_request_approvals_action CHECK (action IN ('pending', 'approved', 'rejected', 'cancelled'))
);
CREATE INDEX ix_attendance_request_approvals_waiting ON attendance_request_approvals (approver_id) WHERE action = 'pending';

-- 2. Shift roster: the shift of one person on one day. No shift = a week off. No row = the usual shift.
CREATE TABLE attendance_shift_roster (
    emp_id integer NOT NULL,
    work_date date NOT NULL,
    shift_id integer NULL,
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_by integer NULL,
    CONSTRAINT pk_attendance_shift_roster PRIMARY KEY (emp_id, work_date),
    CONSTRAINT fk_attendance_shift_roster_emp FOREIGN KEY (emp_id) REFERENCES employees(emp_id),
    CONSTRAINT fk_attendance_shift_roster_shift FOREIGN KEY (shift_id) REFERENCES attendance_shifts(shift_id),
    CONSTRAINT fk_attendance_shift_roster_by FOREIGN KEY (updated_by) REFERENCES employees(emp_id)
);
CREATE INDEX ix_attendance_shift_roster_date ON attendance_shift_roster (work_date);

-- 3. Every direct change of a day, with what it was before
CREATE TABLE attendance_day_edits (
    edit_id integer GENERATED ALWAYS AS IDENTITY,
    emp_id integer NOT NULL,
    work_date date NOT NULL,
    edited_by integer NULL,
    reason varchar(300) NOT NULL,
    before_day jsonb NULL,
    after_day jsonb NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT pk_attendance_day_edits PRIMARY KEY (edit_id),
    CONSTRAINT fk_attendance_day_edits_emp FOREIGN KEY (emp_id) REFERENCES employees(emp_id),
    CONSTRAINT fk_attendance_day_edits_by FOREIGN KEY (edited_by) REFERENCES employees(emp_id)
);
CREATE INDEX ix_attendance_day_edits_day ON attendance_day_edits (emp_id, work_date, edit_id DESC);

-- 4. Late penalties
CREATE TABLE attendance_penalties (
    penalty_id integer GENERATED ALWAYS AS IDENTITY,
    emp_id integer NOT NULL,
    work_date date NOT NULL,
    late_minutes integer NOT NULL,
    days numeric(3,2) NOT NULL,
    affects_pay boolean NOT NULL DEFAULT false,
    status varchar(20) NOT NULL DEFAULT 'active',
    waived_by integer NULL,
    waived_at timestamptz NULL,
    waive_reason varchar(250) NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT pk_attendance_penalties PRIMARY KEY (penalty_id),
    CONSTRAINT ux_attendance_penalties_day UNIQUE (emp_id, work_date),
    CONSTRAINT fk_attendance_penalties_emp FOREIGN KEY (emp_id) REFERENCES employees(emp_id),
    CONSTRAINT fk_attendance_penalties_waived_by FOREIGN KEY (waived_by) REFERENCES employees(emp_id),
    CONSTRAINT ck_attendance_penalties_status CHECK (status IN ('active', 'waived')),
    CONSTRAINT ck_attendance_penalties_days CHECK (days IN (0.5, 1))
);

-- 5. Offices for geofencing, and what the clock-in location said
CREATE TABLE attendance_locations (
    location_id integer GENERATED ALWAYS AS IDENTITY,
    name varchar(100) NOT NULL,
    address varchar(300) NULL,
    latitude double precision NOT NULL,
    longitude double precision NOT NULL,
    radius_m integer NOT NULL DEFAULT 200,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    created_by integer NULL,
    updated_at timestamptz NULL,
    deleted_at timestamptz NULL,
    CONSTRAINT pk_attendance_locations PRIMARY KEY (location_id),
    CONSTRAINT fk_attendance_locations_created_by FOREIGN KEY (created_by) REFERENCES employees(emp_id),
    CONSTRAINT ck_attendance_locations_lat CHECK (latitude BETWEEN -90 AND 90),
    CONSTRAINT ck_attendance_locations_lng CHECK (longitude BETWEEN -180 AND 180),
    CONSTRAINT ck_attendance_locations_radius CHECK (radius_m BETWEEN 50 AND 5000)
);

ALTER TABLE attendance_days
    ADD COLUMN location_check varchar(20) NULL,
    ADD COLUMN location_id integer NULL,
    ADD CONSTRAINT ck_attendance_days_location_check CHECK (location_check IS NULL OR location_check IN ('inside', 'outside', 'unsure', 'missing')),
    ADD CONSTRAINT fk_attendance_days_location FOREIGN KEY (location_id) REFERENCES attendance_locations(location_id);

-- 6. Biometric devices. Only a hash of the key is kept.
CREATE TABLE attendance_devices (
    device_id integer GENERATED ALWAYS AS IDENTITY,
    name varchar(100) NOT NULL,
    location_id integer NULL,
    key_hash char(64) NOT NULL,
    key_hint varchar(8) NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    last_seen_at timestamptz NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    created_by integer NULL,
    deleted_at timestamptz NULL,
    CONSTRAINT pk_attendance_devices PRIMARY KEY (device_id),
    CONSTRAINT ux_attendance_devices_key UNIQUE (key_hash),
    CONSTRAINT fk_attendance_devices_location FOREIGN KEY (location_id) REFERENCES attendance_locations(location_id),
    CONSTRAINT fk_attendance_devices_created_by FOREIGN KEY (created_by) REFERENCES employees(emp_id)
);

CREATE TABLE attendance_device_codes (
    emp_id integer NOT NULL,
    device_code varchar(50) NOT NULL,
    CONSTRAINT pk_attendance_device_codes PRIMARY KEY (emp_id),
    CONSTRAINT ux_attendance_device_codes_code UNIQUE (device_code),
    CONSTRAINT fk_attendance_device_codes_emp FOREIGN KEY (emp_id) REFERENCES employees(emp_id)
);

CREATE TABLE attendance_device_punches (
    punch_id bigint GENERATED ALWAYS AS IDENTITY,
    device_id integer NULL,
    device_code varchar(50) NOT NULL,
    punched_at timestamptz NOT NULL,
    work_date date NOT NULL,
    emp_id integer NULL,
    status varchar(20) NOT NULL DEFAULT 'unmatched',
    note varchar(200) NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT pk_attendance_device_punches PRIMARY KEY (punch_id),
    CONSTRAINT ux_attendance_device_punches UNIQUE (device_code, punched_at),
    CONSTRAINT fk_attendance_device_punches_device FOREIGN KEY (device_id) REFERENCES attendance_devices(device_id),
    CONSTRAINT fk_attendance_device_punches_emp FOREIGN KEY (emp_id) REFERENCES employees(emp_id),
    CONSTRAINT ck_attendance_device_punches_status CHECK (status IN ('applied', 'unmatched', 'kept'))
);
CREATE INDEX ix_attendance_device_punches_day ON attendance_device_punches (emp_id, work_date);

-- 7. One reminder of a kind per person and day, however many servers run
CREATE TABLE attendance_reminders (
    emp_id integer NOT NULL,
    work_date date NOT NULL,
    kind varchar(30) NOT NULL,
    sent_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT pk_attendance_reminders PRIMARY KEY (emp_id, work_date, kind),
    CONSTRAINT fk_attendance_reminders_emp FOREIGN KEY (emp_id) REFERENCES employees(emp_id)
);

-- migrate:down

DROP TABLE IF EXISTS attendance_reminders;
DROP TABLE IF EXISTS attendance_device_punches;
DROP TABLE IF EXISTS attendance_device_codes;
DROP TABLE IF EXISTS attendance_devices;
ALTER TABLE attendance_days
    DROP CONSTRAINT IF EXISTS fk_attendance_days_location,
    DROP CONSTRAINT IF EXISTS ck_attendance_days_location_check,
    DROP COLUMN IF EXISTS location_id,
    DROP COLUMN IF EXISTS location_check;
DROP TABLE IF EXISTS attendance_locations;
DROP TABLE IF EXISTS attendance_penalties;
DROP TABLE IF EXISTS attendance_day_edits;
DROP TABLE IF EXISTS attendance_shift_roster;
DROP TABLE IF EXISTS attendance_request_approvals;
DROP TABLE IF EXISTS attendance_requests;
DROP SEQUENCE IF EXISTS attendance_request_seq;
-- The enum value 'biometric' stays: PostgreSQL cannot remove one.
