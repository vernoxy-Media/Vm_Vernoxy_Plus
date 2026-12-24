# Phase 5B report: Custom fields, Recurring tasks, and Email notifications (Jira parity)

Branch: `feature/jira-parity-phase-5b`, based on `origin/develop` (`86e7b3e`). Not pushed and not merged.

---

## 1. Features delivered

| # | Feature | Commits | Summary |
|---|---|---|---|
| 17 | Custom fields | `a0e2f99` (API), `a3836d6` (Web) | Per-project custom fields (`short_text`, `paragraph`, `number`, `date`, `single_select`, `multi_select`, `user`) with options (add, rename, reorder, archive), field reorder/archive/delete guard (`409` when issues have values), `"Fields"` page in `ProjectWorkspaceNav` Settings (PM/Admin), inline-edit in `ProjectIssueView` Details (`"None"` when empty) with `activity_logs` history, `CreateProjectTaskModal` / `TaskFormModal` (required fields shown directly, optional under `"More fields"`, Quick Create opens full modal pre-filled when required fields exist), non-retroactive requiredness, `"More filters"` popover on `ProjectSprintBoard` & `IssuesPage` (URL-synced `cf` param; multi-select matches any of selected options), Clone copies values, Move preview lists cleared fields & Move soft-deletes them. |
| 20 | Recurring tasks | `51fe888` (API), `7412752` (Web) | `Repeat…` in `ProjectIssueView` `•••` menu, `RepeatTaskModal` (daily, weekly with weekday chips, monthly with day or last day of month, every N, start/end date or max occurrences, due offset, live summary + next 3 dates), `"Recurring"` section in issue view (Pause/Resume/Edit/Delete), `"Recurring work"` in `ProjectWorkspaceNav` Settings, `ProcessTaskRecurrencesUseCase` + `TaskRecurrenceJob` (every 15m, Asia/Kolkata dates, latest-missed-only anti-flood, `UNIQUE (recurrence_id, occurrence_date)` anti-duplicate, pauses on deleted template or delivered/cancelled project, PM fallback when no active assignee remains, `"relates_to"` link to template, Move updates `task_recurrences.project_id`). |
| 22 | Email notifications & preferences | `ddc614f` (API), `0b19923` (Web) | `notification_preferences` + `employees.email_digest_mode` (`instant` / `daily_digest` / `never`), `/settings/notifications` page linked from `UserMenu`, scoped in-app preference filtering (via explicit `event_key` so Leave/Expense notifications are unaffected), `email_outbox` written in the same transaction for assigned, mentioned, commented, status changed, and moved events (actor excluded), `ProcessEmailOutboxUseCase` + `EmailOutboxJob` (atomic `FOR UPDATE SKIP LOCKED` claim, 10m stuck-processing reclaim, 2-minute grouping per recipient+issue, retry keeping `'pending'` up to 3 attempts then `'failed'`), `TaskDueDigestJob` (09:00 IST daily due-tomorrow/overdue summary), Jira-style HTML+text emails with `EMAIL_REDIRECT_TO` safety redirect. |

---

## 2. Database changes & how they were applied

Migration: `database/migrations/20261224102004_phase5b_custom_fields_recurrence_email.sql` (commit `52a3b92`).

- **Custom fields:** `project_custom_fields`, `project_custom_field_options`, `task_custom_field_values` (with `chk_task_cfv_type_columns` `CHECK` constraint enforcing typed value columns per `value_type`, partial unique indexes `uq_task_cfv_single` / `uq_task_cfv_multi`, and `fn_prevent_hard_delete` / `fn_prevent_truncate` / `fn_handle_update_audit` triggers).
- **Recurring tasks:** `task_recurrences` (`uq_task_recurrences_template`, `ix_task_recurrences_due`, audit/delete triggers) and `task_recurrence_runs` (`UNIQUE (recurrence_id, occurrence_date)`).
- **Email notifications & preferences:** `notification_preferences` (`UNIQUE (employee_id, event_key, channel)`), additive `employees.email_digest_mode` (`DEFAULT 'instant'`, `CHECK ... NOT VALID`), and `email_outbox` (`ix_email_outbox_pending` on `(send_after, next_attempt_at) WHERE status = 'pending'`, `ix_email_outbox_processing` on `(claimed_at) WHERE status = 'processing'`, `uq_email_outbox_dedupe`).
- **Applied:**
  1. Applied on `pulse_test` (`.env.test`), rolled back (`down`), and re-applied (`up`) cleanly.
  2. Applied on DEV (`.env`, host `ep-morning-tree`).
  3. Never applied on QA.
- `apps/api/prisma/schema.prisma` edited by hand and regenerated via `prisma generate` (no raw `prisma db pull`).

---

## 3. Environment flags & defaults

Added to `.env.example` (and `.env.test`):
- `TASK_RECURRING_JOBS_ENABLED=true` in `.env.example` (commented that QA keeps it `false`), `false` in `.env.test` (and always off when `NODE_ENV=test`).
- `TASK_EMAIL_JOBS_ENABLED=false` in `.env.example` and `.env.test` (defaults to off; job only starts when explicitly `'true'` and `NODE_ENV !== 'test'`).
- `EMAIL_REDIRECT_TO=` in `.env.example` (when set, redirects all task notification emails to that single address with the intended recipient shown at the top).

---

## 4. Endpoints & permission rules

- **Custom fields:**
  - `GET /api/v1/projects/:projectId/custom-fields` — Project member, PM, or Admin.
  - `POST /api/v1/projects/:projectId/custom-fields`, `PATCH .../reorder`, `PATCH .../:fieldId`, `DELETE .../:fieldId` — PM or Admin (`403` otherwise; `409` on delete if issues have values).
  - `GET /api/v1/tasks/:id/custom-fields` — Issue viewer.
  - `PUT /api/v1/tasks/:id/custom-fields` — `canEditIssueCollaborationFields` (Admin, PM, assignee, lead, QA; `409` when `completed`).
- **Recurring tasks:**
  - `GET /api/v1/projects/:projectId/recurrences` — Project member, PM, or Admin.
  - `GET /api/v1/tasks/:id/recurrence` — Issue viewer.
  - `POST /api/v1/tasks/:id/recurrence`, `PATCH /api/v1/tasks/:id/recurrence`, `DELETE /api/v1/tasks/:id/recurrence` — PM or Admin.
- **Notification preferences:**
  - `GET /api/v1/me/notifications/preferences` & `PUT /api/v1/me/notifications/preferences` — Authenticated user (own preferences).

---

## 5. Verification & test results

- **TypeScript (`tsc --noEmit`):**
  - `apps/api`: passed (0 errors)
  - `apps/web`: passed (0 errors)
- **Architecture (`pnpm arch:check`):** **71** violations (0 new violations; baseline unchanged).
- **API unit tests (`projects`, `tasks`, `auth`, `notifications`):** **64 suites, 340 tests passed, 0 failed, 0 skipped** (includes `custom-field-rules.spec.ts`, `custom-fields.use-cases.spec.ts`, `recurrence-schedule.spec.ts`, `task-recurrence.use-cases.spec.ts`, `email-outbox.spec.ts`).
- **Web unit tests (`pnpm --filter @vernoxy-pulse/web test`, `node:test`):** **69 suites, 192 tests passed, 0 failed, 0 skipped** (includes `custom-fields.spec.ts` and `recurrence-preview.spec.ts`).
- **API E2E tests (`jest --config test/jest-e2e.json --runInBand` on `pulse_test`):** **2 suites, 6 tests passed, 0 failed, 0 skipped**:
  - `test/jira-phase5b.e2e-spec.ts`: passed (3/3)
  - `test/task-clone-move-convert.e2e-spec.ts`: passed (3/3)
- **Playwright E2E (`apps/web/e2e/jira-phase5b.spec.ts` headless against `localhost:5181` + `127.0.0.1:3210` on `pulse_test`):**
  ```
  Running 1 test using 1 worker
    ok 1 [chromium] › e2e\jira-phase5b.spec.ts:155:1 › Phase 5B: Custom fields, Recurring tasks, and Notification preferences (30.7s)

    1 passed (31.4s)
  ```
  Screenshots saved to `apps/web/test-results/phase5b-shots/`:
  `01-custom-fields-settings.png`, `02-issue-custom-fields.png`, `03-repeat-modal.png`, `04-recurring-work.png`, `05-notification-settings.png`.

---

## 6. Known gaps & notes

- `TaskRecurrenceJob` and `EmailOutboxJob` / `TaskDueDigestJob` are gated off in `NODE_ENV=test`; `TASK_EMAIL_JOBS_ENABLED` defaults to `false` everywhere so no real emails are sent unless explicitly enabled.
- Unrelated working-tree changes in `apps/web/src/features/messenger/*` and untracked prompt docs in `docs/` were left untouched and uncommitted.
- `@vernoxy-pulse/api-client` was not regenerated; all new endpoints are called via `customFetch`.
