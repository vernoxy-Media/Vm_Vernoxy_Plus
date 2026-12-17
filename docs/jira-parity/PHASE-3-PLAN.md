# Jira-Parity Phase 3 Plan: Time Tracking (Vernoxy Pulse)

Branch: `feature/jira-parity-phase-3` (created from `origin/develop` at `f28688f`)  
Database target: **DEV DB only** (`.env`; E2E on `pulse_test` via `.env.test`; QA untouched)

---

## 1. Current State (Code & DEV DB Audit)

### 1.1 Work Log Storage, Timer & Readers
- **What exists:**
  - `tasks` has columns `allocated_minutes` (`int4`, nullable, `CHECK (allocated_minutes > 0 AND allocated_minutes <= 14400)`), `started_at` (`timestamptz`), `actual_minutes` (`int4 NOT NULL DEFAULT 0`), `is_timer_running` (`bool NOT NULL DEFAULT false`), `timer_started_at` (`timestamptz`), and `work_logs` (`jsonb NOT NULL DEFAULT '[]'::jsonb`).
  - `apps/api/src/modules/tasks/domain/services/work-time.ts` provides pure helpers `loggedSeconds`, `qaSeconds`, `phaseOf`, `minutesAfter`, `timerRunner`, `stoppedNote`, and `timeByEmployee`.
  - Timer actions (`POST /api/v1/my-tasks/:id/work-session` and `POST /api/v1/admin/tasks/:id/work-session`, calling `TrackWorkSessionUseCase` → `PrismaTaskRepository.trackWorkSession`) append `TaskWorkLogItem` entries (`start | pause | resume | finish`) to `tasks.work_logs` JSONB and update `actual_minutes = minutesAfter(existingLogs, actual_minutes, elapsedSeconds)`.
  - **Current timer rules (`TrackWorkSessionUseCase` & `PrismaTaskRepository.trackWorkSession`):**
    1. **Who can run a timer:** Assignees or `lead_employee_id` may `start`, `pause`, or `finish`. While `stage === 'in_qa'`, the `qa_assignee_id` (if not also an assignee/lead) may `start` or `pause` their testing timer, but cannot call `finish` (must use QA Pass / QA Fail via `moveStage`).
    2. **Sub-task redirect:** Calling `work-session` on a parent task (`has_sub_tasks = true`) redirects to the caller's assigned sub-task, **except** when the caller is the QA tester on the parent task (`stage === 'in_qa' && qa_assignee_id === actor`), in which case the QA timer runs directly on the parent task.
    3. **Concurrency (`AUTO_PAUSE_OTHER_TASKS = false`):** Multiple tasks/sub-tasks may have running timers simultaneously; starting a new task does not pause other tasks (`AUTO_PAUSE_OTHER_TASKS` is disabled in `prisma-task.repository.ts`).
    4. **Auto-stop hooks:**
       - `PrismaTaskRepository.moveStage`: stops a running timer if the task leaves `in_progress` (e.g., `hold`, `in_qa`, `requested`, `completed`) or leaves `in_qa` (QA pass/fail).
       - `AttendanceController.punchOut` & `startBreak`: calls `TasksController`/repo `pauseRunningTasks(empId, reason)` (`"Paused automatically at clock-out"` / `"Paused automatically for a break"`).
       - `softDeleteTask`: clears `is_timer_running = false, timer_started_at = null`.
  - **Current readers of `work_logs` JSON:**
    - `ProjectFinancialsService.compute` (`apps/api/src/modules/projects/application/services/project-financials.service.ts`) reads `tasks.work_logs` via `timeByEmployee` to compute project hours, employee cost, and office expense allocation.
    - `PrismaProjectRepository.timeRollup`, `getSprintTasks` (`logged_seconds`, `time_by_employee`), and `getDeliveryCounts` (`loggedSeconds`) read `tasks.work_logs` with fallback to `actual_minutes * 60`.
    - Web `ProjectIssueView.tsx`, `TaskDrawer.tsx`, `ProjectTimeReport.tsx` (Time log tab), `ProjectDetailsDrawer.tsx` (`personWiseSummary`), `use-project-dashboard.ts` (`PersonWiseWorkHoursChart`), and `DeliverProjectDialog.tsx` read `work_logs`, `logged_seconds`, and `time_by_employee`.
- **What is missing / buggy:**
  1. **No relational `task_work_logs` table:** Cannot index, filter by date range/employee/category, edit/delete individual entries, or run SQL timesheets/roll-ups.
  2. **`pauseRunningTasks` discrepancy:** `PrismaTaskRepository.pauseRunningTasks` (triggered on Attendance break/clock-out) still uses the old `Math.max(1, Math.round(elapsed / 60))` formula instead of `minutesAfter`, does not check `timerRunner` (so it could stop a teammate's timer on a shared task), does not check `qa_assignee_id`, and does not write `phase: 'qa'`.
  3. **Parent QA time hidden when `has_sub_tasks = true`:** In `PrismaTaskRepository.queryBoardCards` and `mapTaskEntity`, when `has_sub_tasks = true`, `actual_minutes` sums only `sub_tasks.actual_minutes` and `is_timer_running` checks only `sub_tasks.is_timer_running`, ignoring time/timers logged directly on the parent task (e.g., QA testing time on the parent).
  4. **Historical DEV DB drift (`work_logs` vs `actual_minutes`):** On DEV DB (`24` active tasks: `12` with `work_logs`, `8` with `actual_minutes > 0`, `1` running timer), `5` tasks have `actual_minutes = 1` from pre-fix short sessions (`4s–21s`) where `ROUND(duration_seconds / 60.0) = 0`, and `2` tasks have `actual_minutes = 0` with `7s` and `18s` segments (`ROUND = 0`).

### 1.2 Estimates & Time-Tracking Bar
- **What exists:**
  - `tasks.allocated_minutes` exists and acts as the task's Original Estimate (mandatory on standard/project task creation, optional on quick-create/`+ Create`, validated `1..14400` in `tasks` CHECK constraint). Sub-task creation (`validateSubTasks`) requires sum of sub-task estimates to equal parent `allocated_minutes`.
  - `ProjectIssueView.tsx` renders a "Time tracking" card in the right-hand Details panel showing a progress bar (`spentSec / estimateSec`), `Logged`, `Remaining` / `Over by`, `Estimate`, `Original work` vs `Rework` split (derived from `rejected` history timestamps), and per-person breakdown.
  - `TaskDrawer.tsx` renders a "TIME PRECISION ENGINE" header card and "Logged Work Sessions" list.
  - `TaskCard.tsx` renders `Timer running`, `Paused · Xm`, `Xm spent`, `Estimate`, and an `Over estimate +Xm` amber pill.
- **What is missing:**
  - `remaining_estimate_minutes` (nullable) and `qa_estimate_minutes` (nullable) columns on `tasks`.
  - Jira's 3-mode remaining-estimate adjustment (`Adjust automatically`, `Leave unchanged`, `Set to`).
  - Inline editing of Original Estimate, Remaining Estimate, and QA Estimate in the Details / Time tracking panel with history & realtime events.
  - Clicking the time-tracking bar to open the **Log work** dialog.
  - Three category breakdown lines (**Development**, **QA**, **Bug-fix**) under the bar, plus QA estimate when set.
  - Live ticking elapsed time directly on `TaskCard` (currently shows static `"Timer running"` text without live elapsed ticker).
  - Persistent single-shot overrun alert (`overrun_notified_at`) and red "Over estimate" indicator.

### 1.3 Time Format & Working Hours
- **What exists:**
  - `apps/api/src/modules/tasks/domain/services/task-rules.ts` (`formatAllocatedMinutes`, `parseDurationToMinutes`) and `apps/web/src/features/tasks/components/DurationField.tsx` (`formatMinutesToHuman`, `parseDurationInput`) are duplicated and support only `h` and `m` (plus plain minutes). Neither supports `w`, `d`, or configurable hours/day & days/week, nor rejects invalid strings clearly (`DurationField` silently clears to empty on blur).
  - Attendance has `attendance_shifts` (`full_day_hours = 8.00`, `weekly_off_days`), `app_settings` (`attendance_default_hours`, `attendance_working_days`), and `company_holidays`. Those belong to HR Attendance & Payroll and should not be altered.
- **What is missing:**
  - One shared Jira-style duration parser/formatter supporting `w`, `d`, `h`, `m` (including decimals like `1.5h` and compact `2h30m`) backed by a dedicated Time-Tracking working-hours setting (default `8h/day`, `5 days/week`), editable by Admin only with a change-log.

### 1.4 Log Work Dialog & Work Log Tab
- **What exists:**
  - Only start/pause/finish timer buttons exist; no manual work-log creation, editing, or deletion.
  - `ProjectIssueView.tsx` Activity → `Work log` tab renders read-only `task.work_logs` + `sub_tasks[].work_logs` (with `QA` and `Rework` chips) and `All` tab merges comments, worklog, and history (`mergeTaskActivity`).
- **What is missing:**
  - **Log work** dialog (Time spent, Date/time started, Category auto-defaulted + editable, 3 Remaining-estimate choices, Description).
  - Timer stop/pause creating a `task_work_logs` row (`source = 'timer'`) using the same category default rule.
  - Edit & soft-delete own work logs (PM/Admin can edit/delete anyone's), displaying `"edited by <name>"`, updating `actual_minutes`, remaining estimate (when applicable), and `activity_logs`.
  - Policy & trigger support for logging/editing time on `completed` tasks (`fn_tasks_integrity()` currently locks `actual_minutes`, `is_timer_running`, `timer_started_at`, and `work_logs` on `completed` tasks).

### 1.5 Roll-ups & `project_bugs` Relationship
- **What exists:**
  - `ProjectIssueView.tsx` always rolls sub-tasks into the parent's bar (`[task, ...subs]`), with no toggle to view parent-only vs rolled-up.
  - `PrismaProjectRepository.timeRollup` aggregates project estimates/logged minutes in JS from `findMany`; `ProjectTimeReport.tsx` groups by sprint in JS.
  - **How `project_bugs` relates to `tasks` today:** `project_bugs` is a separate entity (`bug_id`, `project_id`, optional `task_id` FK to `tasks`) with its own 8-step status flow (`new` → `dev_in_progress` → `qa_in_progress` → `done`/`not_a_bug`) and its own automatic status-transition timer (`dev_started_at`, `dev_ended_at`, `qa_started_at`, `qa_ended_at`, `total_time_minutes`) computed from `activity_logs` (`entity_type = 'BUG'`). Meanwhile, Phase 2 added `issue_type = 'bug'` (`Bug`) on `tasks` itself. `task_work_logs` attaches to `tasks` (`task_id`), so `category = 'bug_fix'` tracks bug-fix effort on `tasks` (e.g., `Bug` issue-type tasks, reopened tasks, or manual `bug_fix` work). Existing `project_bugs` time tracking and `ProjectTimeReport`'s `"Time on bugs"` metric remain intact.

### 1.6 Reports & Export
- **What exists:**
  - `ProjectTimeReport.tsx` (in Project → Time log tab, visible to Admin/PM only) computes totals, by-person, by-sprint, and by-issue from `tasks` prop (`logged_seconds`, `time_by_employee`) and exports a basic client-side CSV.
  - `PersonWiseWorkHoursChart.tsx` (`use-project-dashboard.ts`) computes person-wise hours from `tasks` (`logged_seconds`, and **bug**: attributes ALL `actual_hours` of a task only to `t.assignees[0]` instead of `time_by_employee` / work logs!). Also uses a native `<select>` for project filter.
  - `exceljs` (`^4.4.0`) is already installed in `apps/api/package.json` and used across CRM, Expense, Leave, Sales, and Data Transfer modules.
- **What is missing:**
  - Tempo-style **Timesheet** view (weekly grid, person switcher, weekend & `company_holidays` shading, click cell to log work, mobile day-by-day list, Excel export).
  - **Project Time Report** in Project → Reports tab (filters: date range, person, category, sprint; estimate vs logged per epic and per issue; Dev/QA/Bug-fix split; top over-estimate issues; Excel export).
  - Category filter on Project Time log tab (`ProjectTimeReport`) and `task_work_logs`-backed `PersonWiseWorkHoursChart`.

---

## 2. Data Migration & Backfill Plan (`task_work_logs`)

### 2.1 Target Table: `task_work_logs`
```sql
CREATE TABLE task_work_logs (
    work_log_id integer GENERATED ALWAYS AS IDENTITY,
    task_id integer NOT NULL,
    employee_id integer NOT NULL,
    category varchar(20) NOT NULL,
    started_at timestamptz NOT NULL,
    duration_minutes integer NOT NULL,
    description text NULL,
    source varchar(20) NOT NULL,
    edited_at timestamptz NULL,
    edited_by integer NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    created_by integer NULL,
    updated_at timestamptz NULL,
    updated_by integer NULL,
    deleted_at timestamptz NULL,
    deleted_by integer NULL,
    CONSTRAINT pk_task_work_logs PRIMARY KEY (work_log_id),
    CONSTRAINT fk_task_work_logs_task_id FOREIGN KEY (task_id) REFERENCES tasks(task_id),
    CONSTRAINT fk_task_work_logs_employee_id FOREIGN KEY (employee_id) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_work_logs_edited_by FOREIGN KEY (edited_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_work_logs_created_by FOREIGN KEY (created_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_work_logs_updated_by FOREIGN KEY (updated_by) REFERENCES employees(emp_id),
    CONSTRAINT fk_task_work_logs_deleted_by FOREIGN KEY (deleted_by) REFERENCES employees(emp_id),
    CONSTRAINT ck_task_work_logs_category CHECK (category IN ('development', 'qa', 'bug_fix')),
    CONSTRAINT ck_task_work_logs_source CHECK (source IN ('timer', 'manual', 'legacy')),
    CONSTRAINT ck_task_work_logs_duration_positive CHECK (duration_minutes > 0),
    CONSTRAINT ck_task_work_logs_description_len CHECK (description IS NULL OR (length(description) <= 2000 AND position('\0' in description) = 0)),
    CONSTRAINT ck_task_work_logs_soft_delete CHECK (deleted_by IS NULL OR deleted_at IS NOT NULL)
);

CREATE INDEX ix_task_work_logs_task_id ON task_work_logs (task_id) WHERE deleted_at IS NULL;
CREATE INDEX ix_task_work_logs_emp_started ON task_work_logs (employee_id, started_at) WHERE deleted_at IS NULL;
CREATE INDEX ix_task_work_logs_category ON task_work_logs (category) WHERE deleted_at IS NULL;
```
- Attach existing audit/safety triggers: `trg_prevent_hard_delete_task_work_logs`, `trg_prevent_truncate_task_work_logs`, `trg_handle_update_audit_task_work_logs`.
- Grants: `GRANT SELECT, INSERT, UPDATE ON task_work_logs TO pulse_app; GRANT SELECT ON task_work_logs TO pulse_readonly;`

### 2.2 Backfill Algorithm (Zero-Mismatch Guarantee, Never Mutating `tasks.actual_minutes`)
1. **Extract segments from `tasks.work_logs` JSONB:**
   - Unnest `jsonb_array_elements(t.work_logs) WITH ORDINALITY` where `elem ? 'duration_seconds'` and `(elem->>'duration_seconds')::numeric > 0`.
   - Use **cumulative rounding** (`ROUND(cum_seconds / 60.0) - ROUND(prev_cum_seconds / 60.0)`) clamped to remaining headroom `GREATEST(0, COALESCE(t.actual_minutes, 0) - running_allocated)` so:
     - Single sessions match `ROUND(duration_seconds / 60.0)` (same formula as `minutesAfter`).
     - Multi-session totals telescope cleanly to `ROUND(total_seconds / 60.0)` without overshooting `actual_minutes` due to per-segment rounding.
     - Segments with `0` rounded minutes (e.g., `7s`, `18s` when `actual_minutes = 0`) are not inserted as invalid `0`-minute rows.
   - Map fields:
     - `category`: `'qa'` when `elem->>'phase' = 'qa'`, else `'development'`.
     - `employee_id`: strict fallback order (never `MIN(employees.emp_id)`):
       1. JSON `elem->>'employee_id'` (if it references an existing row in `employees`),
       2. first assignee in `task_assignees` (`deleted_at IS NULL`, ordered by `task_assignee_id ASC`),
       3. `t.lead_employee_id`,
       4. `t.created_by`,
       5. `projects.project_manager_id`.
       If any row still resolves to `NULL`, raise an exception and abort the migration so no hours are ever attributed to a random employee.
     - `started_at`: `COALESCE((elem->>'timestamp')::timestamptz - make_interval(secs => (elem->>'duration_seconds')::numeric), t.started_at, t.created_at, clock_timestamp())`.
     - `description`: `NULLIF(btrim(elem->>'note'), '')`.
     - `source`: `'legacy'`.
     - `created_by`: same as `employee_id`; `created_at`: segment `timestamp` (or `started_at`).
2. **Legacy reconciliation / adjustment row:**
   - For any task where `COALESCE(t.actual_minutes, 0) > COALESCE(SUM(inserted.duration_minutes), 0)` (covers: pre-fix 1-minute rounded-up short sessions like DEV tasks `#32, #34, #37, #41, #44`, the `20261117170000` timer-close `CEIL` fix, or legacy tasks with `actual_minutes > 0` and empty `work_logs`), insert **one** `source = 'legacy'` adjustment row with:
     - `duration_minutes = t.actual_minutes - COALESCE(SUM(inserted.duration_minutes), 0)`
     - `category`: `'development'` (or `'qa'` if the task's only recorded segment had `phase = 'qa'`)
     - `employee_id`: same strict fallback order: last segment's valid `employee_id` → first assignee → `t.lead_employee_id` → `t.created_by` → `projects.project_manager_id` (raise exception if `NULL`).
     - `started_at`: `COALESCE(last_segment_started_at, t.started_at, t.created_at, clock_timestamp())`
     - `description`: `'Legacy time adjustment (migrated from work_logs / actual_minutes)'`
   - Do **not** touch `tasks.actual_minutes`, do **not** write `activity_logs`, and do **not** send notifications.
3. **Proof Query & DEV Baseline:**
   ```sql
   WITH sums AS (
     SELECT task_id, COALESCE(SUM(duration_minutes), 0)::int AS sum_minutes
     FROM task_work_logs
     WHERE deleted_at IS NULL
     GROUP BY task_id
   )
   SELECT COUNT(*)::int AS mismatch_count
   FROM tasks t
   LEFT JOIN sums s ON s.task_id = t.task_id
   WHERE COALESCE(t.actual_minutes, 0) <> COALESCE(s.sum_minutes, 0);
   ```
   Expected result: **`mismatch_count = 0`** across all tasks.
   *(DEV DB baseline check: all `10` tasks with `duration_seconds > 0` segments and all `5` legacy adjustment tasks (`#32, #34, #37, #41, #44`) resolve cleanly via primary JSON `employee_id`; `0` rows require assignee/lead/creator/PM fallback, `0` rows are unresolved. Pre-migration DEV `ProjectFinancialsService` baseline captured: Project 10 = `3.65h / 506.37`, Project 11 = `0.01h / 0.69`, Project 7 = `0h / 0.27`, Project 12 = `0h / 0.11`, Projects 6/8/9/13 = `0h / 0` — post-migration comparison will be documented in `PHASE-3-REPORT.md`.)*
4. **Transactional Invariant & Bug Fixes Going Forward:**
   - Every create/update/soft-delete of `task_work_logs` and every timer pause/stop/finish (`trackWorkSession`, `moveStage`, `pauseRunningTasks`) executes inside a Prisma `$transaction`, locking the task row and setting `tasks.actual_minutes = (SELECT COALESCE(SUM(duration_minutes), 0) FROM task_work_logs WHERE task_id = $1 AND deleted_at IS NULL)`.
   - **Short timer sessions rule:** Any timer session stopped with `< 30` seconds (`Math.round(elapsedSeconds / 60) === 0`) inserts **no** row into `task_work_logs` and surfaces a subtle toast `"Session under 30s was not logged (< 1m)"`; sessions `>= 30` seconds round to the nearest minute (minimum `1m`).
   - Fix `pauseRunningTasks`: use the same `>= 30s` rounding rule, only stop timers actually started by the actor (`timerRunner`), and assign `category` via `defaultWorkLogCategory` (preserving `'qa'` for QA timers).
   - Fix parent-with-subtasks aggregation in `queryBoardCards` & `mapTaskEntity`: include time & active timers logged directly on the parent (e.g., QA testing time) alongside sub-task time/timers.
   - Keep `tasks.work_logs` JSONB column in the schema (not dropped in Phase 3), and move every API/Web reader (`ProjectFinancialsService`, `PrismaProjectRepository`, `ProjectIssueView`, `TaskDrawer`, `ProjectTimeReport`, `PersonWiseWorkHoursChart`, `use-project-dashboard`) to `task_work_logs`.
   - Keep `project_bugs` time tracking untouched (still shown as `"Time on bugs"` in `ProjectTimeReport`). `category = 'bug_fix'` applies only to `task_work_logs`.

---

## 3. Database Changes (All Reversible, `NOT VALID` Checks on Existing Tables)

1. **Migration 1 — `task_work_logs` & Backfill (`20261217120000_task_work_logs.sql`):**
   - Creates `task_work_logs` table, indexes `(task_id)`, `(employee_id, started_at)`, `(category)`, soft-delete/audit triggers, `pulse_app` & `pulse_readonly` grants, and executes the backfill + adjustment SQL above.
   - `-- migrate:down`: revokes grants, drops triggers, indexes, and table `task_work_logs`.
2. **Migration 2 — Estimates, Overrun Flag, Working-Hours Setting & Integrity Trigger (`20261217130000_task_estimates_and_time_settings.sql`):**
   - On `tasks`:
     - `remaining_estimate_minutes integer NULL`
     - `qa_estimate_minutes integer NULL`
     - `overrun_notified_at timestamptz NULL`
     - `NOT VALID` CHECK constraints:
       - `ck_tasks_remaining_estimate_non_neg CHECK (remaining_estimate_minutes IS NULL OR (remaining_estimate_minutes >= 0 AND remaining_estimate_minutes <= 144000)) NOT VALID`
       - `ck_tasks_qa_estimate_non_neg CHECK (qa_estimate_minutes IS NULL OR (qa_estimate_minutes >= 0 AND qa_estimate_minutes <= 14400)) NOT VALID`
   - Seed `app_settings` keys (if not present):
     - `time_tracking_working_hours_per_day` = `'8'`
     - `time_tracking_working_days_per_week` = `'5'`
   - Update `fn_tasks_integrity()`:
     - Preserve completed-task lock on `remaining_estimate_minutes`, `qa_estimate_minutes`, and `overrun_notified_at` (add to `IS NOT DISTINCT FROM` list in both Reopen and Completed lock blocks).
     - Allow controlled `actual_minutes`, `remaining_estimate_minutes`, `overrun_notified_at` updates on `completed` tasks **only** when `current_setting('app.allow_completed_work_log', true) = 'true'` (set via `SET LOCAL` inside the PM/Admin work-log transaction, leaving every other column locked and forbidding timers on `completed` tasks).
   - `-- migrate:down`: restores previous `fn_tasks_integrity()` from `20261217110000_task_reopen_integrity.sql`, removes seeded `app_settings` rows, drops constraints and new columns on `tasks`.

---

## 4. API Design & Permissions

### 4.1 Shared Domain Services (`apps/api/src/modules/tasks/domain/services/`)
- `duration-format.ts`:
  - `parseJiraDuration(input, { hoursPerDay, daysPerWeek })`: supports `1w 2d 3h 30m`, `2h30m`, `90m`, `1.5h`, plain minutes (`90` -> `90m`), case-insensitive, whitespace-tolerant; rejects negative, zero, unknown units, duplicate units, or out-of-range values with clear messages.
  - `formatJiraDuration(minutes, { hoursPerDay, daysPerWeek })`: converts minutes into `1w 2d 3h 30m` dropping empty parts (e.g. `0m` when `0`).
- `time-tracking-rules.ts`:
  - `computeEffectiveRemainingMinutes(allocatedMinutes, actualMinutes, storedRemainingMinutes)`: returns `storedRemainingMinutes ?? Math.max(0, (allocatedMinutes ?? 0) - actualMinutes)` when `allocatedMinutes != null`, or `storedRemainingMinutes` when `allocatedMinutes == null`.
  - `applyRemainingEstimateChange({ mode, allocatedMinutes, previousActualMinutes, currentStoredRemaining, deltaLoggedMinutes, explicitSetMinutes })`:
    - `'auto'`: starts from effective remaining (`currentStoredRemaining ?? Math.max(0, (allocatedMinutes ?? 0) - previousActualMinutes)`) and subtracts `deltaLoggedMinutes` (`>0` for new log, `new - old` for edit, `-deleted` for delete — adding deleted time back), clamped `>= 0`.
    - `'leave'`: if `currentStoredRemaining === null`, first freezes & stores the current effective remaining calculated *before* this log so remaining does not shrink when `actual_minutes` increases; otherwise leaves stored `remaining_estimate_minutes` unchanged.
    - `'set'`: validates `>= 0` and stores explicit value.
  - `defaultWorkLogCategory({ stage, qaAssigneeId, actorEmpId, assigneeIds, leadEmployeeId, issueTypeCode, hasQaFailHistory, hasReopenHistory })`:
    1. `qa` if `actorEmpId === qaAssigneeId && stage === 'in_qa'`
    2. `qa` if `actorEmpId === qaAssigneeId && !assigneeIds.includes(actorEmpId) && leadEmployeeId !== actorEmpId` (a QA assignee who is also a developer does not get dev time counted as QA outside `in_qa`)
    3. `bug_fix` if `issueTypeCode === 'bug'` OR task has a QA fail (`rejected`) or reopen (`reopened`) event in its history
    4. `development` otherwise.
    *(User can always override in the Log work dialog.)*
  - `roundTimerSecondsToMinutes(elapsedSeconds)`: returns `0` if `elapsedSeconds < 30` (creates no `task_work_logs` row), otherwise `Math.max(1, Math.round(elapsedSeconds / 60))`.
  - `shouldTriggerOverrunAlert({ allocatedMinutes, previousActualMinutes, nextActualMinutes, overrunNotifiedAt })`: per-task (for parents: rolled-up total vs parent/summed `allocated_minutes`); returns `true` iff `allocatedMinutes != null && allocatedMinutes > 0 && previousActualMinutes <= allocatedMinutes && nextActualMinutes > allocatedMinutes && overrunNotifiedAt == null`.

### 4.2 Sub-task & Parent Estimate Sync Rule
- Existing `validateSubTasks` requires sub-task estimates to sum to the parent's `allocated_minutes` when splitting a task.
- When a task has sub-tasks (`has_sub_tasks = true`), its Original estimate is the **sum of its sub-tasks' `allocated_minutes`** (read-only on the parent in UI and blocked on parent estimate edit API).
- Editing a sub-task's Original estimate (`allocated_minutes`) recalculates and updates the parent's `allocated_minutes` in the **same transaction**, writing `activity_logs` history on both the sub-task and the parent.

### 4.3 Endpoints & Permissions Matrix

| Method & Path | Purpose | Permission Rule (Server-Enforced) |
|---|---|---|
| `GET /api/v1/tasks/:id/work-logs` | List non-deleted `task_work_logs` (newest first, optionally `?include_subtasks=true`) + category breakdown & estimates | Anyone who can view the task (`GetTaskDetailUseCase` / `TaskAudienceService`) |
| `POST /api/v1/tasks/:id/work-logs` | Manually log work (`duration` or `duration_minutes`, `started_at` not in future, `category`, `remaining_mode`, `remaining_minutes?`, `description?`, `reason?`) | Anyone who can view the task logs **their own** work (`employee_id = actor`). On `completed` tasks: **only project PM and Admin** (`403` for everyone else) with a **required `reason`** written to history (`SET LOCAL app.allow_completed_work_log = 'true'` for `actual_minutes`, `remaining_estimate_minutes`, `overrun_notified_at` only). Triggers overrun alert once if crossed |
| `PATCH /api/v1/tasks/:id/work-logs/:logId` | Edit work log (`duration`, `started_at`, `category`, `description`, `remaining_mode`, `remaining_minutes?`, `reason?`) | Author (`log.employee_id === actor`), project PM (`project_manager_id === actor`), or Admin (`isAdmin`). On `completed` tasks: **only project PM and Admin** with required `reason` (`403` for everyone else). Sets `edited_at`, `edited_by` |
| `DELETE /api/v1/tasks/:id/work-logs/:logId` | Soft-delete work log (`deleted_at`, `deleted_by`, optional `reason?`) & recompute `actual_minutes` | Author (`log.employee_id === actor`), project PM, or Admin. On `completed` tasks: **only project PM and Admin** with required `reason` (`403` for everyone else) |
| `PATCH /api/v1/tasks/:id/estimates` | Update `allocated_minutes` (original), `remaining_estimate_minutes`, `qa_estimate_minutes` (supports duration strings or minutes) | Original & Remaining: Admin, project PM, task lead, assignees (`403` for QA-only assignee). QA estimate: also the QA assignee. Locked on `completed` tasks; blocked on parent `allocated_minutes` when `has_sub_tasks = true`; editing a sub-task syncs parent `allocated_minutes` in the same transaction |
| `POST /api/v1/my-tasks/:id/work-session` & `POST /api/v1/admin/tasks/:id/work-session` | Existing Start / Pause / Finish timer | Existing rules preserved (`completed` tasks cannot run timers); Pause / Finish / auto-stop inserts a `source = 'timer'` row in `task_work_logs` only if `elapsedSeconds >= 30` (nearest minute, min `1m`; `< 30s` inserts no row and returns a flag for a toast) using `defaultWorkLogCategory`, updates `actual_minutes`, adjusts remaining (`auto`), and checks overrun alert |
| `GET /api/v1/settings/time-tracking` | Get `working_hours_per_day`, `working_days_per_week` via `TimeTrackingSettingsPort` (keeps `arch:check` clean) | Any authenticated user (`JwtAuthGuard`) so web parser/formatter matches server |
| `PATCH /api/v1/settings/time-tracking` | Update `working_hours_per_day` (`1..24`), `working_days_per_week` (`1..7`) + write `activity_logs` entry (`entity_type = 'APP_SETTING'`) | **Admin only** (`can_manage_organization`) |
| `GET /api/v1/settings/time-tracking/history` | List settings change-log entries | **Admin only** |
| `GET /api/v1/projects/:id/time-summary` | SQL-aggregated totals per project, per sprint, and per epic (estimate, logged, remaining, Dev/QA/Bug-fix split) | `assertMember` (any member who can view the project) |
| `GET /api/v1/projects/:id/reports/time` | Project Time Report (estimate vs logged per epic & issue, Dev/QA/Bug-fix split, top over-estimate issues; filters: `from`, `to`, `employee_id`, `category`, `sprint_id`) | `assertMember` |
| `GET /api/v1/projects/:id/reports/time/export` | Excel `.xlsx` download of Project Time Report using `exceljs` | `assertMember` |
| `GET /api/v1/time-tracking/timesheet` | Tempo-style Monday–Sunday weekly timesheet (`week_start`, optional `employee_id`) + weekends & `company_holidays` metadata | Self for everyone; PM for members of projects they manage (scoped **only** to their managed projects' tasks); Admin for any employee |
| `GET /api/v1/time-tracking/timesheet/export` | Excel `.xlsx` download of weekly timesheet using `exceljs` | Same visibility/scoping rules as `GET /time-tracking/timesheet` |

### 4.4 Side Effects (History, Notifications, Realtime)
- **History (`activity_logs`):**
  - Work log created / edited / deleted: `entity_type = 'TASK'`, `event = 'work_logged' | 'work_log_updated' | 'work_log_deleted'`, readable summary (e.g., `"Logged 1h 30m (Development)"`, `"Updated work log (1h → 1h 30m)"`, `"Deleted work log (45m)"`, plus `"Reason: ..."` when on completed task).
  - Estimate changed: `event = 'edited'`, summary `"Original estimate: 4h → 6h"`, `"Remaining estimate: 2h → 3h"`, `"QA estimate: None → 1h"`.
- **Notifications (`CreateNotificationUseCase`) & Deep Links:**
  - **Overrun alert:** Per task (rolled-up total vs summed estimate for parent tasks). When `shouldTriggerOverrunAlert` is true, set `tasks.overrun_notified_at = now()` inside the transaction and send notification `kind = 'task_overrun'` (`entity_type = 'task'`, `entity_id = task_id`) **once** to task assignees, lead, and project PM, **excluding the actor** and deduplicated. `'task_'` prefix maps to `/my-tasks?task=<id>` in `notificationPath` & `notificationLink`.
- **Realtime (`EventsService`):**
  - Emit `task:work_log_updated` and `task:updated` to `project:<id>` (when project task) and `user:<empId>` for visible/involved users + `tasks:board`.

---

## 5. UI Screens & Components (Atlassian Design Language)

All new controls follow Jira Cloud tokens (`#172B4D`, `#0052CC`, `#DEEBFF`, `#5E6C84`, 3px radius), reuse `SearchSelect`, `FilterButton`, `RowActionsMenu`, `JiraModal`, `JiraAvatar`, and **use zero native `<select>` or `<datalist>` elements**.

1. **Shared Duration Utility (`apps/web/src/shared/utils/duration-format.ts`) & `DurationField`:**
   - Exact mirror of API `parseJiraDuration` / `formatJiraDuration` using org settings (`useTimeTrackingSettings()` hook with default `8h/day, 5d/week` fallback).
   - Upgrade `DurationField.tsx` to support `1w 2d 3h 30m`, show inline validation error on invalid input instead of silently clearing, and render formatted Jira output.
2. **Time-Tracking Bar, Category Split & Sub-task Toggle (`ProjectIssueView.tsx` & `TaskDrawer.tsx`):**
   - Clickable Jira progress bar (blue = logged, grey = remaining, red/orange = over estimate) + subtitle `"2h 30m logged · 5h 30m remaining"` (or `"Over by 1h"`).
   - Clicking the bar (or a `"Log work"` button) opens `LogWorkModal`.
   - `"Include sub-tasks"` toggle switch on parent tasks (toggles bar + category lines + work log list between parent-only and parent + sub-tasks).
   - **Three category lines** under the bar: **Development**, **QA** (with QA estimate shown beside it when set), and **Bug-fix**.
   - Inline click-to-edit **Original estimate** (read-only on parent tasks that have sub-tasks), **Remaining estimate**, and **QA estimate** fields in Details / Time tracking panel.
   - Red **"Over estimate"** indicator badge on `TaskCard.tsx`, `TaskListView.tsx`, and `ProjectIssueView.tsx` header/time card.
   - Live ticking elapsed badge on `TaskCard.tsx` (`Timer running · 12m 04s`) when `is_timer_running = true`.
3. **Log Work Modal & Work Log Tab (`LogWorkModal.tsx` & `ProjectIssueView.tsx` / `TaskDrawer.tsx`):**
   - Fields: Time spent (`DurationField` / Jira syntax), Date/time started (defaults to now, blocks future timestamps), Category (`SearchSelect` / segmented pills: Development, QA, Bug-fix, pre-selected via category default rule), Remaining estimate (radio group: **Adjust automatically**, **Leave unchanged**, **Set to** + duration input), Description, and required **Reason** when logging/editing/deleting on a `completed` task (PM/Admin only).
   - Responsive: full-screen modal on mobile (`375px`).
   - Stopping a timer under 30s shows a small toast `"Session under 30s was not logged (< 1m)"`.
   - Activity → **Work log** tab (and **All** tab): reads from `/api/v1/tasks/:id/work-logs` (newest first), shows avatar, author, category chip (`Development` blue, `QA` amber, `Bug-fix` red), source chip (`Timer` / `Manual` / `Legacy`), duration, timestamp, description, `"edited by <name>"` badge, and `RowActionsMenu` (`Edit`, `Delete`) for authorized users.
4. **Roll-ups UI:**
   - Epic roll-up (`EpicsPanel.tsx`, `EpicDetailDrawer.tsx`): show Estimate / Logged / Remaining & Dev/QA/Bug-fix split bar.
   - Sprint roll-up (`ProjectSprintBoard.tsx` sprint header & `SprintReportTable`): show Estimate vs Logged & category split.
   - Project roll-up (`ProjectSummaryView` / `ProjectDetailsDrawer`): powered by SQL `/projects/:id/time-summary`.
5. **Timesheet Page (`apps/web/src/features/time-tracking/pages/TimesheetPage.tsx`):**
   - Route `/timesheet`, placed in `Sidebar.tsx` under `Common` (visible to every employee).
   - Tempo-style Monday–Sunday weekly table on desktop/tablet (`>= 768px`): week navigator (`< Prev | This week | Next >`), `SearchSelect` person switcher (visible to PM/Admin), `Export Excel` (`.xlsx`) button, rows = issues (`KEY` + title + project chip), columns = Mon–Sun (with Saturdays/Sundays and `company_holidays` shaded), row totals, daily totals, grand total.
   - Clicking an empty cell opens `LogWorkModal` prefilled with that issue and day.
   - Mobile (`375px`): transforms into a clean day-by-day accordion/list with zero horizontal overflow.
6. **Project Time Report & Dashboard Updates:**
   - New **Time report** section inside Project → **Reports** tab (`ProjectTimeReportView.tsx`) using `FilterButton` filters (Date range, Person, Category, Sprint), KPI summary cards, Epic breakdown table, Issue breakdown table, Dev / QA / Bug-fix stacked breakdown, Top Over-Estimate Issues card, and `Export Excel` (`.xlsx`) button.
   - Update Project → **Time log** tab (`ProjectTimeReport.tsx`) to read from `task_work_logs` with a `FilterButton` category filter (`All | Development | QA | Bug-fix`) while preserving `"Time on bugs"` from `project_bugs`.
   - Update `PersonWiseWorkHoursChart.tsx` & `use-project-dashboard.ts` to attribute per-employee logged hours from `task_work_logs` (fixing the `assignees[0]` bug) and replace the native `<select>` with `FilterButton` / `SearchSelect`.
7. **Admin Working-Hours Settings:**
   - Add a **Time tracking** section (`SettingsTimeTrackingSection.tsx`) inside `features/settings/sections/` and register it in `settings.registry.ts` under the existing `Tasks` group (`/admin/settings/time-tracking`, Admin only), with `working_hours_per_day`, `working_days_per_week`, and a settings change-log table.

---

## 6. Verification & Testing Plan

- **API Unit Tests (`pnpm --filter @vernoxy-pulse/api test:unit`):**
  - `duration-format.spec.ts` (parsing `1w 2d 3h 30m`, `2h30m`, `1.5h`, `90m`, custom working hours, invalid errors).
  - `time-tracking-rules.spec.ts` (remaining-estimate 3 modes including `"Leave unchanged"` freeze & `"Adjust automatically"` edit/delete, `<30s` timer rounding, 4-step category default order, overrun-alert once-only & actor exclusion, roll-up math).
  - Use-case specs (`log-work.use-case.spec.ts`, `update-work-log.use-case.spec.ts`, `update-task-estimates.use-case.spec.ts`, `time-tracking-settings.use-case.spec.ts`, `timesheet.use-case.spec.ts`, `project-time-report.use-case.spec.ts`) covering `actual_minutes = SUM` invariant, sub-task->parent estimate sync, `pauseRunningTasks` fix, and permission checks.
- **API E2E Tests (`apps/api/test/*.e2e-spec.ts` on `pulse_test`):**
  - `task-work-logs.e2e-spec.ts`: log work (3 remaining modes), completed-task PM/Admin with reason vs `403` for non-PM, edit/delete own vs other's (`403`), `400` future date/bad duration, `404` missing task, timer `< 30s` vs `>= 30s` -> `task_work_logs` row, overrun alert notification sent once (actor excluded), history & socket assertions.
  - `task-estimates.e2e-spec.ts`: update original/remaining/QA estimates, permission rules (QA assignee can edit QA estimate only), parent read-only when `has_sub_tasks`, sub-task estimate edit updates parent `allocated_minutes` + both histories.
  - `time-tracking-reports.e2e-spec.ts`: roll-ups, Monday–Sunday weekly timesheet (self vs PM member scoped to managed projects vs PM non-project `403` vs Admin), project time report filters, `.xlsx` export binary response, Admin-only working-hours settings + change log.
- **Database Migration Proof (`database/tests`):**
  - Seeds edge-case `work_logs` JSONs + `actual_minutes` mismatches, runs backfill verification query, proves `0` rows where `COALESCE(actual_minutes, 0) <> COALESCE(SUM(duration_minutes), 0)`.
  - Run `dbmate down` → `dbmate up` on DEV DB and capture proof query output + pre/post `ProjectFinancialsService` comparison on DEV DB.
- **Web Unit Tests (`pnpm --filter @vernoxy-pulse/web test`):**
  - Pure helpers: `duration-format.spec.ts`, `time-tracking-bar.spec.ts` (percentages, category splits), `timesheet-grid.spec.ts` (Monday–Sunday week dates, totals, holiday shading), plus `computePersonWiseWorkHours` attribution test.
- **Playwright E2E (`apps/web/e2e/jira-phase3.spec.ts` on `pulse_test`):**
  - Log work manually (bar & 3 category lines update), run & stop timer (creates work log row + live ticker / `< 30s` toast), QA logs QA time, edit & delete own log, timesheet displays entries & cell click opens Log work, responsive checks at `375px`, `768px`, and `1280px`.
- **Full Verification Gate:** `tsc --noEmit` (API & Web), `pnpm arch:check` (baseline 71, 0 new), API unit, Web unit, API E2E, Playwright, DEV `dbmate` rollback/re-apply, all raw outputs saved in `logs/`.

---

## 7. Approval Status

**Approved** (with answers 1–5 and corrections A–H incorporated above). Implementation proceeds in order `2.1 → 2.6`, `DB → API → UI → tests` per feature, one commit per feature, no push.
