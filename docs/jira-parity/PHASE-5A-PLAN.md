# Phase 5A Plan: Keyboard Shortcuts, Clone / Move / Convert, and Three New Reports

Branch: `feature/jira-parity-phase-5a` (branched from `origin/develop` at `191fa31`).

---

## 1. Current State & Gaps

### 1.1 Keyboard shortcuts (Item 18)
- **What exists**:
  - `GlobalIssueSearchShortcut` in [App.tsx](apps/web/src/app/App.tsx) listens for `/` globally, ignores `INPUT`/`TEXTAREA`/`SELECT`/`contentEditable` and modifier keys, and navigates to `/issues?focus=1` (or dispatches `vernoxy:focus-issues-search` when already on `/issues`).
  - [IssuesPage.tsx](apps/web/src/features/tasks/pages/IssuesPage.tsx) handles `?focus=1` and `vernoxy:focus-issues-search`.
  - [ProjectIssueView.tsx](apps/web/src/features/projects/components/ProjectIssueView.tsx) renders the Jira issue view inside [ProjectDetailsDrawer.tsx](apps/web/src/features/projects/components/ProjectDetailsDrawer.tsx) and [TaskIssuePanel.tsx](apps/web/src/features/tasks/components/TaskIssuePanel.tsx).
  - [CreateProjectTaskModal.tsx](apps/web/src/features/projects/components/CreateProjectTaskModal.tsx) and [TaskFormModal.tsx](apps/web/src/features/tasks/components/TaskFormModal.tsx) handle creating issues.
- **What is missing**:
  - Global `useGlobalShortcuts` hook replacing `GlobalIssueSearchShortcut` in `App.tsx`.
  - Shortcuts: `c` (open Create Issue), `j` / `k` (next/previous issue in Issues page, Backlog, Board column with `aria-selected` + focus ring + `scrollIntoView`), `Enter` / `o` (open selected issue), `a` (assign open/selected issue to me), `m` (jump to & focus comment box in open issue), `?` (help dialog), `Esc` (close help dialog).
  - Permission checks + toast feedback when `c` or `a` is disallowed.
  - Pure key-matching utility with `node:test` unit tests in `apps/web/package.json`.

### 1.2 Clone, Move to another project, Convert type (Item 19)
- **What exists**:
  - `ProjectIssueView.tsx` header has Watch (`TaskWatchersPopover`) and Close (`X`), but no `•••` More actions menu.
  - `master_lookup` already contains `task_link_type` = `clones` / `is cloned by`.
  - `tasks.legacy_task_code` exists (from `20261223150000_project_issue_keys.sql`), and issue search / link picker already match `legacy_task_code`.
  - `nextProjectIssueKeyTx` and `ISSUE_CREATE_TX` exist in [project-issue-key.helper.ts](apps/api/src/modules/tasks/infrastructure/repositories/project-issue-key.helper.ts).
  - `PATCH /api/v1/tasks/:id/issue-type` ([UpdateTaskIssueTypeUseCase](apps/api/src/modules/tasks/application/use-cases/update-task-issue-type.use-case.ts)) supports changing top-level `Story` / `Task` / `Bug`.
  - `fn_tasks_integrity()` (latest in `20261217170000_project_versions.sql`) locks `completed` tasks from updates/stage changes and validates `issue_type_id`, `epic_id`, `fix_version_id`.
- **What is missing**:
  - `•••` More actions menu in `ProjectIssueView.tsx` with **Clone**, **Move**, and **Convert to…**.
  - **Clone**: Dialog + `POST /api/v1/tasks/:id/clone` creating a new issue (and optional sub-tasks, links, labels/components) in one transaction with `clones` link.
  - **Move**: Preview + `POST /api/v1/tasks/:id/move-project`, `task_key_history` table so an issue moved one or more times keeps all old keys searchable (without overwriting `tasks.legacy_task_code`), `/issues/:key` route + shared key-lookup helper across search/link-picker/discussion visibility, and `fn_tasks_integrity()` update allowing `task_code` changes only via `vernoxy.allow_task_move = 'on'`.
  - **Convert**: Extend `PATCH /api/v1/tasks/:id/issue-type` (`UpdateTaskIssueTypeUseCase`) to also support `Task/Story/Bug → Sub-task` (parent in same project, not completed, not a sub-task; takes parent's `sprint_id` and `epic_id`) and `Sub-task → Task` (keeps `sprint_id` and `epic_id`).

### 1.3 More reports (Item 21)
- **What exists**:
  - [ProjectReportsView.tsx](apps/web/src/features/projects/components/ProjectReportsView.tsx) with 3 tabs: Burndown & Sprint Report, Velocity Chart, and Time Tracking.
  - Hand-built SVG charts ([BurndownChart.tsx](apps/web/src/features/projects/components/BurndownChart.tsx), [VelocityChart.tsx](apps/web/src/features/projects/components/VelocityChart.tsx)) using `computeChartYScale` from `sprint-reports.ts`.
  - `GET /api/v1/projects/:id/reports/sprint/:sprintId`, `reports/velocity`, `reports/time` in [projects.controller.ts](apps/api/src/modules/projects/presentation/controllers/projects.controller.ts), all guarded by `this.access.assertMember(id, req.user!.emp_id)`.
  - `activity_logs` (`entity_type = 'TASK'`) records `task_created`, `stage_changed`, `hold`, `requested`, `rejected`, `withdrawn`, `approved`, `reopened` with `details->>'to_stage'`.
- **What is missing**:
  - Cumulative Flow Diagram, Created vs Resolved, and Control Chart tabs/views in `ProjectReportsView.tsx`.
  - 3 backend `GET /api/v1/projects/:id/reports/*` endpoints aggregating in SQL (single query, no N+1).
  - Date range picker + sprint/epic filters, empty states, click-to-open-issue on Control Chart dots, and `node:test` + Jest unit/e2e tests.

---

## 2. Database Changes

New migration: `database/migrations/<ts>_task_move_key_history_and_integrity.sql` (with `-- migrate:up` and `-- migrate:down`; tested on `pulse_test` including rollback + re-apply, then applied on DEV).

1. **`task_key_history` table**:
   - `history_id BIGSERIAL PRIMARY KEY`
   - `task_id INT NOT NULL REFERENCES tasks(task_id)`
   - `old_task_code VARCHAR(30) NOT NULL`
   - `new_task_code VARCHAR(30) NOT NULL`
   - `old_project_id INT REFERENCES projects(project_id)`
   - `new_project_id INT REFERENCES projects(project_id)`
   - `moved_by INT REFERENCES employees(emp_id)`
   - `moved_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()`
   - Indexes: `ix_task_key_history_old_code` on `(lower(old_task_code))` and `ix_task_key_history_task_id` on `(task_id)`.
2. **`fn_tasks_integrity()` update**:
   - Start from the exact latest definition in `database/migrations/20261217170000_project_versions.sql`; the `-- migrate:down` step restores that exact definition.
   - Only change the `task_code` / move rules:
     - For any `UPDATE` where `NEW.task_code IS DISTINCT FROM OLD.task_code`, require `current_setting('vernoxy.allow_task_move', true) = 'on'`, otherwise raise an exception.
     - For `OLD.stage = 'completed' AND NEW.stage = 'completed'`: keep the completed-task lock, **except** when `current_setting('vernoxy.allow_task_move', true) = 'on'` AND `OLD.parent_task_id IS NOT NULL` (a completed sub-task moving with its non-completed parent), allow `task_code`, `project_id`, `sprint_id`, `epic_id`, `fix_version_id`, `lead_employee_id`, `qa_assignee_id` to update for the move. Moving a completed top-level task remains blocked.
   - Manual `schema.prisma` edit for `model task_key_history` and its relations on `tasks`, `projects`, `employees` (no raw `prisma db pull`).

---

## 3. Feature Designs

### 3.1 Keyboard Shortcuts (Item 18)
- **Pure utility**: `apps/web/src/shared/utils/keyboard-shortcuts.ts`
  - `shouldIgnoreShortcut(target, event)`: returns `true` for `INPUT`, `TEXTAREA`, `SELECT`, `[contenteditable]`, modifier keys (`metaKey`, `ctrlKey`, `altKey`), or when a non-drawer modal (`[data-modal-blocking="true"]` / `[role="dialog"]:not([data-issue-drawer="true"])`) is open.
  - `matchGlobalShortcut(event, context)`: maps `c`, `/`, `j`, `k`, `Enter`, `o`, `a`, `m`, `?`, `Escape` to typed actions.
  - Unit tests in `apps/web/src/shared/utils/keyboard-shortcuts.spec.ts` (added to `apps/web/package.json` `test` script).
- **Hook & UI**:
  - `useGlobalShortcuts` in `apps/web/src/shared/hooks/useGlobalShortcuts.ts`, mounted once in `App.tsx` (replacing `GlobalIssueSearchShortcut`).
  - `KeyboardShortcutsModal.tsx` (opened by `?`, closed by `Esc`) listing all shortcuts in Jira's 2-column style.
  - Custom window events (`vernoxy:shortcut-create`, `vernoxy:shortcut-nav`, `vernoxy:shortcut-open`, `vernoxy:shortcut-assign-me`, `vernoxy:shortcut-comment`) consumed by `IssuesPage`, `SprintsAndTasksView`, `ProjectSprintBoard`, `ProjectDetailPage`, and `ProjectIssueView`.
  - List navigation (`j`/`k`, `Enter`/`o`) highlights the selected row/card with `aria-selected="true"` + `#0052CC` focus ring and `scrollIntoView({ block: 'nearest' })`.
  - `a` assigns the open or selected issue to `user.emp_id` using the existing assignee-picker rule (Admin or project PM only). If the user is not allowed, show a toast explaining why. Do not change who can assign issues.
  - `c` opens Create Issue (in current project if on `/projects/:id`, or general task create), or shows a toast if user lacks permission.
  - `m` switches to Comments tab if needed and focuses the comment textarea in `TaskComments`.

### 3.2 Clone, Move, Convert (Item 19)

#### API Endpoints & Permissions
| Endpoint | Permission | Behaviour |
|---|---|---|
| `POST /api/v1/tasks/:id/clone` | Can view task + can create in project (PM/Admin for project tasks; creator/Admin for non-project) | One `ISSUE_CREATE_TX` transaction: copies summary (`CLONE - <title>` or user-edited), description, assignee(s), priority, `issue_type_id`, `epic_id`, `story_points`, `start_date`, `due_date`. Sets `stage = 'assigned'`, `sprint_id = null`, `actual_minutes = 0`, `created_by = actor`. Gets `nextProjectIssueKeyTx`. Optional flags (`include_subtasks`, `include_links`, `include_labels_components`, all default `true`). Creates `clones` link to original. Writes `activity_logs` (`TASK` + `PROJECT`). |
| `GET /api/v1/tasks/:id/move-preview?targetProjectId=` | PM or Admin of **both** source and target projects (`403` otherwise) | Returns target `project_key`, preview of next key, and lists of fields/items that will be cleared (sprint, epic, fix version, components, labels, non-member assignees/lead/QA). |
| `POST /api/v1/tasks/:id/move-project` | PM or Admin of **both** source and target projects (`403` otherwise); `400` if `stage = 'completed'`, task is a sub-task, or any timer is running on the issue or its sub-tasks | One `ISSUE_CREATE_TX` transaction with `SET LOCAL vernoxy.allow_task_move = 'on'`. Moves parent + all non-deleted sub-tasks (including completed sub-tasks), assigns new keys via `nextProjectIssueKeyTx`, inserts `task_key_history` rows (leaving `tasks.legacy_task_code` untouched), updates linked `project_bugs.project_id`, and logs `activity_logs` on task and both projects. |
| `PATCH /api/v1/tasks/:id/issue-type` | Same as existing (`canEditIssueCollaborationFields`: Admin, PM, assignee, lead, QA; blocked on `completed`) | Extended `UpdateTaskIssueTypeUseCase`: supports `Story ↔ Task ↔ Bug`, `Task/Story/Bug → Sub-task` (`parent_task_id` in same project, not completed, not itself a sub-task; target must not have sub-tasks; takes parent's `sprint_id` and `epic_id`), and `Sub-task → Task` (clears `parent_task_id`, keeps `sprint_id` and `epic_id`, sets `issue_type_id`). Writes `activity_logs`. |
| `GET /api/v1/issues/resolve/:key` | Authenticated + task visibility check | Uses shared key-lookup helper (`tasks.task_code`, `tasks.legacy_task_code`, or `task_key_history.old_task_code`, case-insensitive) and returns `{ task_id, project_id, task_code }`. |

#### Shared Historical Key Lookup
Add one shared helper (e.g. `task-key-lookup.helper.ts`) for "find task by current, legacy, or historical key" and use it everywhere a key is looked up:
- `GET /api/v1/issues/resolve/:key` (`/issues/:key` route)
- Issue search (`prisma-issue-search.repository.ts`)
- Task search (`prisma-task.repository.ts`)
- Link picker (`prisma-task-link.repository.ts`)
- Discussion prefixes `[KEY-123]` (`visibility.ts` / `projects.controller.ts`)

#### Move: Exact Handling of Related Records
| Related record / field | Action on Move | Reason |
|---|---|---|
| `sub-tasks` (`parent_task_id`) | **Moved** with parent (including completed sub-tasks); each gets a new key + `task_key_history` row | Sub-tasks must belong to parent's project. Direct move of a sub-task is **refused**. Completed sub-tasks pass `fn_tasks_integrity()` via `vernoxy.allow_task_move = 'on'`. |
| `legacy_task_code` | **Kept** unchanged | Holds the pre-project-key `TSK-…` code and must not be overwritten; moved keys go only in `task_key_history`. |
| `project_bugs` (`task_id`) | **Moved** (update `project_id` to target project; `bug_code` `BUG-YYYY-NNN` is global/unchanged) | Bugs linked to the moved issue stay attached to their task in the target project (`bug_code` does not depend on `project_id`). |
| `task_assignees`, `lead_employee_id`, `qa_assignee_id` | **Kept** if target project member; **cleared** if not | Only project members can be assigned in the target project. |
| `task_links` | **Kept** | Links reference `task_id` and work across projects. |
| `task_label_assignments` | **Cleared** (soft-deleted) | `project_labels` are strictly project-scoped. |
| `task_watchers` | **Kept** if target project member or Admin; **cleared** (soft-deleted) otherwise | Respects target project visibility. |
| `task_comments` | **Kept** | Comments belong to `task_id`. |
| `attachments` (`entity_type = 'TASK'`) | **Kept** | Attachments belong to `task_id`. |
| `epic_id` | **Cleared** (`null`) | `project_epics` belong to source project (`fn_tasks_integrity`). |
| `sprint_id` | **Cleared** (`null`) | `project_sprints` belong to source project. |
| `task_components` | **Cleared** (deleted) | `project_components` belong to source project. |
| `fix_version_id` | **Cleared** (`null`) | `project_versions` belong to source project (`fn_tasks_integrity`). |
| `issue_type_id` | **Kept** | Global `master_lookup` (`issue_type`). |
| `task_work_logs` / `actual_minutes` | **Kept** | Work logs belong to `task_id`. |
| `activity_logs` (`task_history`, `project_activity_logs`) | **Kept** + new entries written on task and both projects | Full audit trail preserved. |
| Running timer (`is_timer_running = true` on parent or any sub-task) | **Refused** (`400`) | Active timers must be stopped before moving projects. |
| Completed top-level issue (`stage = 'completed'`) | **Refused** (`400`) | Completed issues are locked. |

#### UI Components
- `MoreActionsMenu` (`•••`) in `ProjectIssueView.tsx` header.
- `CloneIssueModal.tsx`, `MoveIssueModal.tsx` (using `SearchSelect` for target project + preview diff), `ConvertIssueTypeModal.tsx` (using `SearchSelect` for target type & parent issue).
- `/issues/:key` route in `App.tsx` resolving via `GET /api/v1/issues/resolve/:key` and redirecting to `/projects/:projectId?task=:taskId` (or opening `TaskIssuePanel` for non-project tasks).

### 3.3 Three New Reports (Item 21)
All 3 endpoints live in `projects.controller.ts` under `GET :id/reports/*` with `this.access.assertMember(id, req.user!.emp_id)` and single-query SQL aggregation:
- **Scope**: Top-level issues only (`parent_task_id IS NULL AND deleted_at IS NULL`) across all 3 reports, matching Burndown, Velocity, and Time Tracking.
- **Timezone**: All dates are grouped by **`Asia/Kolkata`** calendar day (`AT TIME ZONE 'Asia/Kolkata'`), not UTC.

1. **Cumulative Flow Diagram**: `GET /api/v1/projects/:id/reports/cfd?from=&to=&sprintId=&epicId=`
   - **Tables**: `tasks`, `activity_logs` (`entity_type = 'TASK'`).
   - **State rule**: State at the end of each `Asia/Kolkata` day = the last stage event on or before that day (`23:59:59.999` IST). For the first day of the range, use the last event before the range (or on that day). Issues with no stage events count as To Do (`assigned`) from `created_at` (and as Done `completed` from `completed_at` if completed).
   - **Chart**: Hand-built SVG stacked area chart (`CfdChart.tsx`) with 6 bands: To Do (`assigned`), In Progress (`in_progress`), On Hold (`hold`), In QA (`in_qa`), In Review (`requested`), Done (`completed`) over date range (default last 30 days).
2. **Created vs Resolved**: `GET /api/v1/projects/:id/reports/created-vs-resolved?from=&to=&sprintId=&epicId=`
   - **Tables**: `tasks`, `activity_logs` (`entity_type = 'TASK'`).
   - **Chart**: Hand-built SVG dual-line chart (`CreatedVsResolvedChart.tsx`), daily (`<= 60` days) or weekly (`> 60` days) in `Asia/Kolkata`, with cumulative toggle. Uses latest resolution timestamp for reopened issues.
3. **Control Chart**: `GET /api/v1/projects/:id/reports/control?from=&to=&sprintId=&epicId=`
   - **Tables**: `tasks`, `activity_logs` (`entity_type = 'TASK'`).
   - **Chart**: Hand-built SVG scatter plot (`ControlChart.tsx`) of completed issues (x = completed date in `Asia/Kolkata`, y = cycle time in days from first `in_progress` to latest `completed`), rolling average line, median line, hover tooltip (`task_code` + `title` + cycle time), click to open issue.

#### Example SQL (Control Chart)
```sql
WITH scoped_tasks AS (
  SELECT t.task_id, t.task_code, t.title, t.started_at, t.completed_at
  FROM tasks t
  WHERE t.project_id = $1
    AND t.deleted_at IS NULL
    AND t.parent_task_id IS NULL
    AND t.stage = 'completed'
    AND ($4::int IS NULL OR t.sprint_id = $4::int)
    AND ($5::int IS NULL OR t.epic_id = $5::int)
),
stage_bounds AS (
  SELECT
    st.task_id,
    COALESCE(
      MIN(a.performed_at) FILTER (
        WHERE a.details->>'to_stage' = 'in_progress'
      ),
      st.started_at
    ) AS first_in_progress_at,
    COALESCE(
      MAX(a.performed_at) FILTER (
        WHERE a.details->>'to_stage' = 'completed'
      ),
      st.completed_at
    ) AS latest_completed_at
  FROM scoped_tasks st
  LEFT JOIN activity_logs a
    ON a.entity_type = 'TASK'
   AND a.entity_id = st.task_id
   AND a.event IN ('stage_changed', 'approved', 'reopened', 'requested', 'rejected', 'withdrawn', 'hold')
  GROUP BY st.task_id, st.started_at, st.completed_at
)
SELECT
  st.task_id,
  st.task_code,
  st.title,
  sb.first_in_progress_at,
  sb.latest_completed_at,
  ROUND(GREATEST(0, EXTRACT(EPOCH FROM (sb.latest_completed_at - sb.first_in_progress_at)) / 86400.0)::numeric, 2) AS cycle_days
FROM scoped_tasks st
JOIN stage_bounds sb ON sb.task_id = st.task_id
WHERE sb.latest_completed_at IS NOT NULL
  AND sb.first_in_progress_at IS NOT NULL
  AND sb.latest_completed_at >= $2::timestamptz
  AND sb.latest_completed_at < $3::timestamptz
ORDER BY sb.latest_completed_at ASC, st.task_id ASC;
```

---

## 4. Tests Planned
- **API Unit**:
  - `clone-task.use-case.spec.ts` (copied vs reset fields, sub-tasks, `clones` link, permissions)
  - `move-task-project.use-case.spec.ts` (key change, `task_key_history`, cleared fields, both-project PM/Admin permission, refusal for completed tasks & sub-tasks)
  - `convert-issue-type.use-case.spec.ts` (Story/Task/Bug, Task → Sub-task, Sub-task → Task, refusal when task has sub-tasks)
  - `project-extra-reports.spec.ts` (CFD, Created vs Resolved, Control Chart aggregation & reopened handling)
- **Web Unit (`node:test`)**:
  - `keyboard-shortcuts.spec.ts`
  - `extra-reports.spec.ts` (CFD stacking, Created vs Resolved bucketing/cumulative, Control Chart rolling average & median)
- **API E2E (`pulse_test`, 120 s timeout)**:
  - `task-clone-move-convert.e2e-spec.ts`
  - `project-extra-reports.e2e-spec.ts`
- **Playwright E2E (`pulse_test`)**:
  - `apps/web/e2e/jira-phase5a.spec.ts` (written & typechecked; not executed per instructions).
- **Existing regression**: `tsc --noEmit` (API & Web), `pnpm arch:check` (<= 71), projects/tasks/auth unit suites, and touched e2e suites.

---

*(All open questions resolved by review.)*
