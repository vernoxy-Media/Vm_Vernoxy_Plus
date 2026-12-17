# Jira-Parity Phase 2 Report (Vernoxy Pulse)

Branch: `feature/jira-parity-phase-2` (branched from `origin/develop`, **not pushed**, no PR opened).

---

## 1. Features Delivered

All 6 Phase 2 Jira-parity features specified in `docs/jira-parity/PHASE-2-PROMPT.md` and `docs/jira-parity/PHASE-2-PLAN.md` have been delivered across DB, API, Web UI, realtime WebSocket events, audit history, notifications, and tests:

1. **Issue Types (`c982d2f`)**
   - Seeded `master_lookup` `issue_type` options (`story`, `task`, `bug`, `subtask`) and added nullable `tasks.issue_type_id` (defaulted existing top-level tasks to `task`; sub-tasks derive `Sub-task` automatically from `parent_task_id IS NOT NULL`).
   - Updated `fn_tasks_integrity()` trigger so sub-tasks cannot store an explicit `issue_type_id`, and `issue_type_id` must reference an active `issue_type` lookup.
   - Collaborator inline updates via `PATCH /api/v1/tasks/:id/issue-type` (Admin, PM, assignees, lead, QA) writing `"Issue type: X → Y"` history and emitting `task:updated`, plus `?issue_type=` / `?issue_type_id=` board filters.
   - UI: `IssueTypeIcon.tsx` (`Story`, `Task`, `Bug`, `Sub-task`), `IssueTypePicker.tsx` inside `ProjectIssueView`, issue-type selects in `TaskFormModal` / `CreateProjectTaskModal`, and filter controls on `ProjectSprintBoard` & `TaskFiltersBar`.

2. **Epics (`5c5a3e4`)**
   - Created `project_epics` table with project-scoped `<project_no>-E1`, `<project_no>-E2`, ... `epic_key` generation, status categories (`todo`, `in_progress`, `done`), start/due dates, owner, soft-delete, and nullable `tasks.epic_id` (top-level project tasks only).
   - Updated `fn_tasks_integrity()` to validate same-project active epics and permit system maintenance clearing `epic_id = NULL` on completed tasks when an epic is deleted.
   - Full CRUD endpoints under `/api/v1/projects/:id/epics` (Admin/PM manage; all project members view) plus `PATCH /api/v1/tasks/:id/epic` for collaborators (`canEditIssueCollaborationFields`). Deleting an epic never deletes its tasks — it unlinks them with `"Epic removed: <key> (epic deleted)"` history.
   - UI: `EpicsPanel.tsx` (collapsible sidebar in Backlog), `CreateEpicModal.tsx`, `EpicDetailDrawer.tsx`, `EpicChip.tsx`, `EpicPicker.tsx`, issue breadcrumb Epic link, and purple collapsible Epic parent bars in `ProjectTimelineView.tsx`.

3. **Backlog Ranking (`1d6b31d`)**
   - Added nullable `tasks.rank varchar(64)` (no fixed default; new tasks and sprint moves compute tail rank after the last item in that `(project_id, sprint_id)` container).
   - Backfilled existing non-deleted tasks per `(project_id, sprint_id)` in prior display order (`created_at DESC, task_id DESC`) so existing lists did not jump on screen.
   - Updated `fn_tasks_integrity()` so `rank` updates on completed tasks are permitted while all other completed fields remain locked.
   - Added Base-36 `lexorank.ts` domain service with collision avoidance and automatic rebalance, plus `POST /api/v1/projects/:id/tasks/rank` (transactional `FOR UPDATE` row locking, zero `activity_logs` noise, emits `task:ranked` & `task:updated`, updates `sprint_scope_events` when moving across sprints).
   - UI: `@dnd-kit/sortable` vertical reorder + cross-sprint/backlog drops and keyboard/button rank nudges (`Move up` / `Move down`) in `ProjectSprintBoard.tsx` with optimistic ordering.

4. **Sprint Reports (`0e5ed8e`)**
   - Added `project_sprints.started_at`, `project_sprints.completed_at`, and append-only ledger `sprint_scope_events` (`added`, `removed`, `completed`, `reopened`, `points_changed`) protected against `UPDATE` / `DELETE` / `TRUNCATE`.
   - Added `POST /api/v1/projects/:id/sprints/:sprintId/start` (`StartSprintModal`), `GET /api/v1/projects/:id/reports/sprint/:sprintId?metric=points|count`, and `GET /api/v1/projects/:id/reports/velocity` (readable by all project members via `assertMember`; PM/Admin start/complete sprints).
   - Story point & issue totals count **parent tasks only** (`parent_task_id IS NULL`), shade Saturdays, Sundays, and active `company_holidays` dates in Burndown charts, flag items added mid-sprint (`*`), and surface honesty notices for pre-migration sprints.
   - UI: `StartSprintModal.tsx`, `ProjectReportsView.tsx`, `BurndownChart.tsx`, `VelocityChart.tsx`, `SprintReportTable.tsx`, and **`Reports`** navigation item under Planning in `ProjectDetailsDrawer.tsx`.

5. **Bulk Edit (`3549786`, `b46bdf1`)**
   - Added `POST /api/v1/tasks/bulk/preview` and `POST /api/v1/tasks/bulk` supporting batch size 1–200 across `priority`, `stage`, `sprint_id`, `epic_id`, `issue_type_id`, `assignee_ids`, `story_points`, `add_label_ids`, `remove_label_ids`, and `action: 'delete'`.
   - Enforces per-item visibility and per-item permissions (Admin/PM full scoped control; assignees/lead/QA restricted to collaboration fields and valid execution stage transitions; locked `completed` tasks skipped cleanly with clear reasons), reusing existing use cases (`UpdateTaskUseCase`, `MoveTaskStageUseCase`, `UpdateTaskStoryPointsUseCase`, `UpdateTaskIssueTypeUseCase`, `UpdateTaskEpicUseCase`, `AttachTaskLabelUseCase`, `DetachTaskLabelUseCase`) so every updated item records `activity_logs`, `sprint_scope_events`, notifications, and WebSocket events.
   - UI: Checkboxes + Shift+click range selection (capped at 200) + select-all in `ProjectSprintBoard.tsx` Backlog and `TaskListView.tsx`, sticky `BulkActionBar.tsx`, and two-step `BulkEditModal.tsx` (Preview → Apply → Updated/Skipped summary kept open until `Done`, fixed in `b46bdf1`).

6. **Jira-Style Quick Tasks + Reopen (`7755a0f`)**
   - Migration `20261217110000_task_reopen_integrity.sql` updated `fn_tasks_integrity()` to permit `completed -> in_progress` Reopen transitions (clearing `completed_at`, `completed_by`, `self_approved`, requiring non-blank `review_note`) while preserving all other completed-task locks.
   - `GET /api/v1/my-tasks/projects` lists projects visible to the signed-in employee with active member lists.
   - `POST /api/v1/my-tasks/quick-task` now accepts optional `project_id`, `sprint_id`, `assignee_ids` (validated as active members of that project), `issue_type_id`, `epic_id`, `due_date`, `story_points`; `allocated_minutes` and `task_type_id` are optional (`NULL` if omitted) in quick create and inline `+ Create`, while full Create Task forms keep mandatory rules (`CreateProjectTaskDto` uses `is_quick_create?: boolean`).
   - `POST /api/v1/my-tasks/:id/convert` (`ConvertQuickTaskUseCase`) converts personal quick tasks (`source = 'quick'`, `project_id IS NULL`) into project tasks.
   - Reporter review rules in `MoveTaskStageUseCase`, `GetTaskDetailUseCase`, and `TaskAudienceService`: `created_by` always has view access and receives notifications when work moves to `requested`; self-approval is permitted **only** on personal quick tasks (`project_id IS NULL`), while project tasks require PM, Admin, or a non-assignee Reporter.
   - `POST /api/v1/tasks/:id/reopen` (`ReopenTaskUseCase`) lets Reporter, PM, or Admin reopen Done tasks with a mandatory reason (notifying assignees/watchers and writing `'reopened'` to `activity_logs` & `sprint_scope_events`). Reopening a sub-task whose parent is `completed` automatically reopens the parent to `in_progress` too.
   - UI: `QuickCreateInline.tsx` with `"Create another"` in `MyTasksPage` & `ProjectSprintBoard` Backlog, extended `TaskFormModal.tsx` quick mode (optional Project/Assignees/Sprint + optional Time/Type), `ReopenTaskModal.tsx` & `ConvertQuickTaskModal.tsx` in `ProjectIssueView`, `Reporter` row in Details, and Reporter approval support in `ProjectIssueView` / `TaskCard` / `TaskBoard`.

---

## 2. Migrations Added (Apply Manually to QA DB Before Deploy, In Order)

Apply all 5 migrations sequentially via `dbmate` **before** deploying the Phase 2 API/Web build:

| Order | Migration File | Summary of Schema / Trigger Changes | Reversible (`-- migrate:down`) |
| --- | --- | --- | --- |
| 1 | `database/migrations/20261216115944_task_issue_types.sql` | Seeds `issue_type` `master_lookup` rows (`story`, `task`, `bug`, `subtask`), adds nullable `tasks.issue_type_id`, backfills existing top-level tasks to `task`, updates `fn_tasks_integrity()` to validate `issue_type_id` | Yes |
| 2 | `database/migrations/20261216123500_project_epics.sql` | Creates `project_epics` (`epic_id`, `project_id`, `epic_key`, `name`, `summary`, `color`, `status_category`, dates, `owner_emp_id`, soft-delete & audit cols), adds `tasks.epic_id`, updates `fn_tasks_integrity()` for same-project check & completed-task epic unlink | Yes |
| 3 | `database/migrations/20261216124500_task_backlog_rank.sql` | Adds nullable `tasks.rank varchar(64)`, backfills LexoRank keys per `(project_id, sprint_id)` in current display order, adds index `ix_tasks_project_sprint_rank`, updates `fn_tasks_integrity()` to allow `rank` updates on completed tasks | Yes |
| 4 | `database/migrations/20261216131500_sprint_reports.sql` | Adds `project_sprints.started_at` & `completed_at` (backfilling existing active/completed sprints), creates append-only `sprint_scope_events` table with immutable triggers | Yes |
| 5 | `database/migrations/20261217110000_task_reopen_integrity.sql` | Updates `fn_tasks_integrity()` to permit `completed -> in_progress` Reopen transitions (clearing `completed_at`, `completed_by`, `self_approved`, requiring non-blank `review_note`) | Yes |

*(All 5 migrations were verified with `dbmate down` ×5 → `dbmate up` against the DEV DB `.env`: DEV stands cleanly at `Applied: 111, Pending: 0`.)*

---

## 3. New & Changed Endpoints and Permissions

### Tasks Collaboration & Bulk Controllers (`/api/v1/tasks`)
- `GET /api/v1/tasks/issue-types` — list active `issue_type` options (`JwtAuthGuard`).
- `PATCH /api/v1/tasks/:id/issue-type` — `{ issue_type_id: number | null }` (Admin, project PM, assignees, lead, or QA on non-completed top-level tasks).
- `PATCH /api/v1/tasks/:id/epic` — `{ epic_id: number | null }` (Admin, project PM, assignees, lead, or QA on non-completed top-level tasks in same project).
- `POST /api/v1/tasks/bulk/preview` & `POST /api/v1/tasks/bulk` — preview/apply batch edits or soft-delete for 1–200 `task_ids` (per-item viewability and permission checks enforced server-side).
- `POST /api/v1/tasks/:id/reopen` — `{ reason: string }` (Reporter, project PM, or Admin only; reopens Done task and completed parent if sub-task).

### My Tasks Controller (`/api/v1/my-tasks`)
- `GET /api/v1/my-tasks/projects` — active projects accessible to the signed-in user with member lists (`JwtAuthGuard`).
- `POST /api/v1/my-tasks/quick-task` — extended `CreateQuickTaskDto` supporting optional `project_id`, `sprint_id`, `assignee_ids` (restricted to active members of that project), `issue_type_id`, `epic_id`, optional `allocated_minutes` & `task_type_id` (`NULL` if omitted).
- `POST /api/v1/my-tasks/:id/convert` — converts personal quick task (`project_id IS NULL`) to project task (Reporter or Admin; actor must have access to project and assignees must be project members).
- `GET /api/v1/my-tasks/board`, `GET /api/v1/admin/tasks/board` — extended with `?issue_type=`, `?issue_type_id=`, `?epic_id=` filters, `ORDER BY rank ASC NULLS LAST`, and `created_by` / `created_by_name` fields.

### Projects Controller (`/api/v1/projects`)
- `GET /api/v1/projects/:id/epics` & `GET /api/v1/projects/:id/epics/:epicId` — project epic summaries and detail (`assertMember`).
- `POST /api/v1/projects/:id/epics`, `PATCH /api/v1/projects/:id/epics/:epicId`, `DELETE /api/v1/projects/:id/epics/:epicId` — epic lifecycle (`assertManager`, PM/Admin only).
- `POST /api/v1/projects/:id/tasks/rank` — persistent LexoRank reorder / cross-sprint move (`assertManager`, PM/Admin only).
- `POST /api/v1/projects/:id/tasks` — accepts `is_quick_create?: boolean` (when `true`, `allocated_minutes` and `task_type_id` are optional; full Create Task still enforces them).
- `POST /api/v1/projects/:id/sprints/:sprintId/start` — start planned sprint with name/dates/goal overrides and capture initial `'added'` `sprint_scope_events` (`assertManager`, PM/Admin only).
- `GET /api/v1/projects/:id/reports/sprint/:sprintId?metric=points|count` & `GET /api/v1/projects/:id/reports/velocity` — Burndown, Sprint Report, and Velocity (`assertMember`, read-only to all project members).

---

## 4. Commits on `feature/jira-parity-phase-2`

- `7ffcb22` — `docs(phase-2): add approved Phase 2 implementation plan`
- `c982d2f` — `feat(phase-2): implement task issue types (Story, Task, Bug, Sub-task)`
- `5c5a3e4` — `feat(phase-2): implement project epics with backlog panel, detail drawer, and timeline bars`
- `1d6b31d` — `feat(phase-2): implement LexoRank backlog ordering and drag-and-drop ranking`
- `0e5ed8e` — `feat(phase-2): implement sprint reports, burndown, velocity chart, and start sprint flow`
- `3549786` — `feat(phase-2): implement bulk task edit preview, apply, delete, and UI selection`
- `7755a0f` — `feat(phase-2): implement Jira-style quick tasks, reporter review, convert to project, and reopen`
- `b46bdf1` — `test(phase-2): add Playwright E2E suite and fix BulkEditModal summary unmount`

---

## 5. Final Verification Results

All checks below ran after our final code edit (`b46bdf1`):

| Check | Command / Scope | Observed Result | Notes |
| --- | --- | --- | --- |
| API TypeScript | `npx tsc -p apps/api/tsconfig.json --noEmit` | **Pass** (`0` errors) | Clean compile |
| Web TypeScript | `npx tsc -p apps/web/tsconfig.json --noEmit` | **Pass** (`0` errors) | Clean compile |
| Architecture Check | `pnpm arch:check` | **71** dependency violations (baseline unchanged, `0` new; 838 modules, 3281 dependencies cruised) | Zero violations in `modules/tasks` |
| API Unit Tests | `pnpm --filter @vernoxy-pulse/api test:unit` | **112/112 suites, 964/964 tests passed** (`72.546 s`) | Includes `reopen-task`, `bulk-tasks`, `sprint-reports`, `lexorank`, `epic-rules`, `issue-type-rules` |
| Web Unit Tests | `pnpm --filter @vernoxy-pulse/web test` | **55/55 suites, 143/143 tests passed** (`954 ms`) | Includes `issue-type`, `epic`, `backlog-rank`, `sprint-reports`, `bulk-selection`, `task-quick-reopen` |
| Phase 2 API E2E | `jest --config test/jest-e2e.json --runInBand` (`task-issue-types`, `project-epics`, `task-backlog-rank`, `sprint-reports`, `bulk-tasks`, `task-quick-reopen`) | **6/6 suites, 18/18 tests passed** (`422.723 s`) | Executed against `.env.test` (`pulse_test`) |
| Phase 1 API E2E Regression | `jest --config test/jest-e2e.json --runInBand` (`task-comments`, `task-watchers`, `task-links`, `task-story-points`) | **3/4 passed (12 tests)** in combined run + **`task-watchers` 1/1 passed (5/5 tests, 104.3 s)** in standalone rerun | Combined run hit one transient 5s Prisma interactive `$transaction` timeout inside `addSubTask` under load; standalone rerun passed all 5 assertions cleanly |
| Playwright E2E | `PLAYWRIGHT_BASE_URL=http://localhost:5210 pnpm --filter @vernoxy-pulse/web exec playwright test e2e/jira-phase2.spec.ts e2e/jira-phase1.spec.ts` | **4/4 tests passed** (`2.7 m`, 0 `pageerror`s) | Live Chromium against `.env.test` (`pulse_test`), tested desktop (`1280x800`), tablet (`768x1024`), and mobile (`375x812`) |
| DEV DB Migrations | `dbmate --env-file .env down` ×5 → `dbmate --env-file .env up` | **Pass** (all 5 rolled back ~440–672ms each and re-applied cleanly; **111 applied, 0 pending**) | Verified against DEV DB `.env` only |

---

## 6. Known Limitations & Follow-Ups

- **QA Migrations**: Before deploying `feature/jira-parity-phase-2` to QA, apply the 5 new migrations in Section 2 to QA in order via `dbmate`. (Pre-existing legacy sprints created prior to migration 4 lack historical `sprint_scope_events` rows; the Reports UI automatically shows an informational banner explaining that current totals are displayed.)
- **Generated API Client Types**: Per instructions (`packages/api-client/src/generated` was not regenerated), new Phase 2 endpoints (`task-reopen-quick.api.ts`, `bulk-tasks.api.ts`, `project-epics.api.ts`, `task-issue-type.api.ts`, `projects.api.ts`) use typed `customFetch` wrappers; run `pnpm openapi:export && pnpm api:generate` later when syncing generated client schemas.
- **Prisma `$transaction` Timeout Under Heavy Sequential E2E Contention**: `addSubTask` in `PrismaTaskRepository` runs ~10 statements inside default 5s Prisma transaction settings; when all 4 Phase 1 suites ran sequentially back-to-back on local Windows PostgreSQL, `task-watchers.e2e-spec.ts` once hit a 5s transaction timeout before passing 5/5 standalone. Raising `$transaction(..., { timeout: 15000 })` can be considered if local CI machines experience heavy disk/DB contention.
- **Architecture Baseline**: `pnpm arch:check` exits non-zero with 71 pre-existing baseline violations in other modules (`sales`, `payroll`, `expense`, `performance`, etc.); zero new violations were introduced by Phase 2.
