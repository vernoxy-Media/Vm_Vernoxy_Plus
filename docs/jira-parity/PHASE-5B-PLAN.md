# Phase 5B Plan: Custom Fields, Recurring Tasks, and Email Notifications

Branch: `feature/jira-parity-phase-5b` (created from `origin/develop` at `86e7b3e`).

---

## 1. Current State

### 1.1 Custom fields (Item 17)
- **What exists:**
  - Projects have per-project configurable metadata tables (`project_labels`, `project_components`, `project_versions`, `project_epics`, `project_board_settings`) managed via `ProjectDetailsDrawer` → `ProjectWorkspaceNav` ("Settings" group currently has `Components`).
  - `ProjectIssueView.tsx` renders the right-hand **Details** panel with inline-editable built-in fields (Assignee, Reporter, Labels, Epic, Sprint, Story points, Priority, Due date, Original estimate, Time tracking, Fix version, Components, QA assignee).
  - `CreateProjectTaskModal.tsx` wraps `TaskFormModal.tsx` in `mode="project"`.
  - `ProjectSprintBoard.tsx` (board & backlog) and `IssuesPage.tsx` (`prisma-issue-search.repository.ts`) support URL-encoded filters.
  - `cloneTask` and `moveTaskToProject` exist in `prisma-task.repository.ts` with `CloneMoveConvertModals.tsx` (`MoveIssueModal` + preview).
  - `activity_logs` is the consolidated history/activity log table.
- **What is missing:**
  - No `project_custom_fields`, `project_custom_field_options`, or `task_custom_field_values` tables.
  - No CRUD endpoints for custom field definitions or issue custom field values.
  - No "Fields" settings page in `ProjectWorkspaceNav`, no custom fields in `ProjectIssueView` Details, no required/optional custom fields in `CreateProjectTaskModal`, no "More filters" for custom fields on board/backlog/IssuesPage, and no Clone/Move handling for custom field values.

### 1.2 Recurring tasks (Item 20)
- **What exists:**
  - `ForgottenTimerJob` (`apps/api/src/modules/tasks/infrastructure/jobs/forgotten-timer.job.ts`) demonstrates the per-module scheduled job pattern: `OnApplicationBootstrap` / `OnModuleDestroy`, `setTimeout` + `setInterval`, `running` guard, and `NODE_ENV === 'test' || *_JOBS_ENABLED === 'false'`.
  - `ProjectIssueView.tsx` has the `•••` More actions menu (Clone, Move, Convert, Delete).
  - `cloneTask` and `nextProjectIssueKeyTx` / `ISSUE_CREATE_TX` exist in `prisma-task.repository.ts`.
  - `task_links` supports `"relates to"` links (`relates_to` in `master_lookup`).
- **What is missing:**
  - No `task_recurrences` or `task_recurrence_runs` tables.
  - No recurrence schedule calculation, use case, job (`TaskRecurrenceJob`), or `TASK_RECURRING_JOBS_ENABLED` env flag.
  - No "Repeat…" dialog in `ProjectIssueView`, no "Recurring" section in issue view, and no "Recurring work" list in `ProjectWorkspaceNav` Settings.

### 1.3 Email notifications & preferences (Item 22)
- **What exists:**
  - `SmtpMailAdapter` (`apps/api/src/modules/auth/infrastructure/mail/smtp-mail.adapter.ts`) and `InMemoryMailAdapter` (`in-memory-mail.adapter.ts`) implement `MailPort` using `nodemailer`.
  - `ExpenseNotifierService` (`apps/api/src/modules/expense/application/services/expense-notifier.service.ts`) shows the existing `nodemailer` transporter pattern using `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`.
  - `NotificationsModule` (`CreateNotificationUseCase`) creates rows in `notifications`, emits `notification:received` via `EventsService`, and sends desktop push via `PushService`.
  - Tasks already call `CreateNotificationUseCase` on create/assign, comment/@mention, status change, reopen, and watchers (`create-task.use-case.ts`, `update-task.use-case.ts`, `create-task-comment.use-case.ts`, `reopen-task.use-case.ts`, `moveTaskToProject`, etc.).
  - `PreferencesModule` (`apps/api/src/modules/preferences/preferences.module.ts`) currently only handles `PATCH /me/theme`.
- **What is missing:**
  - No `notification_preferences` (or delivery mode) table, and `CreateNotificationUseCase` does not filter out disabled in-app preferences.
  - No `email_outbox` table, no `EmailOutboxJob`, no `TASK_EMAIL_JOBS_ENABLED` or `EMAIL_REDIRECT_TO` safety flags.
  - No 2-minute event grouping per recipient + issue, no daily due-date/overdue digest job, and no `/settings/notifications` page in the web app.

---

## 2. Database Changes (dbmate migration)

Single additive migration: `database/migrations/<ts>_phase5b_custom_fields_recurrence_email.sql` (with full `-- migrate:down`).

### 2.1 Custom fields
1. `project_custom_fields`:
   - `field_id SERIAL PRIMARY KEY`
   - `project_id INT NOT NULL REFERENCES projects(project_id)`
   - `name VARCHAR(100) NOT NULL`
   - `field_type VARCHAR(20) NOT NULL CHECK (field_type IN ('short_text','paragraph','number','date','single_select','multi_select','user'))`
   - `description VARCHAR(500) NULL`
   - `is_required BOOLEAN NOT NULL DEFAULT false`
   - `position INT NOT NULL DEFAULT 0`
   - `is_archived BOOLEAN NOT NULL DEFAULT false`
   - `created_by INT NULL REFERENCES employees(emp_id)`
   - `updated_by INT NULL REFERENCES employees(emp_id)`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()`
   - `updated_at TIMESTAMPTZ NULL`
   - `deleted_at TIMESTAMPTZ NULL`
   - `deleted_by INT NULL REFERENCES employees(emp_id)`
   - Unique index: `uq_project_custom_fields_project_name` on `(project_id, lower(name)) WHERE deleted_at IS NULL`
   - Index: `ix_project_custom_fields_project_pos` on `(project_id, position) WHERE deleted_at IS NULL`

2. `project_custom_field_options`:
   - `option_id SERIAL PRIMARY KEY`
   - `field_id INT NOT NULL REFERENCES project_custom_fields(field_id) ON DELETE CASCADE`
   - `label VARCHAR(120) NOT NULL`
   - `color VARCHAR(20) NULL`
   - `position INT NOT NULL DEFAULT 0`
   - `is_archived BOOLEAN NOT NULL DEFAULT false`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()`
   - `deleted_at TIMESTAMPTZ NULL`
   - Unique index: `uq_custom_field_options_label` on `(field_id, lower(label)) WHERE deleted_at IS NULL`

3. `task_custom_field_values`:
   - `value_id BIGSERIAL PRIMARY KEY`
   - `task_id INT NOT NULL REFERENCES tasks(task_id) ON DELETE CASCADE`
   - `field_id INT NOT NULL REFERENCES project_custom_fields(field_id) ON DELETE CASCADE`
   - `value_type VARCHAR(20) NOT NULL CHECK (value_type IN ('short_text','paragraph','number','date','single_select','multi_select','user'))`
   - `text_value TEXT NULL`
   - `number_value NUMERIC(18,4) NULL`
   - `date_value DATE NULL`
   - `option_id INT NULL REFERENCES project_custom_field_options(option_id)`
   - `employee_id INT NULL REFERENCES employees(emp_id)`
   - `created_by INT NULL REFERENCES employees(emp_id)`
   - `updated_by INT NULL REFERENCES employees(emp_id)`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()`
   - `updated_at TIMESTAMPTZ NULL`
   - `deleted_at TIMESTAMPTZ NULL`
   - `deleted_by INT NULL REFERENCES employees(emp_id)`
   - `CHECK` constraint (`chk_task_cfv_type_columns`) ensuring only the column(s) matching `value_type` are populated:
     - `short_text` / `paragraph` → `text_value IS NOT NULL` and `number_value IS NULL AND date_value IS NULL AND option_id IS NULL AND employee_id IS NULL`
     - `number` → `number_value IS NOT NULL` and others NULL
     - `date` → `date_value IS NOT NULL` and others NULL
     - `single_select` / `multi_select` → `option_id IS NOT NULL` and others NULL
     - `user` → `employee_id IS NOT NULL` and others NULL
   - Unique partial indexes:
     - `uq_task_cfv_single` on `(task_id, field_id) WHERE deleted_at IS NULL AND value_type <> 'multi_select'`
     - `uq_task_cfv_multi` on `(task_id, field_id, option_id) WHERE deleted_at IS NULL AND value_type = 'multi_select'`
   - Indexes: `ix_task_cfv_field_id` on `(field_id) WHERE deleted_at IS NULL`, `ix_task_cfv_task_id` on `(task_id) WHERE deleted_at IS NULL`.

### 2.2 Recurring tasks
1. `task_recurrences`:
   - `recurrence_id SERIAL PRIMARY KEY`
   - `project_id INT NOT NULL REFERENCES projects(project_id)`
   - `template_task_id INT NOT NULL REFERENCES tasks(task_id)`
   - `frequency VARCHAR(20) NOT NULL CHECK (frequency IN ('daily','weekly','monthly'))`
   - `interval_count INT NOT NULL DEFAULT 1 CHECK (interval_count >= 1 AND interval_count <= 365)`
   - `days_of_week SMALLINT[] NULL` (0=Sun..6=Sat for `weekly`)
   - `day_of_month SMALLINT NULL CHECK (day_of_month IS NULL OR (day_of_month >= 1 AND day_of_month <= 31))`
   - `is_last_day_of_month BOOLEAN NOT NULL DEFAULT false`
   - `start_date DATE NOT NULL`
   - `end_type VARCHAR(20) NOT NULL CHECK (end_type IN ('never','on_date','after_count'))`
   - `end_date DATE NULL`
   - `max_occurrences INT NULL CHECK (max_occurrences IS NULL OR max_occurrences >= 1)`
   - `occurrences_created INT NOT NULL DEFAULT 0`
   - `due_offset_days INT NOT NULL DEFAULT 0 CHECK (due_offset_days >= 0 AND due_offset_days <= 365)`
   - `next_run_date DATE NULL`
   - `status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','completed'))`
   - `pause_reason VARCHAR(300) NULL`
   - `last_error VARCHAR(500) NULL`
   - `last_run_at TIMESTAMPTZ NULL`
   - `created_by INT NOT NULL REFERENCES employees(emp_id)`
   - `updated_by INT NULL REFERENCES employees(emp_id)`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()`
   - `updated_at TIMESTAMPTZ NULL`
   - `deleted_at TIMESTAMPTZ NULL`
   - `deleted_by INT NULL REFERENCES employees(emp_id)`
   - Unique partial index: `uq_task_recurrences_template` on `(template_task_id) WHERE deleted_at IS NULL`
   - Index: `ix_task_recurrences_due` on `(status, next_run_date) WHERE deleted_at IS NULL AND status = 'active'`

2. `task_recurrence_runs`:
   - `run_id BIGSERIAL PRIMARY KEY`
   - `recurrence_id INT NOT NULL REFERENCES task_recurrences(recurrence_id) ON DELETE CASCADE`
   - `occurrence_date DATE NOT NULL`
   - `created_task_id INT NULL REFERENCES tasks(task_id)`
   - `status VARCHAR(20) NOT NULL DEFAULT 'created' CHECK (status IN ('created','skipped','failed'))`
   - `note VARCHAR(500) NULL`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()`
   - Unique constraint: `uq_task_recurrence_runs_occ` on `(recurrence_id, occurrence_date)`

### 2.3 Email notifications & preferences
1. `notification_preferences`:
   - `pref_id SERIAL PRIMARY KEY`
   - `employee_id INT NOT NULL REFERENCES employees(emp_id) ON DELETE CASCADE`
   - `event_key VARCHAR(40) NOT NULL CHECK (event_key IN ('issue_assigned','issue_mentioned','issue_commented','issue_status_changed','issue_moved','issue_due_digest'))`
   - `channel VARCHAR(20) NOT NULL CHECK (channel IN ('in_app','email'))`
   - `enabled BOOLEAN NOT NULL`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()`
   - Unique constraint: `uq_notification_prefs_emp_event_channel` on `(employee_id, event_key, channel)`

2. `employees.email_digest_mode`:
   - Additive column on `employees`: `email_digest_mode VARCHAR(20) NOT NULL DEFAULT 'instant'` with `CHECK (email_digest_mode IN ('instant','daily_digest','never')) NOT VALID` (following golden rules for existing tables).

3. `email_outbox`:
   - `outbox_id BIGSERIAL PRIMARY KEY`
   - `recipient_id INT NOT NULL REFERENCES employees(emp_id)`
   - `recipient_email VARCHAR(255) NOT NULL`
   - `event_key VARCHAR(40) NOT NULL`
   - `task_id INT NULL REFERENCES tasks(task_id) ON DELETE SET NULL`
   - `task_code VARCHAR(30) NULL`
   - `task_title VARCHAR(300) NULL`
   - `actor_id INT NULL REFERENCES employees(emp_id)`
   - `actor_name VARCHAR(150) NULL`
   - `summary_line TEXT NOT NULL`
   - `comment_body TEXT NULL`
   - `dedupe_key VARCHAR(120) NULL`
   - `status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','sent','failed'))`
   - `attempts INT NOT NULL DEFAULT 0`
   - `next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()`
   - `send_after TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()` (set to `now + 2 minutes` for instant grouping, or next `09:00 IST` for `daily_digest`)
   - `claimed_at TIMESTAMPTZ NULL` (set when claimed into `'processing'`; rows stuck in `'processing'` for > 10 minutes are reclaimed back to `'pending'`)
   - `sent_at TIMESTAMPTZ NULL`
   - `last_error TEXT NULL`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()`
   - Index: `ix_email_outbox_pending` on `(send_after, next_attempt_at) WHERE status = 'pending'` (retrying rows stay `'pending'`; `'failed'` is final after 3 attempts)
   - Index: `ix_email_outbox_processing` on `(claimed_at) WHERE status = 'processing'`
   - Unique partial index for due-date digest deduplication: `uq_email_outbox_dedupe` on `(recipient_id, dedupe_key) WHERE dedupe_key IS NOT NULL`

---

## 3. API Endpoints & Permission Rules

### 3.1 Custom fields
- `GET /api/v1/projects/:id/custom-fields` — Project member, PM, or Admin (`access.assertMember`). Query `?includeArchived=true`. Returns fields with options and `used_count`.
- `POST /api/v1/projects/:id/custom-fields` — PM or Admin (`access.assertCanManageProject`). Validates unique name (case-insensitive), type, options for select types.
- `PATCH /api/v1/projects/:id/custom-fields/:fieldId` — PM or Admin. Update name, description, required, `is_archived`, or options (add, rename, reorder, archive).
- `PATCH /api/v1/projects/:id/custom-fields/reorder` — PM or Admin. Reorder field positions.
- `DELETE /api/v1/projects/:id/custom-fields/:fieldId` — PM or Admin. Soft-deletes field; returns `409 Conflict` if any non-deleted task has a value for it.
- `GET /api/v1/tasks/:id/custom-fields` — Anyone who can view the issue. Returns project's active fields (plus any archived field that has an existing value on this task) merged with current values.
- `PUT /api/v1/tasks/:id/custom-fields` — Same edit permission as other issue fields (`canEditIssueCollaborationFields`: Admin, PM, assignee, lead, QA; blocked with `400` if `stage === 'completed'`). Validates each field's type, active options, and project membership (for `user` type). **Requiredness rules:**
  - Enforced only when a person creates an issue (Create Issue form and Quick Create) and when someone tries to clear a required field's value.
  - Not retroactive: editing any other field (or other custom fields) of an older issue whose required field is empty still succeeds.
  - System creations skip the required check: Clone, Convert, the recurring job, and Move copy whatever values exist.
  Writes `activity_logs` entry (old value → new value) for every changed field.
- **Create task (`POST /api/v1/projects/:id/tasks` & `POST /api/v1/tasks`):** accepts optional `custom_fields` map; validates all required custom fields of the project are provided and valid when created by a user.
- **Search (`GET /api/v1/issues` / `POST /api/v1/issues/search` & sprint/backlog):** supports `cf` filter map (`cf[fieldId]` for select/user/text, `cf_from[fieldId]`/`cf_to[fieldId]` for number/date) using parameterized `EXISTS (SELECT 1 FROM task_custom_field_values ...)` clauses. Multi-select filters match **any of** the chosen options.

### 3.2 Clone & Move behavior for Custom Fields and Recurring Rules
- **Clone (`cloneTask`):** copies all non-deleted `task_custom_field_values` from the source task to the cloned task (within the same project), skipping the required-field check.
- **Move (`moveTaskToProject` & `move-preview`):**
  - `GET /api/v1/tasks/:id/move-preview?targetProjectId=` returns `cleared_custom_fields: Array<{ field_id: number; name: string; display_value: string }>` listing every custom field value on the task (and sub-tasks) that will be cleared, and `has_recurring_rule: boolean` (UI shows `"Recurring rule moves with this issue"` when true).
  - `POST /api/v1/tasks/:id/move-project` soft-deletes (`deleted_at`, `deleted_by`) all `task_custom_field_values` for the moved task(s) because custom fields belong to the source project, and records the cleared fields in `activity_logs`. If the moved task is a template for a `task_recurrences` rule, it updates `task_recurrences.project_id` to `targetProjectId` in the same transaction and logs it in `activity_logs`.

### 3.3 Recurring tasks
- `GET /api/v1/projects/:id/recurrences` — Project member, PM, or Admin. Lists all recurrence rules in the project with template key/title, frequency summary, next run date, status, owner.
- `GET /api/v1/tasks/:id/recurrence` — Anyone who can view the issue. Returns the recurrence rule for this template task (if any) + next 3 computed dates.
- `POST /api/v1/tasks/:id/recurrence` — PM or Admin (`access.assertCanManageProject`). Creates rule for template task (cannot be a sub-task or deleted).
- `PATCH /api/v1/tasks/:id/recurrence` — PM or Admin. Updates rule fields or status (`active` / `paused`).
- `DELETE /api/v1/tasks/:id/recurrence` — PM or Admin. Soft-deletes the rule.

### 3.4 Email notifications & Preferences
- `GET /api/v1/me/notifications/preferences` — Authenticated user. Returns `email_digest_mode` and all 6 event rows with `in_app` and `email` booleans (applying defaults when no DB row exists: `email` on for `issue_assigned` and `issue_mentioned`, off for others; `in_app` on for all).
- `PUT /api/v1/me/notifications/preferences` — Authenticated user. Upserts preferences and `employees.email_digest_mode`.

---

## 4. Background Jobs, Duplicate/Flood Protection & Email Safety

### 4.1 `TaskRecurrenceJob`
- **Env flag:** `TASK_RECURRING_JOBS_ENABLED` (default `true` in `.env.example` with comment `# QA keeps this false`, set to `false` in `.env.test`; also skipped when `NODE_ENV === 'test'`).
- **Schedule:** runs every 15 minutes (`setTimeout` 30s after boot, then `setInterval` 15 min). Delegates to `ProcessTaskRecurrencesUseCase.execute(now = new Date())` so tests can invoke it directly with any fixed `now`.
- **Duplicate & flood protection:**
  - Calendar dates are computed in `Asia/Kolkata` (`YYYY-MM-DD`).
  - If `next_run_date <= todayIST`:
    - Compute all scheduled occurrence dates between `next_run_date` and `todayIST` inclusive.
    - **No flood:** if multiple occurrences were missed while the server was down, pick **only the latest missed occurrence date** (`latestDueDate`), and advance `next_run_date` to the next scheduled date *after* `todayIST` (or mark `completed` if `end_date` / `max_occurrences` reached).
    - **No duplicates:** insert into `task_recurrence_runs (recurrence_id, occurrence_date, ...)` guarded by `UNIQUE (recurrence_id, occurrence_date)` (`ON CONFLICT DO NOTHING`). Only if the insert succeeds does it create the issue inside a transaction (`ISSUE_CREATE_TX`), copying template fields (summary, description, type, priority, assignees, labels, components, custom fields, allocated_minutes), setting stage `'assigned'`, `sprint_id: null`, assigning next project key, linking `"relates to"` to the template, and writing `"Created from recurring rule"` in `activity_logs`.
  - **Pause / fallback rules:**
    - If project is `delivered` / `cancelled` / deleted, or template task is deleted → skip and set `status = 'paused'` with `pause_reason`.
    - If no template assignee is still an active project member → assign the project PM instead and record that fallback in `activity_logs` (does not pause).
  - Each rule runs in its own try/catch so one failing rule logs `last_error` and never blocks others.

### 4.2 `EmailOutboxJob` & `TaskDueDigestJob`
- **Env flags:**
  - `TASK_EMAIL_JOBS_ENABLED=false` (defaults to `false` in `.env.example` and `.env.test`; off when `NODE_ENV === 'test'`).
  - `EMAIL_REDIRECT_TO=` (optional; when set, all outgoing emails are sent to this single address instead of the real recipient, with a banner at the top of the email showing `Intended recipient: <real_email>`).
- **2-minute grouping & retry:**
  - When a task event occurs (assigned, mentioned, commented, status changed, moved), `TaskEmailOutboxService.enqueue(...)` checks each recipient (excluding `actorId`), loads their preferences:
    - **In-app preference scoping:** Do NOT filter inside `CreateNotificationUseCase` for all modules (Leave, Expense, etc. use it unchanged). Only apply the in-app preference check when an explicit `event_key` (one of the 6 issue events) is passed by task code; all other notifications remain unfiltered.
    - If `email` preference is enabled and `email_digest_mode !== 'never'`, inserts a row into `email_outbox` inside the same transaction, with `send_after = now + 2 minutes` (or next `09:00 IST` if `daily_digest`).
  - `EmailOutboxJob` runs every 60 seconds:
    - First reclaims any rows stuck in `'processing'` for more than 10 minutes back to `'pending'`.
    - Claims rows atomically before sending using:
      `UPDATE email_outbox SET status = 'processing', claimed_at = clock_timestamp() WHERE outbox_id IN (SELECT outbox_id FROM email_outbox WHERE status = 'pending' AND send_after <= clock_timestamp() AND next_attempt_at <= clock_timestamp() ORDER BY send_after ASC, outbox_id ASC FOR UPDATE SKIP LOCKED LIMIT n) RETURNING ...`
    - Groups claimed rows by `(recipient_id, task_id)` (for instant) or `(recipient_id, 'daily_digest')` (for digest), renders Jira-style HTML + plain-text email (`[KEY] Summary`, what changed, who changed it, latest comment, CTA button `${APP_URL}/issues/${key}`, footer link `${APP_URL}/settings/notifications`), and sends via `TaskMailPort` (`SmtpTaskMailAdapter` reusing `nodemailer` / `InMemoryTaskMailAdapter` in tests).
    - On success: sets `status = 'sent'`, `sent_at = clock_timestamp()`.
    - On failure: while `attempts < 3`, keeps `status = 'pending'` with `attempts = attempts + 1` and `next_attempt_at` updated (1m, 5m, 15m backoff). After 3 attempts, sets `status = 'failed'` (final) with `last_error`.
- **Due-date / overdue daily digest:**
  - `TaskDueDigestJob` (gated by `TASK_EMAIL_JOBS_ENABLED`, runs hourly and checks if `>= 09:00 IST` for today): for each active employee with `email_digest_mode !== 'never'`, finds their non-completed tasks due tomorrow or overdue, and enqueues at most one `issue_due_digest` outbox row per employee per day (`dedupe_key = 'due_digest:' + todayIST`).

---

## 5. UI Components

- **Custom fields:**
  - `ProjectCustomFieldsView.tsx` (in `ProjectWorkspaceNav` Settings group as `"Fields"` with `SlidersHorizontal` icon, visible to PM & Admin).
  - `CustomFieldInputs.tsx` (shared Jira-style inline-edit & form inputs using `SearchSelect` with bordered `buttonClassName` for select/user fields).
  - `ProjectIssueView.tsx`: custom fields rendered in the Details panel below built-in fields ("None" when empty).
  - `CreateProjectTaskModal.tsx` / `TaskFormModal.tsx`: required custom fields shown directly; optional fields under `"More fields"` toggle. In Backlog `QuickCreateInline`, if the project has required custom fields, submitting opens `CreateProjectTaskModal` pre-filled with the typed title.
  - `ProjectSprintBoard.tsx` & `IssuesPage.tsx`: `"More filters"` popover for custom fields, synced to URL query params; multi-select filter UI explicitly notes `"Matches any of the selected options"`.
  - `CloneMoveConvertModals.tsx`: `MoveIssueModal` displays the list of custom fields that will be cleared and `"Recurring rule moves with this issue"` when applicable.
- **Recurring tasks:**
  - `RepeatTaskModal.tsx`: opened from `ProjectIssueView.tsx` `•••` menu (`"Repeat…"`), with frequency, interval, weekdays / month-day / last-day, start/end, due offset, plain-language summary, and next 3 dates preview.
  - `ProjectIssueView.tsx`: `"Recurring"` section showing rule summary, next date, and Pause / Resume / Edit / Delete actions (PM & Admin).
  - `ProjectRecurringWorkView.tsx`: `"Recurring work"` page in `ProjectWorkspaceNav` Settings group.
- **Email notifications & preferences:**
  - `NotificationSettingsPage.tsx` at route `/settings/notifications`, linked from the user menu in `AppLayout.tsx` (next to `ThemeMenu`).
  - Jira-style table: 6 event rows × (In-app toggle, Email toggle) + `"Email me: instantly / as a daily digest / never"` selector (`SearchSelect` with bordered `buttonClassName`).

---

## 6. Verification & Tests

- `tsc --noEmit` for `apps/api` and `apps/web`.
- `pnpm arch:check` (must remain `<= 71` violations).
- **API unit tests:**
  - custom field validation (each type, required on user create & clear, non-retroactive edit of other fields on older issue, skipped on Clone/Convert/recurring/Move, archived option, wrong type);
  - Clone copies and Move clears custom fields; Move updates `task_recurrences.project_id` and logs it;
  - recurrence dates (daily / weekly / monthly / last day of month / "every N" / end after N / end date), missed-run rule, duplicate protection, and PM fallback when no active assignee;
  - notification recipient/preference filtering (never actor, watchers, defaults, Leave/Expense notification still created when every issue preference is off);
  - email grouping within 2 minutes, `EMAIL_REDIRECT_TO`, retry states (`pending` while retrying, `failed` after 3 attempts), and two parallel `EmailOutboxJob` runs sending each email only once.
- **Web unit tests (`node:test`):** recurrence summary text & next 3 dates, custom field formatting & filter URL encoding.
- **API e2e tests (`pulse_test`):** custom fields CRUD/values/filters, recurrence creation + idempotent job execution + pause, outbox enqueue + in-memory mail delivery.
- **Existing suites:** projects, tasks, auth, notifications unit tests + `task-clone-move-convert.e2e-spec.ts`.
- **Playwright (`apps/web/e2e/jira-phase5b.spec.ts`):** headless run against test API (`3210`, `.env.test`) and web (`5181`) with screenshots saved to `apps/web/test-results/phase5b-shots/`.

---

## 7. Confirmed Decisions

1. **Daily digest timing:** `09:00 IST` for `"as a daily digest"` and the daily due-tomorrow/overdue summary.
2. **Quick Create with required custom fields:** `QuickCreateInline` opens `CreateProjectTaskModal` pre-filled with the typed title when the project has required custom fields.
3. **Recurring rule with no active assignees:** Do not pause; assign the project PM and record the fallback in `activity_logs`.
