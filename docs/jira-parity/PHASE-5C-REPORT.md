# Phase 5C report: Project automation rules (Jira parity, item 16)

Branch: `feature/jira-parity-phase-5c`, based on `origin/develop` (`19292c8`). Built by Antigravity from
`PHASE-5C-PLAN.md`, then finished, reviewed and browser-tested by Claude. Not pushed to `qa` or `main`.

---

## 1. What was built

| Area | Summary |
|---|---|
| Rules | Per-project rules: Trigger -> Conditions (all must match) -> Actions (in order). PM of the project or Admin only (API returns 403 for members, 404 without project access). List, create, edit, duplicate (disabled copy), enable/disable, soft delete. |
| Triggers | Issue created (also clone, recurring, quick task converted into the project, issue moved in from another project), Status changed (optional from/to), Field value changed (assignee, priority, labels, sprint, due date, story points, issue type, custom fields), All sub-tasks done, Scheduled (daily/weekly, IST, optional issue filter, max 500 issues per run), Manual ("Run automation" in the issue `...` menu). |
| Conditions | Issue type, status, priority, assignee (is / empty / not empty), label contains, custom field equals / is empty, initiator is / is not. |
| Actions | Transition (through `MoveTaskStageUseCase`, every existing rule enforced), assign (specific / reporter / initiator, no unassign because every task needs an assignee), add/remove label, set field (priority, relative due date, story points, custom field), add comment (shown as "Automation"), send notification (in-app/email, respects preferences, email only via the outbox), create sub-task. Smart values `{{issue.key}}`, `{{issue.summary}}`, ... escaped for comments. |
| Acting identity | A rule acts as its owner. The only automation exception is the "submit" move `in_progress -> requested / in_qa`. Automation never starts work and approves only when the owner is a valid approver who is not an assignee; a blocked move logs FAILED and leaves the issue unchanged. |
| Safety | Events are written to `automation_event_queue` in the same transaction as the change and processed right after commit. Self-trigger blocked; other rules only react when "Allow other rules to trigger" is on, and stop at depth 3 (LOOP_STOPPED). More than 100 runs in 1 hour disables the rule (THROTTLED) and notifies the owner. One run per event and rule (unique key). Owner deactivated or no longer PM/Admin disables the rule (`owner_invalid`). |
| Quick tasks | Personal quick tasks (no project) never create automation events; the check sits in the central enqueue helper. Converting a quick task into a project fires that project's "Issue created" rules once. |
| Audit log | Per rule and per project, paginated, status filter. Statuses: SUCCESS, NO_ACTIONS, SOME_ERRORS, FAILED, LOOP_STOPPED, THROTTLED, with per-action results. Rows older than 90 days are pruned by the queue job. |
| UI | Project sidebar Settings -> Automation. Jira-style rules table, empty state with 3 templates, vertical When / If / Then rule builder with a side editor, rule details, audit log with lozenges and expandable rows. Issue `...` menu -> Run automation. Automation comments show an "Automation" BOT label. Notification settings has an "Automation rule notifications" row. |

## 2. Database

- `database/migrations/20261224113903_phase5c_automation_rules.sql`: `automation_rules` (JSONB `definition` + `definition_version`, soft delete and protection triggers), `automation_event_queue`, `automation_executions` (`event_id` FK `ON DELETE SET NULL`, unique `(event_id, rule_id)`), `automation_execution_actions`; additive `task_comments.author_type` + `automation_rule_id` (`author_emp_id` stays NOT NULL = rule owner). Queue and audit tables have no hard-delete protection so the 90-day prune can run.
- `database/migrations/20261224123522_phase5c_notification_pref_event.sql`: allows the `automation_rule` notification preference event.
- Applied on DEV (`.env`) and `pulse_test` (`.env.test`). NOT applied on QA.
- `apps/api/prisma/schema.prisma` edited by hand (no `prisma db pull`).

## 3. Environment flag

`AUTOMATION_JOBS_ENABLED` (in `.env.example`, default `false`). Only the two jobs read it (queue retry/prune every 30 s and scheduled rules every minute), and they also stay off when `NODE_ENV=test`. Event-based rules run inline after commit in every environment. Before promoting to QA, decide whether scheduled rules should run there and set the flag explicitly.

## 4. Review fixes by Claude (on top of Antigravity's work)

1. Missing events added: quick task convert, move to another project (target project), and sprint changes from the tasks bulk path, the board/backlog sprint move (`PATCH /projects/:id/tasks/:taskId/sprint`) and drag-rank across sprints.
2. Independent database look-ups in a rule run now run in parallel.
3. Responsive fixes: on mobile the builder top bar overlapped (Rules, name, Enabled, Rule details on top of each other); on tablet/mobile the rules table hid the Enabled toggle and the actions menu. Secondary columns now hide by screen size, the trigger shows under the rule name, and the audit log shows the hidden details when a row is expanded.
4. Audit log readability: trigger labels ("Manual trigger" instead of "manual"), IST date format ("26 Dec 2026, 3:04 pm"), durations as "850 ms" / "7.6 s".
5. Tests added: API e2e for quick tasks (zero events, self-approval still works), convert, move to project and sprint change; web unit tests for the new formatters; Playwright checks for no page scroll and the builder and rules list on tablet and mobile.

## 5. Test results (raw output in `logs/phase-5c/`)

Final run on 29 Dec 2026 (logs in `logs/phase-5c/final/`, local only), except where noted.

| Check | Result |
|---|---|
| Type check (API, web) | Pass |
| Production build (API, web) | Pass |
| API unit tests | 1103 / 1103 passed (138 suites) |
| Web unit tests | 198 / 198 passed |
| Phase 5C API e2e (`jira-phase5c.e2e-spec.ts`) | 6 / 6 passed |
| Regression API e2e (5B, clone/move/convert, quick reopen, 5C) | 14 / 14 passed on 26 Dec 2026; no source changes since |
| Phase 5C browser test (`apps/web/e2e/jira-phase5c.spec.ts`) | 1 / 1 passed, in a visible browser |
| Architecture check | 71 violations, same as the baseline before this phase |

The full API e2e suite was not run for this phase.

To watch the browser test: `powershell -ExecutionPolicy Bypass -File scripts\watch-phase5c.ps1`. It starts its own servers on the test database, shows each step as a caption, and stops the servers afterwards. Use `-SlowMo 1200` to go slower.

## 6. Known gaps and notes

- Adding a comment is slow on the test database (6-10 s for a normal user comment too, not only automation), because creating a comment loads the full task detail and the test database is far away. The automation "Add comment" action inherits this. Worth a separate performance pass on the comment flow.
- Sprint start/complete moves of unfinished issues do not fire "Field value changed: Sprint".
- "Field value changed: Due date / Assignee / Story points" fires when the field is sent in an update even if the value is the same.
- Automation comments can be deleted by Admin in the UI; PM delete of automation comments is not exposed.

## 7. Screenshots

`apps/web/test-results/phase5c-shots/`: 01 empty state + templates, 02 rule builder, 03 rules list, 04 issue with Automation comment, 05 audit log, 06 audit log tablet/mobile, 07 rules list tablet/mobile, 08 rule builder tablet/mobile.
