# Phase 2 Plan: Scrum Essentials + Jira-Style Quick Tasks (Vernoxy Pulse)

Branch: `feature/jira-parity-phase-2` (created from `origin/develop`)  
Status: **Approved** (with user decisions & corrections incorporated below)

---

## 1. Current State Summary

### Core Entities & Flows Today
- **Tasks (`tasks`, `task_assignees`, `activity_logs`)**:
  - Stages (`task_stage` enum): `assigned` (To Do) → `in_progress` (In Progress) → `hold` (On Hold, `hold_reason` required) → `in_qa` (In QA, when `qa_assignee_id` is set) → `requested` (In Review) → `completed` (Done).
  - Sources (`tasks.source`): `'personal' | 'project' | 'quick'`.
  - Hierarchy: `parent_task_id` (1-level sub-tasks; `has_sub_tasks` flag; sub-task stage changes cascade to parent in `PrismaTaskRepository.moveStage`).
  - Phase 1 fields on `tasks`: `story_points` (`NUMERIC(5,1)`), `task_comments`, `project_labels` + `task_label_assignments`, `task_watchers`, `task_links`.
  - **DB integrity trigger (`fn_tasks_integrity` in `20261117190000_task_integrity_in_qa_stage.sql`)**:
    - Validates `task_type_id` against `master_lookup` (`lookup_type = 'task_type'`).
    - Auto-increments `row_version`.
    - **Locks `completed` tasks**: raises an exception on *any* `UPDATE` where `OLD.stage = 'completed'` (both `completed -> completed` edits and `completed -> <other>` stage moves).
    - Enforces `self_approved = true` when an assignee approves their own `requested -> completed` transition.
  - **History & Activity**: Consolidated into `activity_logs` (`entity_type = 'TASK' | 'PROJECT' | 'BUG'`).
  - **Notifications & Realtime**: `CreateNotificationUseCase` (`notifications/public-api.ts`) + `notificationLink` (`push-rules.ts`) / `notificationPath` (`notification-link.ts`). Socket.IO via `EventsService` (`emitToBoard`, `emitToProject(projectId, ...)`, `emitToUser(empId, ...)`).

### Per-Feature Current State
1. **2.1 Issue Types**: `tasks.task_type_id` references `master_lookup` (`lookup_type = 'task_type'`: Development, Requirement Gathering, Documentation, Testing, Debug, Other), which is a **work category**, not Jira issue type. All UI cards (`TaskCard`, `ProjectSprintBoard`, `ProjectIssueView`, `ProjectTimelineView`) render a single blue check icon for parent tasks and a branch icon for sub-tasks (`parent_task_id`).
2. **2.2 Epics**: No epic table or `tasks.epic_id` exists. `ProjectTimelineView` renders Project → Sprints/Backlog → Tasks → Bugs only.
3. **2.3 Backlog Ranking**: `tasks` has no `rank` column. `PrismaProjectRepository.getSprintTasks` orders by `created_at DESC`; `PrismaTaskRepository.queryBoardCards` orders by `created_at DESC, task_id DESC`. `ProjectSprintBoard` Backlog supports dragging rows between sprint/backlog containers (`DropGroup`), not reordering within a list.
4. **2.4 Sprint Reports**: `project_sprints` has `sprint_id`, `project_id`, `sprint_name`, `start_date`, `end_date`, `sprint_goal`, `status` (`planned | active | completed`), and computed `points_*` totals, but **no** `started_at` / `completed_at` timestamps and **no** `sprint_scope_events` table. Starting a sprint is a single click (`PATCH /projects/:id/sprints/:sprintId` with `{ status: 'active' }`) without a Jira-style start dialog. `ProjectDetailsDrawer` (`ProjectWorkspaceNav`) has no `Reports` section. Existing dashboard charts (`apps/web/src/features/projects/components/dashboard/`) are responsive pure-SVG components.
5. **2.5 Bulk Edit**: Neither `ProjectSprintBoard` Backlog nor `TaskListView` has multi-select checkboxes, shift-click range selection, a sticky bulk action bar, or a bulk update API.
6. **2.6 Quick Tasks + Reopen**:
   - `POST /api/v1/my-tasks/quick-task` (`CreateTaskDto`) sets `source = 'quick'`, `project_id = null`, `assignee_ids = [empId]`. `QuickTaskModal` opens `TaskFormModal(mode='quick')`, which requires `allocated_minutes` and `task_type_id` (work category) and hides project/assignee/story-points.
   - `MoveTaskStageUseCase` grants `isApprover` only to Admin or `project_manager_id` — **not** to the task's reporter (`created_by`).
   - `GetTaskDetailUseCase` does not grant view access to `created_by` if they are not an assignee/lead/PM/QA/Admin.
   - `fn_tasks_integrity` blocks all transitions out of `completed`, so Reopen is currently impossible at both API and DB layers.

---

## 2. Database Changes (Additive Migrations via `dbmate`, DEV DB Only)

All new CHECK constraints on existing tables will use `NOT VALID`. All new tables will include audit/soft-delete columns (where mutable), `fn_prevent_hard_delete`, `fn_prevent_truncate`, `fn_handle_update_audit` (where mutable), and `GRANT SELECT, INSERT, UPDATE ON ... TO pulse_app` + sequence grants. Each migration will have a complete `-- migrate:down` and zero notifications on backfills.

### Feature 2.1 — Issue Types
- **Migration 1 (`*_task_issue_types.sql`)**:
  - Seed `master_lookup` (`lookup_type = 'issue_type'`) with:
    - `story` (`Story`, `sort_order = 10`)
    - `task` (`Task`, `sort_order = 20`)
    - `bug` (`Bug`, `sort_order = 30`)
    *(Using `ON CONFLICT (lookup_type, code) WHERE deleted_at IS NULL DO NOTHING`.)*
  - `ALTER TABLE tasks ADD COLUMN IF NOT EXISTS issue_type_id integer NULL;`
  - `ALTER TABLE tasks ADD CONSTRAINT fk_tasks_issue_type_id FOREIGN KEY (issue_type_id) REFERENCES master_lookup(lookup_id);`
  - Partial index: `CREATE INDEX ix_tasks_issue_type_id ON tasks (issue_type_id) WHERE deleted_at IS NULL AND issue_type_id IS NOT NULL;`
  - Trigger update (`fn_tasks_integrity`): if `NEW.issue_type_id IS NOT NULL`, validate it references an active, non-deleted `master_lookup` row with `lookup_type = 'issue_type'`.
  - No backfill required: existing `NULL` parent tasks derive as `Task`, and rows with `parent_task_id IS NOT NULL` derive as `Sub-task`.

### Feature 2.2 — Epics
- **Migration 2 (`*_project_epics.sql`)**:
  - Create table `project_epics`:
    - `epic_id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY`
    - `project_id integer NOT NULL REFERENCES projects(project_id)`
    - `epic_key varchar(30) NOT NULL` (e.g. `<PROJECT_NO>-E1`)
    - `name varchar(150) NOT NULL`
    - `summary text NULL`
    - `color varchar(20) NOT NULL DEFAULT '#6554C0'`
    - `start_date date NULL`, `due_date date NULL`
    - `status_category varchar(20) NOT NULL DEFAULT 'todo'` (`CHECK (status_category IN ('todo', 'in_progress', 'done'))`)
    - `owner_emp_id integer NULL REFERENCES employees(emp_id)`
    - `row_version integer NOT NULL DEFAULT 1`
    - `created_at timestamptz NOT NULL DEFAULT clock_timestamp()`, `created_by integer NULL REFERENCES employees(emp_id)`, `updated_at timestamptz NULL`, `updated_by integer NULL REFERENCES employees(emp_id)`, `deleted_at timestamptz NULL`, `deleted_by integer NULL REFERENCES employees(emp_id)`
    - Constraints: `ck_project_epics_name_non_blank`, `ck_project_epics_dates CHECK (start_date IS NULL OR due_date IS NULL OR start_date <= due_date)`, `ck_project_epics_soft_delete`.
    - Indexes: `ux_project_epics_project_key ON project_epics (project_id, epic_key) WHERE deleted_at IS NULL`, `ix_project_epics_project_active ON project_epics (project_id) WHERE deleted_at IS NULL`.
    - Triggers: `trg_prevent_hard_delete_project_epics`, `trg_prevent_truncate_project_epics`, `trg_handle_update_audit_project_epics`.
  - Add column on `tasks`:
    - `ALTER TABLE tasks ADD COLUMN IF NOT EXISTS epic_id integer NULL REFERENCES project_epics(epic_id);`
    - `CREATE INDEX ix_tasks_epic_id ON tasks (epic_id) WHERE deleted_at IS NULL AND epic_id IS NOT NULL;`
    - Add `CHECK (parent_task_id IS NULL OR epic_id IS NULL) NOT VALID` (`ck_tasks_subtask_no_epic`) so sub-tasks cannot hold their own `epic_id`.

### Feature 2.3 — Backlog Ranking
- **Migration 3 (`*_task_backlog_rank.sql`)**:
  - `ALTER TABLE tasks ADD COLUMN IF NOT EXISTS rank varchar(64) NULL;`
  - Backfill existing non-deleted tasks per `(project_id, sprint_id)` in current display order (`created_at DESC, task_id DESC`) using generated evenly-spaced LexoRank keys so nothing jumps on screen after migration. Disable `trg_tasks_integrity` during backfill and run `SET CONSTRAINTS ALL IMMEDIATE;` before re-enabling (same pattern as `20261117170000_stop_timers_on_finished_tasks.sql`), with zero notifications.
  - **No fixed default rank** (`rank` has no fixed `'n'` default): whenever a task is created or moved into a list without neighbours, the API computes a new LexoRank **after the last task** in that `(project_id, sprint_id)` list (new issues append to the bottom, like Jira).
  - Index: `CREATE INDEX ix_tasks_project_sprint_rank ON tasks (project_id, sprint_id, rank ASC, task_id ASC) WHERE deleted_at IS NULL;`

### Feature 2.4 — Sprint Reports
- **Migration 4 (`*_sprint_reports.sql`)**:
  - Alter `project_sprints`:
    - `ADD COLUMN IF NOT EXISTS started_at timestamptz NULL`
    - `ADD COLUMN IF NOT EXISTS completed_at timestamptz NULL`
    - Best-effort backfill: for existing `status = 'completed'` sprints set `completed_at = COALESCE(updated_at, end_date::timestamptz)` and `started_at = COALESCE(created_at, start_date::timestamptz)`; for `status = 'active'` set `started_at = COALESCE(updated_at, created_at)`.
  - Create table `sprint_scope_events`:
    - `event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY`
    - `sprint_id integer NOT NULL REFERENCES project_sprints(sprint_id)`
    - `task_id integer NOT NULL REFERENCES tasks(task_id)`
    - `event_type varchar(30) NOT NULL CHECK (event_type IN ('added', 'removed', 'completed', 'reopened', 'points_changed'))`
    - `old_points numeric(5,1) NULL`
    - `new_points numeric(5,1) NULL`
    - `occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()`
    - `actor_emp_id integer NULL REFERENCES employees(emp_id)`
    - Indexes: `ix_sprint_scope_events_sprint_time ON sprint_scope_events (sprint_id, occurred_at ASC, event_id ASC)`, `ix_sprint_scope_events_task ON sprint_scope_events (task_id, occurred_at ASC)`.
    - Append-only triggers: `fn_prevent_hard_delete`, `fn_prevent_truncate`, and append-only update/delete guard (mirroring `task_history`).

### Feature 2.5 — Bulk Edit
- No schema changes required. Reuses `tasks`, `task_assignees`, `task_label_assignments`, `activity_logs`, and `sprint_scope_events`.

### Feature 2.6 — Quick Tasks + Reopen
- **Migration 5 (`*_task_reopen_integrity.sql`)**:
  - Replace `fn_tasks_integrity()` (`20261117190000_task_integrity_in_qa_stage.sql`) so:
    - `OLD.stage = 'completed' AND NEW.stage = 'in_progress'` is **allowed** (Reopen), clearing `NEW.completed_at := NULL`, `NEW.completed_by := NULL`, `NEW.self_approved := false`.
    - `OLD.stage = 'completed' AND NEW.stage NOT IN ('completed', 'in_progress')` still raises `'Approved task is locked and cannot be moved to any other stage'`.
    - `OLD.stage = 'completed' AND NEW.stage = 'completed'` continues to lock all edits, **except** allowing ONLY these two system maintenance updates on completed tasks: clearing `epic_id` (to `NULL` when its epic is deleted) and updating `rank`. Every other field on completed tasks stays strictly locked.
    - Preserves all existing `in_qa`, `hold_reason`, `requested_at`, `self_approved`, and `issue_type_id`/`task_type_id` guards.

*(Note: `apps/api/prisma/schema.prisma` will have ONLY our new models and columns added manually after `pnpm db:pull` inspection — never commit a raw full pull.)*

---

## 3. API Endpoints & Permission Rules

All endpoints use base path `/api/v1`, `JwtAuthGuard`, class-validator + Swagger DTOs, RFC 7807 `problem+json` via `tasks-error.mapper.ts`, write `activity_logs` (except ranking), emit `EventsService` WebSocket events, and trigger `CreateNotificationUseCase` where specified.

### Feature 2.1 — Issue Types
- `GET /api/v1/master-data/lookups?type=issue_type` (existing master-data endpoint) — **Auth**: any authenticated user.
- Extend `CreateTaskDto`, `CreateManagedTaskDto`, `CreateProjectTaskDto`, `UpdateTaskDto` with optional `issue_type_id?: number | null`.
  - **Rule**: Sub-tasks (`parent_task_id != null`) reject explicit `issue_type_id` changes and always serialize `issue_type_code = 'subtask'`, `issue_type_label = 'Sub-task'`. Parent tasks default to `task` when `issue_type_id` is `NULL`.
- `PATCH /api/v1/tasks/:id/issue-type` (`{ issue_type_id: number | null }`) — inline change from issue view.
  - **Permission**: Admin, project PM, assignees, lead, or QA assignee (`canEditIssueCollaborationFields`, same as story points/labels) on non-completed tasks; rejects sub-tasks (`400`). Writes `"Issue type: X → Y"` to `activity_logs`, emits `task:updated`.
- Extend `GET /my-tasks/board`, `GET /admin/tasks/board`, `GET /projects/:id/tasks`, `GET /tasks/search`, `GET /tasks/:id/links`, `GET /my-tasks/:id`, `GET /admin/tasks/:id`:
  - Return `issue_type_id`, `issue_type_code`, `issue_type_label`.
  - Support `?issue_type_id=` and `?issue_type=` query filter on `/my-tasks/board` and `/admin/tasks/board`.

### Feature 2.2 — Epics
- `GET /api/v1/projects/:id/epics` — list active epics of the project with rolled-up counts (`total_issues`, `done_issues`, `points_total`, `points_done`, `points_todo`, `points_in_progress`).
  - **Permission**: `ProjectAccessService.assertMember(id, empId)` (Admin, PM, or project member).
- `GET /api/v1/projects/:id/epics/:epicId` — epic detail + visible child issues list.
  - **Permission**: `assertMember(id, empId)`; child issues filtered by project visibility (`seesEverything` for Admin/PM, else assigned/QA/reporter).
- `POST /api/v1/projects/:id/epics` (`{ name, summary?, color?, start_date?, due_date?, status_category?, owner_emp_id? }`) — auto-generates `epic_key`.
  - **Permission**: `assertManager(id, empId)` (**Admin and project PM only**). Emits `project:epics_updated`.
- `PATCH /api/v1/projects/:id/epics/:epicId` — update epic fields / status category.
  - **Permission**: `assertManager(id, empId)` (**Admin and project PM only**). Emits `project:epics_updated`.
- `DELETE /api/v1/projects/:id/epics/:epicId` — soft-delete epic and unlink its tasks (`epic_id = null`), writing `"Epic removed: <key> (epic deleted)"` to `activity_logs` for each unlinked task. Never deletes tasks.
  - **Permission**: `assertManager(id, empId)` (**Admin and project PM only**). Emits `project:epics_updated` + `task:updated`.
- `PATCH /api/v1/tasks/:id/epic` (`{ epic_id: number | null }`) — assign or clear epic on a task (must belong to the same `project_id`; rejects sub-tasks with `400`; rejects `completed` tasks with `409`).
  - **Permission**: `canEditIssueCollaborationFields` (**Admin, project PM, assignees, lead, QA**) — same policy as story points & labels. Writes `"Epic: X → Y"` to `activity_logs`, emits `task:updated`.
- Extend `CreateProjectTaskDto`, `CreateManagedTaskDto`, `UpdateTaskDto` to accept optional `epic_id?: number | null`.
- Extend board/task/project-task payloads (`TaskBoardCard`, `TaskEntity`, `ProjectTaskEntity`) with `epic_id`, `epic_key`, `epic_name`, `epic_color` (for sub-tasks, derived from parent's epic). Add `?epic_id=` filter on `/my-tasks/board` and `/admin/tasks/board`.

### Feature 2.3 — Backlog Ranking
- `POST /api/v1/projects/:id/tasks/rank` (`{ task_id: number, sprint_id?: number | null, before_task_id?: number | null, after_task_id?: number | null }`)
  - **Permission**: `assertManager(id, empId)` (**Admin and project PM** — matching existing `PATCH /projects/:id/tasks/:taskId/sprint`).
  - **Behavior**: Runs inside a transaction locking the `(project_id, target_sprint_id)` rows (`FOR UPDATE`), moves `task_id` (and its sub-tasks) to `sprint_id` if changed (writing `sprint_scope_events` if sprint changed), computes LexoRank midpoint between current DB `rank` of `before_task_id` and `after_task_id` (supporting top/bottom moves when one neighbour is null, and automatic list rebalancing if keys collide or exceed max length), updates `tasks.rank` without writing `activity_logs`, emits `task:ranked` / `task:updated` to project room.
- Extend `getSprintTasks` and `queryBoardCards` ordering to `ORDER BY t.rank ASC NULLS LAST, t.created_at DESC, t.task_id DESC`, and include `rank` in card/task responses.

### Feature 2.4 — Sprint Reports
- `POST /api/v1/projects/:id/sprints/:sprintId/start` (`{ sprint_name?, start_date?, end_date?, sprint_goal? }`) — Jira-style start dialog endpoint (also supported if `PATCH /projects/:id/sprints/:sprintId` transitions `planned -> active`).
  - **Permission**: `assertManager(id, empId)` (**Admin and project PM**).
  - **Behavior**: Validates no other active sprint exists in the project, sets `status = 'active'`, `started_at = now()`, records initial `'added'` `sprint_scope_events` for every parent task currently in the sprint, writes `activity_logs`, emits `sprint:updated`.
- Update all sprint/completion/story-points paths to append `sprint_scope_events`:
  - `createTask` / `createProjectTask` with `sprint_id` on an active sprint → `'added'`.
  - `moveTaskToSprint` / `rank` sprint move / bulk sprint move → `'removed'` from old active sprint, `'added'` to new active sprint.
  - `completeSprint` → `'removed'` (or carry-over) on completing sprint + `'added'` if moved to an active sprint; sets `project_sprints.completed_at = now()`.
  - `moveStage` to `completed` → `'completed'`; Reopen (`completed -> in_progress`) → `'reopened'`.
  - `updateTask` / `updateTaskStoryPoints` / bulk story points when in an active sprint → `'points_changed'` (`old_points`, `new_points`).
- `GET /api/v1/projects/:id/reports/sprint/:sprintId?metric=points|count` — returns Burndown series (daily remaining vs ideal guideline, scope-change markers, Saturdays/Sundays + active `company_holidays` shaded), Sprint Report buckets (`completed`, `not_completed`, `removed`, `added_after_start` with `*` flag), and `has_historical_events` / `reports_available_from` honesty banner metadata. Story point totals count **parent tasks only** (`parent_task_id IS NULL`), same rule as Phase 1.
  - **Permission**: `assertMember(id, empId)` — visible read-only to all project members (same data for everyone); only PM/Admin can start/complete sprints.
- `GET /api/v1/projects/:id/reports/velocity` — returns last 7 completed sprints with `committed_points` vs `completed_points` (and issue counts, **parent tasks only**) + honesty metadata for pre-migration sprints.
  - **Permission**: `assertMember(id, empId)` — visible read-only to all project members.

### Feature 2.5 — Bulk Edit
- `POST /api/v1/tasks/bulk/preview` (`{ task_ids: number[], updates: BulkTaskUpdatesDto, action?: 'update' | 'delete' }`)
  - Returns per-item eligibility (`will_update` / `will_skip` + reason) without mutating DB.
- `POST /api/v1/tasks/bulk` (`{ task_ids: number[], updates?: BulkTaskUpdatesDto, action?: 'update' | 'delete' }`)
  - **Limits**: 1 to 200 `task_ids` per request (`@ArrayMaxSize(200)`).
  - **Supported operations**: `assignee_ids`, `stage` (valid transitions only; `hold` requires `hold_reason`; `requested -> completed` checks approver), `sprint_id`, `epic_id`, `issue_type_id`, `add_label_ids` / `remove_label_ids`, `priority`, `story_points`, or soft `delete`.
  - **Permission (checked per item in API)**:
    - Viewability checked first (hidden tasks return skipped `"Not found or no access"`).
    - Admin/PM edits allowed on their scoped projects (and Admin on personal tasks); assignees/lead/QA only allowed on collaboration fields (`labels`, `story_points`, `epic_id`, `issue_type_id`) and valid execution stage transitions; `delete` requires Admin or project PM (or reporter for personal quick tasks).
  - **Side effects**: Per-item `activity_logs`, `sprint_scope_events`, notifications, and WebSocket events; returns `{ total, updated_count, skipped_count, results }`.

### Feature 2.6 — Quick Tasks + Reopen
- `GET /api/v1/my-tasks/projects` — lists projects the signed-in employee can see (Admin: all active; non-Admin: projects where PM or member) for the Quick Create project picker.
  - **Permission**: `JwtAuthGuard` (any active employee).
- `POST /api/v1/my-tasks/quick-task` (extended `CreateQuickTaskDto` / `CreateTaskDto`):
  - Accepts optional `project_id`, `issue_type_id`, `epic_id`, `sprint_id`, `assignee_ids`, `due_date`, `story_points`, `priority`. `allocated_minutes` and `task_type_id` (work category) are **optional** (`NULL` if omitted) for quick create and inline `+ Create`, while the full Create Task form keeps its existing mandatory rules.
  - **Permission**: If `project_id` is set, verifies user is Admin or member/PM of that project and any chosen assignees are active members of **that** project (defaulting to creator if omitted); if `project_id` is null, creates personal quick task (`source = 'quick'`) assigned to creator. Creator is always Reporter (`created_by`).
- `POST /api/v1/my-tasks/:id/convert` (`{ project_id: number, issue_type_id?: number, epic_id?: number | null, sprint_id?: number | null }`) — converts a personal quick task (`source = 'quick'`, `project_id IS NULL`) into a project task (`source = 'project'`).
  - **Permission**: Creator (reporter) or Admin; actor must have access to target `project_id` and existing assignees must be project members (or reassigned to project members if PM/Admin). Writes `activity_logs` + emits `task:created` / `task:updated`.
- `POST /api/v1/tasks/:id/reopen` (`{ reason: string }`) — reopens a `completed` task back to `in_progress`.
  - **Permission**: **Reporter (`created_by === actorEmpId`), project PM, or Admin** (`403` otherwise). Requires non-blank `reason` (`400`).
  - **Behavior**: Transitions `completed -> in_progress`, clears `completed_at`, `completed_by`, `self_approved`, stores `review_note = reason`, writes `reopened` event to `activity_logs`, inserts `reopened` into `sprint_scope_events` if in active sprint, notifies assignees and viewable watchers (`kind: 'task_reopened'`), emits `task:stage_changed` & `task:updated`. If a sub-task is reopened and its parent is `completed`, automatically reopens the parent to `in_progress` too (with its own history entry, notification, and `sprint_scope_events` row).
- **Approval flow update (`MoveTaskStageUseCase`)**:
  - **Personal quick task (`project_id === null`)**: Reporter (`created_by === actorEmpId`) or Admin may approve/send back, keeping `self_approved = true` when the reporter is the assignee.
  - **Project task (`project_id !== null`)**: Approval to Done needs the project PM, Admin, or a Reporter who is **not** an assignee (`!(assignee || lead)`). Self-approval is not allowed on project tasks for non-PM/non-Admin reporters.
  - `GetTaskDetailUseCase` and `TaskAudienceService` include `created_by` in viewable participants so a reporter can always open and approve/reopen tasks they reported.
  - Notify the reporter when a task moves to `requested` ("In Review").

---

## 4. UI Screens & Components

All UI additions follow Jira Cloud tokens (`#172B4D`, `#0052CC`, `#DEEBFF`, `#5E6C84`, 3px radius), reuse `SearchSelect` / `SuggestInput` / `JiraModal` / `JiraAvatar` (no native `<select>` or `<datalist>` look on new controls), and verify 375px / 768px / 1280px+ responsiveness.

### New Shared Components (`apps/web/src/features/tasks/components/` & `apps/web/src/features/projects/components/`)
- `IssueTypeIcon.tsx` & `IssueTypePicker.tsx`: Jira icons (`Story` = green `#36B37E` bookmark, `Task` = blue `#4BADE8` check, `Bug` = red `#E5493A` circle, `Sub-task` = light blue branch, `Epic` = purple `#6554C0` lightning).
- `EpicChip.tsx`, `EpicPicker.tsx`, `CreateEpicModal.tsx`, `EpicsPanel.tsx` (collapsible left panel on desktop Backlog; slide-over drawer at `< 768px` mobile), `EpicDetailDrawer.tsx` (details, status lozenge, dates, progress bar, child issues list, quick add).
- `QuickCreateInline.tsx`: compact Jira-style inline `+ Create` (title, issue type, assignee, due date, optional project, "Create another" toggle) in `MyTasksPage` and `ProjectSprintBoard` Backlog.
- `ReopenTaskModal.tsx`: required reason dialog shown on Done issues for Reporter / PM / Admin.
- `ConvertQuickTaskModal.tsx`: modal on personal quick tasks to move into a project with optional issue type and epic.
- `BulkActionBar.tsx` + `BulkEditModal.tsx`: sticky bottom bar ("N selected", clear, actions menu, preview step, updated/skipped summary).
- `StartSprintModal.tsx`: Jira-style start sprint modal (editable sprint name, start/end dates, sprint goal).
- `ProjectReportsView.tsx` + `BurndownChart.tsx` + `VelocityChart.tsx` + `SprintReportTable.tsx`: pure responsive SVG charts matching `ProjectDashboardTab` chart card styling (`rounded-2xl border-slate-200/80 bg-white`, hover tooltips, legend, honesty notice for pre-migration sprints).

### Modified Existing Screens & Components
- **`ProjectIssueView.tsx` & `TaskDrawer.tsx`**:
  - Breadcrumb: `Project / Epic / Parent / KEY-123` with clickable Epic & Parent links and `IssueTypeIcon`.
  - Details panel: inline-editable **Issue type** (`IssueTypePicker`), **Epic** (`EpicPicker` with inline create for PM/Admin), **Reporter** (always shown), **Convert to project task** button on personal quick tasks.
  - Action bar: **Reopen** button when `stage === 'completed'` and viewer is Reporter, PM, or Admin; **Approve / Send back** enabled when viewer is Reporter (plus PM/Admin).
- **`ProjectSprintBoard.tsx`**:
  - Board cards & Backlog rows: `IssueTypeIcon`, `EpicChip` (colored), blocked badge, story points badge.
  - Filters: Issue type filter (`SearchSelect`), Epic filter (`SearchSelect`), plus left **Epics panel** in Backlog (click to filter, drag issue onto epic to assign).
  - Backlog drag-and-drop: `@dnd-kit/sortable` within each sprint container and Backlog for persistent rank + cross-container sprint moves + `"Move to top"` / `"Move to bottom"` row actions.
  - Backlog multi-select: checkboxes + Shift-click range selection + `BulkActionBar`.
  - Board columns: sorted by `rank`.
  - Sprint header: `Start sprint` opens `StartSprintModal`; sprint goal inline display/edit.
- **`ProjectDetailsDrawer.tsx` & `ProjectWorkspaceNav.tsx`**:
  - Add **`Reports`** item under `Planning` in `ProjectWorkspaceNav` rendering `ProjectReportsView`.
  - Listen to `project:epics_updated` and `task:ranked` Socket.IO events.
- **`ProjectTimelineView.tsx`**:
  - Render project **Epics** as collapsible parent bars (purple `#6554C0`, read-only in Phase 2) grouping their child issues (and an `"Issues without epic"` / sprint grouping toggle or epic section).
- **`MyTasksPage.tsx`, `TaskManagementPage.tsx`, `TaskCard.tsx`, `TaskListView.tsx`, `TaskFiltersBar.tsx`, `TaskFormModal.tsx`**:
  - `TaskCard`: `IssueTypeIcon`, `EpicChip`, Reporter/Quick badge.
  - `TaskListView`: multi-select checkboxes + Shift-click + `BulkActionBar`, `IssueTypeIcon`, `EpicChip`.
  - `TaskFiltersBar`: Issue type & Epic filters (using `SearchSelect`).
  - `MyTasksPage`: `QuickCreateInline` bar, `Project` optional picker in `QuickTaskModal`, `Approve / Send back` visibility for Reporter on quick tasks.
  - `TaskFormModal`: Issue type picker (`Story / Task / Bug`) and Epic picker (in project mode).

---

## 5. Planned Tests

### API Unit Tests (`apps/api/src/modules/`)
- `issue-type-rules.spec.ts`: derived `Sub-task` vs parent `Task` default, sub-task explicit type rejection, lookup validation.
- `project-epic-rules.spec.ts` & `manage-epics.use-case.spec.ts`: PM/Admin create/edit/delete permissions, collaborator epic assignment policy, sub-task epic rejection, cross-project epic rejection, non-destructive epic delete + history.
- `lexorank.spec.ts`: midpoint calculation, insert at top/bottom, collision avoidance, rebalancing threshold, monotonic sort order.
- `sprint-reports.spec.ts` & `sprint-scope-events.spec.ts`: burndown math (ideal line, remaining points/count, scope additions/removals, weekend/holiday shading), velocity last-7 aggregation, sprint report buckets (`*` added after start), pre-migration honesty metadata.
- `bulk-edit.use-case.spec.ts`: 200-item cap, per-item permission skips, invalid stage transition skips, partial success summary, history/events per updated item.
- `reopen-task.use-case.spec.ts` & `move-task-stage.reporter.spec.ts`: reporter/PM/Admin reopen with required reason, non-reporter 403, self-approve quick task, reporter approval/rejection, convert quick task to project task.

### API E2E Tests (`apps/api/test/` against `.env.test` `pulse_test`)
- `task-issue-types-and-epics.e2e-spec.ts`: CRUD epics (403 for member), assign epic on task (allowed for assignee, rejected on sub-task, rejected on completed), delete epic unlinks tasks with history, issue-type change + filters.
- `backlog-ranking.e2e-spec.ts`: rank at top/middle/bottom, cross-sprint rank + move, concurrent rank requests inside transactions without duplicates, zero `activity_logs` written.
- `sprint-reports.e2e-spec.ts`: start sprint records initial scope, add/remove/complete/reopen/points-change events, burndown, velocity, sprint report output, 403 for non-member.
- `task-bulk-edit.e2e-spec.ts`: mixed-permission bulk edit returns partial updated/skipped counts, >200 rejected with 400, history written per task.
- `quick-tasks-and-reopen.e2e-spec.ts`: quick task with visible project (403 on invisible project), convert personal quick task to project task, reporter approval, reopen Done task (`completed -> in_progress`) with history + notification + sprint scope event, 403 for unauthorized reopen.

### Web Unit Tests (`apps/web/src/features/**/utils/*.spec.ts`)
- `issue-type.spec.ts`: icon/label/sub-task derivation helpers.
- `epic-progress.spec.ts`: epic done/total issue & point rollups.
- `lexorank.spec.ts` / `backlog-order.spec.ts`: client-side optimistic reorder & neighbour extraction.
- `sprint-burndown.spec.ts`: chart scaling, non-working day shading helpers, velocity series formatting.
- `bulk-selection.spec.ts`: Shift-click range selection helper.

### Playwright E2E Spec (`apps/web/e2e/jira-phase2.spec.ts`, guarded to `_test` DB)
- Create epic, drag/assign issues to epic, filter by epic & issue type.
- Drag-rank issues in Backlog & sprint container, reload page to verify persistent order.
- Start sprint via dialog, complete sprint, inspect Burndown / Velocity / Sprint Report in Reports tab.
- Bulk edit 2+ tasks in Backlog/List, verify preview + result summary.
- Create quick task with optional project + inline `+ Create` with "Create another", finish & reporter-approve, then Reopen with reason.
- Verify responsive layouts at 375px, 768px, and 1280px+ with zero uncaught `pageerror`s.

### Final Verification Gates (Section 4 of `PHASE-2-PROMPT.md`)
- Full `pnpm --filter @vernoxy-pulse/api test:unit`, `pnpm --filter @vernoxy-pulse/web test`, new API E2E suites, `jira-phase2.spec.ts` + `jira-phase1.spec.ts` Playwright, `tsc` for api & web, `pnpm arch:check` (stay ≤ 71 violations, 0 in `tasks`), and `pnpm db:migrate` → `pnpm db:rollback` → `pnpm db:migrate` on DEV DB (`.env`).

---

## 6. Approved Decisions & Corrections

1. **Compact Inline `+ Create` & Quick Create**: `allocated_minutes` and `task_type_id` (work category) are **optional** (`NULL` if omitted) in the new inline `+ Create` and quick create; the full Create Task form keeps its current mandatory validation.
2. **Project-Scoped Quick Tasks**:
   - (a) When a project is selected in quick/inline create, the creator (Reporter) may assign the task to any active member of **that** project (not outside it).
   - (b) Self-approval stays **only** for personal quick tasks (`project_id IS NULL`). For a task inside a project, approval to Done requires the project PM, Admin, or a Reporter who is **not** the assignee.
3. **Epic Key Format**: `<project_no>-E1`, `<project_no>-E2`, ... (unique per project, matching task code prefixing).
4. **Completed (`Done`) Task Trigger Rules**: `fn_tasks_integrity` allows **only** two system updates on `completed` tasks: clearing `epic_id` when its epic is deleted, and updating `rank`. All other fields on `completed` tasks remain locked.
5. **Sub-task Reopen Cascade**: If a sub-task is reopened while its parent task is `completed`, automatically reopen the parent to `in_progress` with its own history entry, notification, and `sprint_scope_events` entry.
6. **Sprint Reports & Holidays**:
   - (a) Reports tab is read-only visible to all project members (`assertMember`), showing the same data to everyone; only PM/Admin can start or complete sprints.
   - (b) Burndown shades Saturdays, Sundays, and active `company_holidays` dates.
7. **Rank Insertion & Story Point Totals**:
   - No fixed `'n'` default rank; creating or moving a task without neighbours computes a rank **after the last task** in that list (appends to bottom). Backfill preserves current display order (`created_at DESC, task_id DESC`).
   - Story point totals in sprints, backlog, burndown, velocity, and sprint report count **parent tasks only** (`parent_task_id IS NULL`), matching Phase 1.
