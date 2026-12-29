-- migrate:up

ALTER TABLE notification_preferences
    DROP CONSTRAINT IF EXISTS ck_notification_prefs_event;

ALTER TABLE notification_preferences
    ADD CONSTRAINT ck_notification_prefs_event CHECK (
        event_key IN (
            'issue_assigned',
            'issue_mentioned',
            'issue_commented',
            'issue_status_changed',
            'issue_moved',
            'issue_due_digest',
            'automation_rule'
        )
    ) NOT VALID;

-- migrate:down

ALTER TABLE notification_preferences
    DROP CONSTRAINT IF EXISTS ck_notification_prefs_event;

ALTER TABLE notification_preferences
    ADD CONSTRAINT ck_notification_prefs_event CHECK (
        event_key IN (
            'issue_assigned',
            'issue_mentioned',
            'issue_commented',
            'issue_status_changed',
            'issue_moved',
            'issue_due_digest'
        )
    ) NOT VALID;
