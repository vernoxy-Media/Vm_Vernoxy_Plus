# Jira-Parity Phase 1 Report (Vernoxy Pulse)

Branch: `feature/jira-parity-phase-1` (merged with `origin/qa` at `82677e7`, **not pushed**, no PR opened).

---

## 1. Features Delivered

All 5 Phase 1 collaboration features specified in `docs/jira-parity-prompt.md` (and extended by commits `7cef609` and `4e808ba`) have been delivered across DB, API, Web UI, realtime events, history logs, notifications, and tests:

1. **Task Comments (`9e30a7b` – `e0f0df9`)**
   - Threaded-lite task & sub-task comments with single-level replies, rich @mention tagging (scoped to mentionable project members / visible assignees), soft-delete (marking deleted parent comments while keeping replies intact), edit tracking (`(edited)`), unified `attachments` uploads (`entity_type` / `entity_id`), and emoji reactions (`task_comment_reactions`).
   - Unified `All` activity tab interleaving comments + task history entries (`task-activity.ts`).
   - ID-only WebSocket events (`task:comment_added`, `task:comment_updated`, `task:comment_deleted`) emitted to project rooms & visible viewer rooms.

2. **Project Labels (`7fa60f7` – `8fc5aaa`)**
   - Project-scoped labels (`project_labels` + `task_label_assignments`), managed by Admin / project PM (`POST/PATCH/DELETE /projects/:id/labels`).
   - Jira-style inline label picker (`TaskLabelPicker`) supporting inline label creation (PM/Admin) and task attachment/detachment (`POST/DELETE /tasks/:id/labels/:labelId` for Admin, PM, assignees, lead, QA).
   - Label chips rendered on board cards, sprint/backlog rows, list view rows, and issue Details; label filtering supported on the project board/backlog and My Tasks filter bar (`GET /tasks/labels/options`).

3. **Watchers (`0656093` – `3d120b2`)**
   - `task_watchers` table with partial active unique index and soft delete, plus non-notifying SQL backfill for open (`stage <> 'completed'`, non-deleted) tasks covering reporter (`created_by`), assignees, lead, and QA assignee.
   - Auto-watch on task creation, comment authoring, @mentions, and assignee/QA additions (removing an assignee does not remove them as watcher; sub-tasks track independent watchers).
   - Permission rule: watching **never** grants browse access; if a user loses project/task visibility, watched tasks disappear from `Watching` without deleting `task_watchers` rows.
   - Deduplicated notification pipeline via `CreateNotificationUseCase`: watchers are notified on stage/status moves (including QA/approve/send-back), new comments (merged with mention audience so `assignee + watcher + @mentioned` yields one mention notification), assignee/QA/lead changes, due-date changes, and issue links; actor is never notified of their own action.
   - UI: eye popover (`Watchers (N)`) in `ProjectIssueView` and `TaskDrawer`, plus **`Watching`** tab on My Tasks showing only watched tasks not assigned to the viewer while keeping the default `Assigned to me` tab strictly assigned-only.

4. **Issue Links (`79c8951` – `56970ae`)**
   - Added nullable `master_lookup.label_inward` column (no `/` string splitting) and seeded `task_link_type` types (`blocks` / `is blocked by`, symmetric `relates to`, `duplicates` / `is duplicated by`, `clones` / `is cloned by`).
   - `task_links` table with self-link check (`source_task_id <> target_task_id`), active uniqueness constraint, bidirectional rendering from single stored link rows, symmetric reverse-duplicate rejection, cross-project linking gated on visibility of both projects, and history + watcher notifications written for **both** linked tasks.
   - Server-computed `is_blocked`, `blocked_by_count`, and `blocked_by_codes` across active non-deleted `"is blocked by"` links whose blocker task is not deleted and not `completed`.
   - Non-blocking UX: stage transitions are **never** blocked by blockers; non-blocking warnings (`"This issue is blocked by ..."`) appear in `HoldReasonModal` and `StageDecisionDialog`.
   - UI: `"Linked issues"` section in `ProjectIssueView` and `TaskDrawer`, parameterised searchable issue picker (`GET /tasks/search`), red blocked badges with tooltips on cards/backlog/list rows, and `"Blocked"` filter chip on `ProjectSprintBoard`.

5. **Story Point Estimate (`f49c6a9` – `0b7b913`)**
   - Nullable `tasks.story_points NUMERIC(5,1)` with `CHECK (story_points IS NULL OR story_points >= 0) NOT VALID` (existing tasks remain `NULL`).
   - Valid range `0` to `999.9` (up to 1 decimal place), allowed on parent tasks and sub-tasks; sprint & backlog totals count **parent tasks only** (`parent_task_id IS NULL`) across `To Do` (`assigned`/`hold`), `In Progress` (`in_progress`/`in_qa`/`requested`), and `Done` (`completed`).
   - Dual API policy after commits `7cef609` and `4e808ba`:
     - **`PATCH /api/v1/admin/tasks/:id`** stays **Admin & project PM only** (`TaskManagementGuard` + `ManagerScopeService`).
     - **`PATCH /api/v1/tasks/:id/story-points`** allows **Admin, the project's PM, task assignees, task lead, and QA assignee** (same collaboration policy as labels) to set or clear `"Story point estimate"` inline on non-completed tasks.
     - Both endpoints validate `0..999.9`, lock approved (`completed`) tasks, write `"Story points: X → Y"` (`None` when empty) to `activity_logs`, emit `task:updated`, and send zero notifications.
   - UI: Field label **`"Story point estimate"`** in `ProjectIssueView`, `TaskDrawer`, and `TaskFormModal` (including sub-task drafts); grey/blue/green sprint & backlog point lozenges **without** an `"SP"` caption (tooltips: `"To Do / In Progress / Done: X of Y story points"`); grey card/row badges (hidden when empty); `Escape` key propagation fix (`0b7b913`) so cancelling inline story point editing no longer closes `TaskIssuePanel`.

Nothing in Phase 1 scope was dropped or left unfinished.

---

## 2. Migrations Added (Apply Manually to QA DB Before Deploy, In Order)

Apply all 5 migrations sequentially to QA via `dbmate` **before** deploying the Phase 1 API/Web build:

| Order | Migration File | Tables / Columns Added & Modified | Reversible (`-- migrate:down`) |
| --- | --- | --- | --- |
| 1 | `database/migrations/20261201102344_task_comments.sql` | Creates `task_comments` (`comment_id`, `task_id`, `parent_comment_id`, `author_emp_id`, `body`, `mentioned_emp_ids`, `is_edited`, `edited_at`, `legacy_discussion_id`, soft-delete & audit cols), creates `task_comment_reactions` (`reaction_id`, `comment_id`, `employee_id`, `emoji`, audit cols), migrates legacy discussions/attachments | Yes |
| 2 | `database/migrations/20261201111343_task_labels.sql` | Creates `project_labels` (`label_id`, `project_id`, `name`, `color`, `description`, audit cols) and `task_label_assignments` (`assignment_id`, `task_id`, `label_id`, audit cols) | Yes |
| 3 | `database/migrations/20261208110910_task_watchers.sql` | Creates `task_watchers` (`task_watcher_id`, `task_id`, `employee_id`, `added_by`, audit cols + partial unique index `ux_task_watchers_active`); backfills open (`stage <> 'completed'`, `deleted_at IS NULL`) task watchers (reporter, assignees, lead, QA) without notifications | Yes |
| 4 | `database/migrations/20261208115232_task_links.sql` | Adds nullable `master_lookup.label_inward varchar(150)`; seeds 4 `task_link_type` lookup rows (`blocks`, `relates_to`, `duplicates`, `clones`); creates `task_links` (`task_link_id`, `source_task_id`, `target_task_id`, `link_type_id`, audit cols, self-link check & active unique index) | Yes |
| 5 | `database/migrations/20261208121912_task_story_points.sql` | Adds nullable `tasks.story_points NUMERIC(5,1)` and `CHECK (story_points IS NULL OR story_points >= 0) NOT VALID` | Yes |

*(DEV DB verification of `pnpm db:migrate` → `pnpm db:rollback` → `pnpm db:migrate` on the latest migration is logged in `logs/phase-1/db-migrate-rollback.log`; earlier feature migrations had their up/down cycle verified as each feature was built.)*

---

## 3. New & Changed Endpoints and Socket Events

### Task Collaboration Controller (`@Controller('tasks')`, base `/api/v1/tasks`)
- `GET /api/v1/tasks/link-types` — list active `task_link_type` options (declared before `:id` routes).
- `GET /api/v1/tasks/search?q=&project_id=&exclude_id=` — parameterised search over tasks in projects visible to the caller (max 20, declared before `:id` routes).
- `GET /api/v1/tasks/labels/options` — distinct active label names visible to the user across projects.
- `GET /api/v1/tasks/:id/links` — grouped outward/inward links (`task_link_id`, target key/title/stage/priority/assignee/project).
- `POST /api/v1/tasks/:id/links` — create link `{ link_type_id, target_task_id, direction }` (`emit` `task:links-changed` to both tasks' audiences, history + notifications on both tasks).
- `DELETE /api/v1/tasks/:id/links/:linkId` — soft-delete link (history on both tasks, emits `task:links-changed`).
- `GET /api/v1/tasks/:id/watchers` — `{ watchers, is_watching, can_manage }`.
- `GET /api/v1/tasks/:id/watchers/candidates` — eligible people who can see the project/task (PM/Admin only).
- `POST /api/v1/tasks/:id/watchers/me` & `DELETE /api/v1/tasks/:id/watchers/me` — idempotent self-watch / self-unwatch (emits `task:watchers-changed`).
- `POST /api/v1/tasks/:id/watchers` (`{ employee_id }`) & `DELETE /api/v1/tasks/:id/watchers/:employeeId` — PM/Admin manage watchers (emits `task:watchers-changed`).
- **`PATCH /api/v1/tasks/:id/story-points`** — `{ story_points: number | null }` (commit `4e808ba`): allowed for Admin, project PM, assignees, lead, or QA on non-completed tasks; writes `"Story points: X → Y"` history, emits `task:updated`, zero notifications.
- `POST /api/v1/tasks/:id/labels` & `DELETE /api/v1/tasks/:id/labels/:labelId` — attach/detach project labels (`emit` `task:labels_updated`).
- `GET /api/v1/tasks/:id/mentionable` — mentionable team list.
- `GET /api/v1/tasks/:id/comments`, `POST /api/v1/tasks/:id/comments`, `PATCH /api/v1/tasks/:id/comments/:commentId`, `DELETE /api/v1/tasks/:id/comments/:commentId`, `POST /api/v1/tasks/:id/comments/:commentId/reactions` — emits ID-only `task:comment_added`, `task:comment_updated`, `task:comment_deleted`.

### Admin Tasks / My Tasks / Projects Controllers (Extended Additive Only)
- `PATCH /api/v1/admin/tasks/:id` — accepts optional `story_points` (remains restricted to **Admin & project PM** via `TaskManagementGuard` + `ManagerScopeService`).
- `GET /api/v1/my-tasks/board?watching=true&label=...` — adds `watching` scope filter returning watched tasks not assigned to the viewer (filtered by current task visibility), plus `label` filter; returns `story_points`, `labels`, `is_blocked`, `blocked_by_count`, `blocked_by_codes`.
- `GET /api/v1/projects/:id/sprints` & `POST/PATCH /api/v1/projects/:id/sprints` — each sprint includes `points_total`, `points_todo`, `points_in_progress`, `points_done` (parent tasks only).
- `GET /api/v1/projects/:id/backlog/summary` — returns `{ total_tasks_count, points_total, points_todo, points_in_progress, points_done }` for backlog parent tasks.
- `POST /api/v1/projects/:id/tasks` & `POST /api/v1/projects/:id/tasks/:taskId/sub-tasks` & `GET /api/v1/projects/:id/tasks` — accept/return optional `story_points`, `labels`, `is_blocked`, `blocked_by_count`, `blocked_by_codes` without changing existing fields or array shapes.
- `GET/POST/PATCH/DELETE /api/v1/projects/:id/labels` — CRUD for project labels (PM/Admin), emitting `project:labels_updated`.

---

## 4. New & Changed UI Screens

- **`ProjectIssueView`** (`apps/web/src/features/projects/components/ProjectIssueView.tsx`, shared by Project Workspace and My Tasks `TaskIssuePanel`) & **`TaskDrawer`** (`apps/web/src/features/tasks/components/TaskDrawer.tsx`):
  - Header Watchers eye button & popover (`TaskWatchersPopover.tsx`) with self-toggle + PM/Admin watcher add/remove.
  - Inline `"Labels"` picker (`TaskLabels.tsx`), `"Story point estimate"` inline editor with chips `1 2 3 5 8 13 21` (`StoryPointsField.tsx`, Enter/blur save, Esc cancel), `"Linked issues"` section (`TaskLinksSection.tsx`) with type selector + searchable issue picker, `"Blocked"` header pill, non-blocking blocker warnings in `HoldReasonModal` and `StageDecisionDialog`, and threaded `All | Comments | History | Work log` activity tabs (`TaskComments.tsx`).
- **`ProjectSprintBoard`** (`apps/web/src/features/projects/components/ProjectSprintBoard.tsx`) & **`ProjectDetailsDrawer`**:
  - `"Blocked"` filter chip, `"Labels"` modal & dropdown filter, red blocked indicators + grey story-point badges on board cards and backlog rows (`StoryPointsBadge.tsx`), and grey/blue/green story point lozenges (no `"SP"` caption) in sprint headers, sprint containers, and Backlog header.
- **`MyTasksPage` / `TaskCard` / `TaskListView` / `TaskFiltersBar` / `TaskFormModal`**:
  - `"Assigned to me"` / `"Watching"` scope tabs (`MyTasksPage.tsx`), `"Filter by label"` dropdown, story point & blocked badges on Kanban cards and list/sub-task rows, and optional `"Story point estimate"` input + quick chips (main task + sub-task drafts) in `TaskFormModal.tsx`.

### Screenshots (Captured in Live Chromium Run)
- `logs/phase-1/screenshots/issue-view-phase1.png` — Project issue view with Watchers (`2`), `Blocked` pill, `Linked issues` (`is blocked by`), `Labels`, `Story point estimate`, and `All` activity tab.
- `logs/phase-1/screenshots/backlog-and-lozenges.png` — Sprint header & container story point lozenges (`5 | 0 | 0`, no `"SP"` caption, excluding 13 SP sub-task), `"Blocked"` filter chip, labels, and row badges.
- `logs/phase-1/screenshots/my-tasks-watching.png` — My Tasks `Watching` tab displaying non-assigned watched tasks.
- `logs/phase-1/screenshots/assignee-story-points.png` — Assignee (`PW Assignee`) inline editing `"Story point estimate"` to `5` via `PATCH /api/v1/tasks/:id/story-points` inside `TaskIssuePanel`, showing `Story points: None → 5` in `History` and updated `5` card badge.

---

## 5. Tests Added & Verification Logs

### Tests Added / Extended on `feature/jira-parity-phase-1`
- **API Unit Specs** (`apps/api/src/modules/`):
  - Comments & Audience: `task-comment-rules.spec.ts`, `task-comments.use-cases.spec.ts`, `task-audience.service.spec.ts`, `prisma-task-comment.repository.spec.ts`, `task-collaboration.controller.spec.ts`
  - Labels: `manage-labels.use-cases.spec.ts`
  - Watchers: `task-watcher-rules.spec.ts`, `manage-task-watchers.use-case.spec.ts`, `push-rules.spec.ts`
  - Issue Links: `task-link-rules.spec.ts`, `manage-task-links.use-case.spec.ts`
  - Story Points & Collaboration Policy: `story-points.spec.ts`, `update-task.story-points.spec.ts`, `update-task-story-points.use-case.spec.ts`, `issue-collaboration-policy.spec.ts`
- **API E2E Specs** (`apps/api/test/`):
  - `task-comments.e2e-spec.ts`
  - `task-watchers.e2e-spec.ts`
  - `task-links.e2e-spec.ts`
  - `task-story-points.e2e-spec.ts`
- **Web Unit Specs** (`apps/web/src/features/`):
  - `task-activity.spec.ts`, `task-labels.spec.ts`, `task-links.spec.ts`, `story-points.spec.ts`, `notification-link.spec.ts`
- **Playwright UI E2E Spec** (`apps/web/e2e/`):
  - `apps/web/e2e/jira-phase1.spec.ts`

### Raw Log Inventory (`logs/phase-1/`)
| Command / Scope | Result | Raw Log Path | Notes |
| --- | --- | --- | --- |
| Workspace Lint (`pnpm -r lint`) | Pass (0 errors across `api-client`, `api`, `web`) | `logs/phase-1/lint.log` | Ran after final UI edit (`0b7b913`). Used `pnpm -r` because `turbo.exe` cannot run under the sandbox/VC++ setup noted in `scripts/dev-local.ps1`. |
| Architecture Check (`pnpm arch:check`) | Before: `71` · After: **`71`** (`0` new, `0` in `modules/tasks`) | `logs/phase-1/arch-check-before.log`, `logs/phase-1/arch-check-after.log` | Cruised 805 modules, 3127 dependencies after final edit. |
| Full API Unit Suite (`pnpm --filter @vernoxy-pulse/api test:unit`) | **103/103 suites, 928/928 tests passed** | `logs/phase-1/api-unit.log` | Ran unsandboxed so local Express/supertest specs (`attachments.controller.spec.ts`, `gzip.middleware.http.spec.ts`) also bound localhost cleanly; `apps/api/src` had zero changes afterwards. |
| Phase 1 API E2E Suites (`pnpm --filter @vernoxy-pulse/api test:e2e -- task-comments... task-watchers... task-links... task-story-points...`) | **4/4 suites, 17/17 tests passed** | `logs/phase-1/api-e2e-phase1.log` | Against `.env.test` (`vernoxy_pulse_test`); `apps/api` had zero changes afterwards. |
| Web Unit Suite (`pnpm --filter @vernoxy-pulse/web test`) | **49/49 suites, 119/119 tests passed** | `logs/phase-1/web-test.log` | Ran after final UI edit (`0b7b913`). |
| Full Workspace Build (`pnpm -r build`) | Pass (`api-client`, `nest build`, `tsc && vite build` in 9.12s) | `logs/phase-1/build.log` | Ran after final UI edit (`0b7b913`). |
| DEV DB Migrate → Rollback → Migrate | Pass (rollback 426.34ms, re-apply 461.36ms) | `logs/phase-1/db-migrate-rollback.log` | Executed against personal DEV DB (`.env`). |
| Playwright Live Click-Through (`jira-phase1.spec.ts`) | **2/2 tests passed (1.3m)** | `logs/phase-1/playwright-jira-phase1.log` | Live API (`PORT=3199`, `.env.test`) + Vite (`5199`) in Chromium; zero uncaught `pageerror`s. |

---

## 6. Section 1 Regression Checklist Results

| Regression Area (`docs/jira-parity-prompt.md` Section 1) | Verification Performed | Outcome |
| --- | --- | --- |
| Task stage flow (`assigned` → `in_progress` → `hold` → `in_qa` → `requested` → `completed`, non-blocking hold dialog warning) | `task-comments`, `task-watchers`, `task-links`, `task-story-points` API E2E suites + live Chromium `Start` & `On hold` blocker-warning click-through (`jira-phase1.spec.ts`) | Pass |
| Sub-tasks & parent exclusion from sprint/backlog point totals (`parent_task_id`) | API unit/E2E (`task-story-points.e2e-spec.ts` with 13/21 SP sub-tasks) + live UI board/backlog lozenge check (`PW1-SUB` 13 SP excluded from sprint `5` total) | Pass |
| Work session / timer flow & completed-task integrity triggers | `task-comments`, `task-links`, `task-watchers` completed-task immutability E2E assertions (`updated_at` / `row_version` unchanged) | Pass |
| Sprints (`create`, `points_*` totals, sprint/backlog separation) | `task-story-points.e2e-spec.ts` + `projects.controller.spec.ts` + live Project Board sprint switcher & Backlog tab click-through | Pass |
| Bugs & Project Workspace tabs (`Bugs`, `Discussion`, `Activity`, `Summary`) | Live navigation click-through in Chromium across all Project Workspace tabs inside `ProjectDetailsDrawer` (`jira-phase1.spec.ts`) | Pass |
| My Tasks assigned-only default & Project visibility rules | `task-watchers.e2e-spec.ts` (losing PM access hides from `Watching`), `task-links.e2e-spec.ts` (`GET /tasks/search` hides secret project), and live Chromium PM/Assignee My Tasks + secret search checks | Pass |
| Notifications & push rules | API unit specs (`task-audience.service.spec.ts`, `push-rules.spec.ts`, `update-task.story-points.spec.ts` / E2E zero-notif check) | Pass |
| Other modules (Sales/CRM, HR, Attendance, Leave, Expense, Payroll, Recruitment) | All existing module unit specs included in `103/103` (`928/928`) API unit run & `49/49` Web unit run (no files touched outside Tasks/Projects/Push/Notifications) | Pass |

---

## 7. Known Limitations, Risks & Follow-Ups

- **QA Database Migrations**: The 5 migrations listed in Section 2 must be executed by hand against QA before deploy. Because migration #5 uses `NOT VALID` on `ck_tasks_story_points_non_negative`, pre-existing QA rows with legacy test data will not fail migration.
- **Pre-existing Architecture Baseline**: `pnpm arch:check` exits non-zero (`71`) due to 71 pre-existing violations in unrelated modules (`sales`, `payroll`, `expense`, `performance`, `projects`, etc.). Zero new violations were introduced (`71` before → `71` after), and `apps/api/src/modules/tasks` remains at `0` violations.
- **TURBO Binary Fallback on Local Windows Host**: `pnpm lint` / `pnpm build` (which invoke `turbo`) hit local Turbo auth/VC++ environment constraints; all workspace `lint` and `build` scripts were executed directly via `pnpm -r`.
- **Orval OpenAPI Client Types**: Frontend TypeScript definitions were extended locally (`ProjectTaskItem`, `SprintItem`, `ProjectBacklogSummary`, `TaskDetailDto & { story_points?: number | null }`); running `pnpm openapi:export && pnpm api:generate` can be scheduled later when syncing generated client schemas.
- **My Tasks Summary Strip vs Watching Tab**: The top summary strip on `MyTasksPage` (`GetMySummaryUseCase`) continues to reflect assigned task counts even when switching to the `Watching` tab (matches existing My Tasks scope rules; can be split or captioned in a later UX pass if desired).
