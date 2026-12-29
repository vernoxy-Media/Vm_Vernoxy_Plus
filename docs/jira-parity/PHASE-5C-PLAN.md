# Phase 5C Plan: Project Automation Rules (Jira Parity — Item 16)

**Status:** Awaiting approval (Step 1 — Plan only, no code written yet).  
**Base branch:** `origin/develop` → feature branch `feature/jira-parity-phase-5c` (to be checked out on approval).

---

## 1. Current State & Integration Points

- **Task status flow:** `MoveTaskStageUseCase` (`apps/api/src/modules/tasks/application/use-cases/move-task-stage.use-case.ts`) enforces `canTransitionStage`, QA step (`in_qa` requires `qa_assignee_id`), approval rules (`requested → completed` / `requested → in_progress` requires Admin, PM, or non-assignee reporter), hold reason, timer stop, and `completed_by`.
- **Task history & comments:**
  - History is stored in `activity_logs` (`entity_type = 'TASK'`, `entity_id = task_id`, `performed_by` is already `Int?`, `details` is `Json?`).
  - Comments are stored in `task_comments`, where `author_emp_id` is currently `Int` (NOT NULL).
- **Notifications & email outbox (Phase 5B):**
  - `CreateNotificationUseCase` (`apps/api/src/modules/notifications/public-api.ts`) supports `event_key` preference filtering.
  - `TaskEmailOutboxService` (`apps/api/src/modules/tasks/application/services/task-email-outbox.service.ts`) writes to `email_outbox` in-transaction and respects `notification_preferences`, `employees.email_digest_mode`, `EMAIL_REDIRECT_TO`, and `TASK_EMAIL_JOBS_ENABLED`.
- **Jobs infrastructure:** `ForgottenTimerJob`, `TaskRecurrenceJob`, `EmailOutboxJob`, and `TaskDueDigestJob` live in `apps/api/src/modules/tasks/infrastructure/jobs/` and are registered in `TasksModule`.
- **Issue search criteria (Phase 3):** `normalizeIssueSearchCriteria` and `IssueSearchRepositoryPort` (`apps/api/src/modules/tasks/application/use-cases/issue-search.use-cases.ts`) power the Issues page and saved filters.
- **Project sidebar & issue menu:** `ProjectWorkspaceNav` in `ProjectDetailsDrawer.tsx` has Settings items `Fields` (`custom-fields`) and `Recurring work` (`recurring`). `ProjectIssueView.tsx` has the `•••` menu and `TaskComments` + `history` tabs.

---

## 2. Data Model (`database/migrations/<ts>_phase5c_automation_rules.sql`)

Single dbmate migration with full `-- migrate:down`. All new tables use soft delete (`deleted_at`, `deleted_by`) where appropriate, foreign keys, and `fn_prevent_hard_delete` / `fn_prevent_truncate` / `fn_handle_update_audit` triggers matching existing tables.

### 2.1 New Tables

1. **`automation_rules`**
   - `rule_id` `SERIAL PRIMARY KEY`
   - `project_id` `INTEGER NOT NULL REFERENCES projects(project_id)`
   - `name` `VARCHAR(150) NOT NULL`
   - `description` `VARCHAR(500)`
   - `is_enabled` `BOOLEAN NOT NULL DEFAULT true`
   - `disabled_reason` `VARCHAR(50)` (e.g. `'throttled'`, `NULL` otherwise)
   - `owner_emp_id` `INTEGER NOT NULL REFERENCES employees(emp_id)`
   - `trigger_type` `VARCHAR(40) NOT NULL` (`issue_created`, `status_changed`, `field_changed`, `all_subtasks_done`, `scheduled`, `manual`) — denormalized for indexed lookup
   - `definition` `JSONB NOT NULL` (validated trigger config, `conditions[]`, `actions[]`)
   - `allow_other_rules` `BOOLEAN NOT NULL DEFAULT false`
   - `notify_owner_on_error` `BOOLEAN NOT NULL DEFAULT true`
   - `next_run_at` `TIMESTAMPTZ` (computed for `scheduled` rules, UTC timestamp of next IST run)
   - `last_run_at` `TIMESTAMPTZ`
   - `last_run_status` `VARCHAR(30)` (`SUCCESS`, `NO_ACTIONS`, `SOME_ERRORS`, `FAILED`, `LOOP_STOPPED`, `THROTTLED`)
   - `created_at`, `created_by`, `updated_at`, `updated_by`, `deleted_at`, `deleted_by`
   - Indexes:
     - `ix_automation_rules_project_trigger` on `(project_id, trigger_type) WHERE deleted_at IS NULL AND is_enabled = true`
     - `ix_automation_rules_scheduled_due` on `(next_run_at) WHERE deleted_at IS NULL AND is_enabled = true AND trigger_type = 'scheduled'`

2. **`automation_event_queue`**
   - `event_id` `BIGSERIAL PRIMARY KEY`
   - `project_id` `INTEGER NOT NULL REFERENCES projects(project_id)`
   - `task_id` `INTEGER REFERENCES tasks(task_id)`
   - `trigger_type` `VARCHAR(40) NOT NULL`
   - `initiator_emp_id` `INTEGER REFERENCES employees(emp_id)`
   - `payload` `JSONB NOT NULL DEFAULT '{}'` (e.g. `fromStage`, `toStage`, `changedFields`, `sourceRuleId`, `chainDepth`)
   - `source_rule_id` `INTEGER REFERENCES automation_rules(rule_id)` (`NULL` for human/system events)
   - `chain_depth` `INTEGER NOT NULL DEFAULT 0`
   - `status` `VARCHAR(20) NOT NULL DEFAULT 'pending'` (`pending`, `processing`, `completed`, `failed`)
   - `attempts` `INTEGER NOT NULL DEFAULT 0`
   - `next_attempt_at` `TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()`
   - `claimed_at` `TIMESTAMPTZ`
   - `last_error` `TEXT`
   - `created_at` `TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()`
   - Indexes:
     - `ix_automation_queue_pending` on `(next_attempt_at, event_id) WHERE status = 'pending'`
     - `ix_automation_queue_processing` on `(claimed_at) WHERE status = 'processing'`

3. **`automation_executions`**
   - `execution_id` `BIGSERIAL PRIMARY KEY`
   - `rule_id` `INTEGER NOT NULL REFERENCES automation_rules(rule_id)`
   - `project_id` `INTEGER NOT NULL REFERENCES projects(project_id)`
   - `event_id` `BIGINT REFERENCES automation_event_queue(event_id)` (`NULL` for scheduled/manual runs)
   - `trigger_type` `VARCHAR(40) NOT NULL`
   - `task_id` `INTEGER REFERENCES tasks(task_id)`
   - `issue_key` `VARCHAR(30)`
   - `initiator_emp_id` `INTEGER REFERENCES employees(emp_id)`
   - `status` `VARCHAR(20) NOT NULL` (`SUCCESS`, `NO_ACTIONS`, `SOME_ERRORS`, `FAILED`, `LOOP_STOPPED`, `THROTTLED`)
   - `error_message` `TEXT`
   - `started_at` `TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()`
   - `duration_ms` `INTEGER NOT NULL DEFAULT 0`
   - `chain_depth` `INTEGER NOT NULL DEFAULT 0`
   - Constraints & Indexes:
     - `uq_automation_exec_event_rule` `UNIQUE (event_id, rule_id)` (idempotency: PostgreSQL allows multiple `NULL` `event_id`s, guarantees 1 execution per `(event_id, rule_id)` for event-based triggers)
     - `ix_automation_exec_rule_started` on `(rule_id, started_at DESC)`
     - `ix_automation_exec_project_started` on `(project_id, started_at DESC)`
     - `ix_automation_exec_throttle` on `(rule_id, project_id, started_at)` (for 100 runs / 1 hour check)

4. **`automation_execution_actions`**
   - `action_exec_id` `BIGSERIAL PRIMARY KEY`
   - `execution_id` `BIGINT NOT NULL REFERENCES automation_executions(execution_id) ON DELETE CASCADE`
   - `action_index` `INTEGER NOT NULL`
   - `action_type` `VARCHAR(40) NOT NULL`
   - `status` `VARCHAR(20) NOT NULL` (`SUCCESS`, `FAILED`, `SKIPPED`)
   - `message` `TEXT`
   - `duration_ms` `INTEGER NOT NULL DEFAULT 0`
   - Index: `ix_automation_exec_actions_exec` on `(execution_id, action_index)`

### 2.2 Backward-Compatible Additive Changes to Existing Tables

- **`task_comments`:**
  - Alter `author_emp_id` to nullable (`ALTER TABLE task_comments ALTER COLUMN author_emp_id DROP NOT NULL`).
  - Add `author_type VARCHAR(20) NOT NULL DEFAULT 'employee'`, `author_label VARCHAR(150)`, `automation_rule_id INTEGER REFERENCES automation_rules(rule_id)`.
  - Add `CHECK (author_type = 'automation' OR author_emp_id IS NOT NULL) NOT VALID`.
- **`activity_logs`:**
  - `performed_by` is already `Int?`. Store `{ actor_type: 'automation', automation_rule_id, automation_rule_name }` in `details` (JSONB) when `performed_by IS NULL`, and map `actor_name` to `Automation (<rule_name>)` in `PrismaTaskRepository` when reading task history.

---

## 3. Rule JSON Shape (`definition` JSONB)

```jsonc
{
  "trigger": {
    "type": "status_changed", // issue_created | status_changed | field_changed | all_subtasks_done | scheduled | manual
    "config": {
      // status_changed:
      "fromStage": "in_progress", // optional
      "toStage": "requested",     // optional
      // field_changed:
      "fieldKey": "priority",     // assignee | priority | labels | sprint | due_date | story_points | issue_type | cf:<field_id>
      // scheduled:
      "frequency": "weekly",      // daily | weekly
      "daysOfWeek": [1],          // 0=Sun..6=Sat (IST), required when weekly
      "timeIst": "09:00",         // HH:mm in Asia/Kolkata
      "issueFilter": { ... },     // optional IssueSearchCriteria subset
      "runWithoutIssues": false
    }
  },
  "conditions": [
    {
      "type": "priority_is",      // issue_type_is | issue_type_is_not | status_is | status_is_not |
                                  // priority_is | priority_is_not | assignee_is | assignee_is_empty | assignee_is_not_empty |
                                  // label_contains | custom_field_equals | custom_field_is_empty |
                                  // initiator_is | initiator_is_not
      "config": {
        "value": "high",          // or values / fieldId / empId / labelId
        "fieldId": 12             // for custom_field_*
      }
    }
  ],
  "actions": [
    {
      "type": "assign_issue",     // transition_issue | assign_issue | add_label | remove_label |
                                  // set_field | add_comment | send_notification | create_subtask
      "config": {
        // transition_issue: { targetStage }
        // assign_issue: { mode: "specific" | "reporter" | "initiator" | "unassign", empId?: number }
        // add_label / remove_label: { labelId: number }
        // set_field: { fieldKey: "priority"|"due_date"|"story_points"|"cf:<id>", value: unknown, relativeDays?: number }
        // add_comment: { body: string }
        // send_notification: { channels: ("in_app"|"email")[], recipientMode: "assignee"|"reporter"|"watchers"|"specific", empId?: number, message: string }
        // create_subtask: { title: string, assigneeEmpId?: number | null }
      }
    }
  ]
}
```

### Smart Values (Domain Service — Pure, Safe, No Code Execution)
Supported tokens: `{{issue.key}}`, `{{issue.summary}}`, `{{issue.status}}`, `{{issue.assignee}}`, `{{issue.reporter}}`, `{{issue.priority}}`, `{{issue.dueDate}}`, `{{initiator}}`, `{{rule.name}}`, `{{now}}`.
- Unknown tokens (e.g. `{{foo.bar}}`) remain verbatim.
- Plain-text replacement; HTML-escaped in email/HTML renderers.

---

## 4. Event Flow & Safety Architecture

```
[Issue Mutation (Create / Stage Move / Update / Label / CF / Clone / Convert / Recurring)]
   │  (same DB transaction)
   ▼
INSERT INTO automation_event_queue (project_id, task_id, trigger_type, payload, source_rule_id, chain_depth)
   │
   ├──(TX Commit)──▶ Fire-and-forget: AutomationProcessorService.processEvent(eventId)
   │                    │
   │                    ▼
   │             Claim event (status = 'processing') & load enabled rules for (project_id, trigger_type)
   │                    │
   │                    ├─► Loop check: rule_id === source_rule_id -> skip
   │                    ├─► Chain check: source_rule_id != null && (!sourceRule.allow_other_rules -> skip; chain_depth >= 3 -> log LOOP_STOPPED)
   │                    ├─► Throttle check: >100 runs in 1h -> disable rule (reason='throttled'), log THROTTLED, notify owner
   │                    ├─► Idempotency: INSERT automation_executions (event_id, rule_id) ON CONFLICT DO NOTHING
   │                    ├─► Evaluate Conditions (0..n, AND) -> if false, update execution status = NO_ACTIONS
   │                    └─► Execute Actions (1..n in order) -> record automation_execution_actions -> update execution status
   │                        (SUCCESS | SOME_ERRORS | FAILED) + rule.last_run_at/status
   │
   └──(Backup / Retry)──▶ AutomationQueueJob (every 30s, only if AUTOMATION_JOBS_ENABLED === 'true' && NODE_ENV !== 'test')
                          Claims pending/stuck events with FOR UPDATE SKIP LOCKED; retries up to 3x with backoff, else 'failed'.
```

- **Scheduled rules:** `AutomationScheduledJob` runs every 1 minute (only when `AUTOMATION_JOBS_ENABLED === 'true' && NODE_ENV !== 'test'`). Claims due rules (`next_run_at <= now()`), runs against matching issues (via `IssueSearchRepositoryPort`) or once without issue if `runWithoutIssues`, advances `next_run_at` in IST (`Asia/Kolkata`).
- **Retention:** 90-day cleanup in `AutomationQueueJob` (or daily prune of `automation_executions` older than 90 days).
- **Resilience:** Missing/archived/deleted target status, label, user, or custom field logs `FAILED` with a clear message and sets a warning indicator on the rule in the list API/UI rather than crashing.

---

## 5. Planned Files

### Database & Prisma
- `database/migrations/<timestamp>_phase5c_automation_rules.sql`
- `apps/api/prisma/schema.prisma` (manual additive edits only)
- `.env.example` (add `AUTOMATION_JOBS_ENABLED=false`)

### API (`apps/api/src/modules/automation/` + minimal hooks in `tasks/`)
- `apps/api/src/modules/automation/domain/`:
  - `entities/automation-rule.entity.ts`
  - `services/smart-values.ts` (token rendering + HTML escaping)
  - `services/automation-validation.ts` (trigger/condition/action structural validation, loop/throttle rules)
  - `services/automation-schedule.ts` (IST next-run calculation for daily/weekly)
  - `services/condition-evaluator.ts` (pure condition matching)
  - `ports/automation.repository.port.ts` & `tokens.ts`
- `apps/api/src/modules/automation/application/`:
  - `use-cases/manage-automation-rules.use-cases.ts` (list, get, create, update, delete, toggle, duplicate, list audit logs, list manual rules for issue)
  - `use-cases/execute-automation.use-case.ts` (event processing, manual run, scheduled run, loop/throttle/idempotency, action execution via existing `MoveTaskStageUseCase`, `UpdateTaskUseCase`, `CreateTaskCommentUseCase`, `CreateNotificationUseCase`, `TaskEmailOutboxService`, etc.)
- `apps/api/src/modules/automation/infrastructure/`:
  - `repositories/prisma-automation.repository.ts`
  - `jobs/automation-queue.job.ts` & `jobs/automation-scheduled.job.ts`
- `apps/api/src/modules/automation/presentation/`:
  - `controllers/automation.controller.ts`
  - `dto/automation.dto.ts` (class-validator + Swagger)
- `apps/api/src/modules/automation/automation.module.ts` & `public-api.ts`
- **Minimal hooks in `tasks/`:**
  - `PrismaTaskRepository`, `PrismaCustomFieldRepository`, `PrismaTaskLabelRepository`, `MoveTaskStageUseCase`, `UpdateTaskUseCase`, `CreateTaskUseCase`, `CloneTaskUseCase`, `ConvertQuickTaskUseCase` — emit `automation_event_queue` rows in-transaction and trigger post-commit `AutomationEventPublisher`.
  - `MoveTaskStageUseCase` & `PrismaTaskCommentRepository` — optional `automationContext` for `Automation (rule name)` history & `Automation` comment author.

### Web (`apps/web/src/features/projects/` & `apps/web/src/features/tasks/`)
- `apps/web/src/features/projects/api/automation.api.ts` (using `customFetch`)
- `apps/web/src/features/projects/utils/automation.ts` (pure helpers, templates, smart-value insertion, validation)
- `apps/web/src/features/projects/components/automation/`:
  - `ProjectAutomationView.tsx` (Rules list table, empty state + 3 templates, warning badges, switch to Builder or Audit Log)
  - `AutomationRuleBuilder.tsx` (Jira vertical flow left rail + right editor panel + top bar + Rule details + responsive mobile sheet/stack)
  - `AutomationAuditLogView.tsx` (Paginated table, status filter, status lozenges, expandable per-action results)
- Wire into `ProjectDetailsDrawer.tsx` (`Settings -> Automation` under `Recurring work`) and `ProjectIssueView.tsx` (`•••` -> `Run automation` submenu/modal) and `TaskComments.tsx` (`Automation` avatar/badge).

---

## 6. API Endpoints (`/api/v1`)

| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/projects/:projectId/automations` | PM / Admin (`403` member, `404` no access) | List rules for project (includes warning flag if referenced entity missing) |
| `POST` | `/projects/:projectId/automations` | PM / Admin | Create rule (validated DTO + domain rules) |
| `GET` | `/projects/:projectId/automations/:ruleId` | PM / Admin | Get rule detail |
| `PATCH` | `/projects/:projectId/automations/:ruleId` | PM / Admin | Update rule |
| `DELETE` | `/projects/:projectId/automations/:ruleId` | PM / Admin | Soft delete rule |
| `PATCH` | `/projects/:projectId/automations/:ruleId/toggle` | PM / Admin | Enable / disable rule (clears `disabled_reason`) |
| `POST` | `/projects/:projectId/automations/:ruleId/duplicate` | PM / Admin | Duplicate rule (disabled copy) |
| `POST` | `/projects/:projectId/automations/:ruleId/run-now` | PM / Admin | Run scheduled rule immediately |
| `GET` | `/projects/:projectId/automations/:ruleId/logs` | PM / Admin | Paginated audit log (`page`, `limit`, `status`) |
| `GET` | `/projects/:projectId/automations/logs` | PM / Admin | Project-wide paginated audit log |
| `GET` | `/tasks/:taskId/automations/manual` | Project member / PM / Admin | List enabled manual rules for the issue's project |
| `POST` | `/tasks/:taskId/automations/:ruleId/run` | Project member / PM / Admin | Trigger a manual rule on the issue |

---

## 7. Test Plan (Logs saved under `logs/phase-5c/`)

- **Domain unit tests (`apps/api/src/modules/automation/domain/**/*.spec.ts`):**
  - Condition matching (all operators incl. custom fields & initiator)
  - Smart values (replacement, HTML escaping, unknown tokens untouched, no code execution)
  - Loop protection (self-trigger block, `allow_other_rules` off/on, depth >= 3 `LOOP_STOPPED`)
  - Throttle math (>100 runs in 1h)
  - Schedule `next_run_at` in `Asia/Kolkata` (daily & weekly)
  - Rule validation (invalid triggers/conditions/actions)
- **API E2E (`apps/api/test/jira-phase5c.e2e-spec.ts` on `pulse_test`):**
  - CRUD + `403` non-PM + `404` no project access + `400` validation errors
  - Status-changed rule fires and writes history as `Automation (<rule name>)` and comment as `Automation`
  - Transition blocked by approval rule ("Assignee cannot approve their own task") logs `FAILED` and leaves issue unchanged
  - Loop protection: 2 mutually-triggering rules stop with `LOOP_STOPPED`
  - Throttle: >100 runs/1h disables rule with `THROTTLED`
  - Manual trigger on issue + `"Run now"` on scheduled rule
  - Audit log pagination & status filter
  - Idempotency (`(event_id, rule_id)` deduplication)
- **Web unit tests (`apps/web/src/features/projects/utils/automation.spec.ts`):** added to `apps/web/package.json` `test` script.
- **Playwright E2E (`apps/web/e2e/jira-phase5c.spec.ts`):**
  - Create rule from template, build rule by hand (`status_changed -> add_comment`), trigger it and view Audit log, toggle enable/disable, manual `"Run automation"` from issue `•••` menu.
  - Responsive checks at `1440x900`, `820x1180` (tablet), `390x844` (mobile) with screenshots in `apps/web/test-results/phase5c-shots/`.
- **Commands to run & log:** `pnpm lint`, `pnpm arch:check` (must remain 71), `pnpm --filter @vernoxy-pulse/api test:unit`, `pnpm --filter @vernoxy-pulse/web test`, `pnpm build`, API e2e, Playwright spec, plus manual regression click-through of Phase 5A/5B & approval flow.

---

## 8. Risks & Open Questions

1. **Transition action actor vs. existing `MoveTaskStageUseCase` rules:**
   - `MoveTaskStageUseCase` currently requires `isAssignee || isLead` for developer transitions (`assigned → in_progress → requested`) and `isApprover` (Admin/PM/non-assignee reporter) for `requested → completed`.
   - If an automation rule is owned by a PM (who is not the assignee) and tries to move a task `assigned → in_progress`, strict `isAssignee` would reject it; conversely, for `requested → completed`, if the rule owner IS the assignee, the "Assignee cannot approve their own task" rule MUST reject it.
   - **Proposed approach:** Run `MoveTaskStageUseCase` with `actorEmpId = rule.owner_emp_id` (and `isAdmin` of owner) for approver transitions (`requested → completed` / `requested → in_progress`), and for non-approver transitions allow `automationContext` to act on behalf of the rule while still enforcing `canTransitionStage`, QA-assignee checks, hold-reason checks, timer stop, and `completed_by` rules. Please confirm if this matches your expectation.
2. **Unassign action vs. `validateAssigneeIds`:**
   - `UpdateTaskUseCase` currently enforces `validateAssigneeIds` (at least 1 assignee). Should the automation `assign_issue -> unassign` action be allowed to clear `task_assignees` on project tasks (or is 1 assignee still mandatory in DB/domain)? Let us know if `unassign` should be permitted to leave 0 assignees or if we should keep a guard.
3. **Rule definition storage:**
   - Storing `conditions` and `actions` as a validated `JSONB` `definition` column on `automation_rules` (with `trigger_type` indexed) avoids 4-table joins on every event while keeping strict DTO + domain validation. Confirm if JSONB `definition` is preferred over a separate `automation_rule_components` table.

---

## 9. Changes After Review (Approved Modifications)

1. **Transition actor & Template 1:**
   - Rules always act as their **owner** (`owner_emp_id`, who must be PM of the project or Admin), enforcing all `MoveTaskStageUseCase` rules.
   - **Single automation exception:** "Submit" moves (`in_progress → requested`, or `in_progress → in_qa` when `qa_assignee_id` is set) are allowed by automation even if the owner is not the assignee/lead (they only stop timers). Automation must **never** start work (`assigned → in_progress` or any timer-starting move).
   - Approvals (`requested → completed` / `requested → in_progress`) succeed only when the owner is a valid approver and NOT an assignee (`completed_by = owner`). Blocked moves log `FAILED` with the use-case reason and leave the issue unchanged.
   - **Template 1:** `"When all sub-tasks are done -> move parent to Requested (submit for approval) and add a comment"`.
2. **Unassign removed:** `assign_issue` supports only `specific | reporter | initiator` (assignee must have project access). `unassign` is removed (`fn_tasks_integrity` requires ≥1 `task_assignees` row).
3. **`definition_version`:** Add `definition_version SMALLINT NOT NULL DEFAULT 1` to `automation_rules`.
4. **Comment & History attribution (no nullable `author_emp_id` or `performed_by`):**
   - Keep `task_comments.author_emp_id` `NOT NULL` (= rule owner). Add `author_type VARCHAR(20) NOT NULL DEFAULT 'employee'` and `automation_rule_id INTEGER REFERENCES automation_rules(rule_id)` (no `CHECK ... NOT VALID` needed). UI shows `"Automation"` (avatar/label + rule name tooltip) when `author_type = 'automation'`; cannot be edited by anyone; PM/Admin can delete.
   - `activity_logs`: set `performed_by = rule.owner_emp_id` and `details = { actor_type: 'automation', automation_rule_id, automation_rule_name }`. History/Activity displays `"Automation (<rule name>)"`.
5. **Retention & triggers:**
   - Do **not** attach `fn_prevent_hard_delete` / `fn_prevent_truncate` to `automation_event_queue`, `automation_executions`, or `automation_execution_actions`.
   - `automation_executions.event_id` FK uses `ON DELETE SET NULL`.
   - Daily prune inside `AutomationQueueJob` (runs only when `AUTOMATION_JOBS_ENABLED === 'true' && NODE_ENV !== 'test'`): delete `automation_executions` > 90 days and `automation_event_queue` (`completed`/`failed`) > 7 days.
   - `automation_rules` keeps soft delete and protection triggers.
6. **Module boundaries (`arch:check` = 71, no circular imports / `forwardRef`):**
   - `tasks` module owns `automation_event_queue` writes via its own port + Prisma repo inside the same transaction, and calls an `AutomationDispatchPort` (no-op default token in `tasks`) after commit.
   - `automation` module implements `AutomationDispatchPort` and imports from `tasks` **only** via `tasks/public-api.ts` (exporting needed use-cases/helpers).
   - Pass `automationContext?: { ruleId: number; ruleName: string; ownerEmpId: number; chainDepth: number }` through task use-cases so chained events carry `source_rule_id` and `chain_depth + 1`.
7. **Event coverage (all mutation paths enqueuing events):**
   - `CreateTaskUseCase` (normal + recurring), `ConvertQuickTaskUseCase` (quick-to-project), `CloneTaskUseCase` (`issue_created`).
   - `MoveTaskStageUseCase` (drawer menu & board drag: `status_changed`, plus `all_subtasks_done` on parent when last open child reaches `completed` — fires once per parent).
   - `UpdateTaskUseCase` (field edits & timeline date drag `PATCH /admin/tasks/:id`: `field_changed` for `assignee`, `priority`, `sprint`, `due_date`, `story_points`, `issue_type`).
   - `ManageTaskLabelsUseCase` (label add/remove: `field_changed` for `labels`).
   - `SetTaskCustomFieldValuesUseCase` (CF set/clear: `field_changed` for `cf:<field_id>`).
   - `UpdateTaskIssueTypeUseCase` (issue type convert: `field_changed` for `issue_type`).
   - `MoveTaskProjectUseCase` (move to another project: `field_changed` / `issue_created` scoped to the **target** project).
   - `BulkTasksUseCase` (bulk stage/field/sprint/label updates) & sprint start/complete moves (`sprint_id` changes).
8. **Execution rules:**
   - Inline post-commit processing runs in **all** environments including `NODE_ENV=test`. Only `AutomationQueueJob` and `AutomationScheduledJob` are gated by `AUTOMATION_JOBS_ENABLED === 'true' && NODE_ENV !== 'test'` (default off). Tests poll audit logs (no fixed sleeps).
   - If rule owner is deactivated or no longer PM/Admin of the project: log `FAILED` and disable rule with `disabled_reason = 'owner_invalid'`.
   - Scheduled rule: max 500 issues per run (log `SOME_ERRORS` note if capped). `runWithoutIssues = true` is invalid (400) if any action requires an issue.
   - Manual run endpoint: caller must be able to edit the issue; rule still acts as its owner.
9. **API / UI & Notifications:**
   - Register `GET /projects/:projectId/automations/logs` before `/:ruleId` routes; use `ParseIntPipe` on IDs.
   - Add `automation_rule` event to `ISSUE_NOTIFICATION_EVENTS` (in-app + email) in Phase 5B notification preferences; `send_notification` respects it; email only via `TaskEmailOutboxService`.
   - Escape smart values inside comments (no HTML/markdown injection from issue titles).

