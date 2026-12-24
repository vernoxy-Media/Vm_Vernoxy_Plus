# Phase 4 Plan: Search and Project Tools (Jira Parity)

Branch: `feature/jira-parity-phase-4` (branched from `origin/develop` at `b3ee121`, which includes the Phase 3 merge `0a9173b` and timer rules `02f8282`).

Build order: **2.1 Advanced search & saved filters → 2.2 Releases / versions → 2.3 Components → 2.4 Board settings → 2.5 Multiple attachments**, completing **DB → API → UI → tests** for each feature before starting the next.

---

## 1. Current State Analysis

### 1.1 Search & Saved Filters
- **What exists:**
  - `MyTasksPage.tsx` and `TaskManagementPage.tsx` filter via `TaskFiltersBar.tsx` using `FilterButton` (`search`, `assignee_id`, `issue_type`, `stage`, `priority`, `label`, `task_type_id`, `source`, plus `watching` scope tab on My Tasks). Filter state lives only in React `useState`, not in the URL.
  - `ProjectSprintBoard.tsx` filters tasks client-side in memory (`search`, `labelFilter`, `issueTypeFilter`, `epicFilter`, `blockedOnly`, `sprintFilter`, `assigneeFilter`), also not in the URL.
  - URL query params currently only handle `?tab=`, `?task=<id>`, and `?bug=<id>` (`MyTasksPage.tsx`, `ProjectsPage.tsx`).
  - Cross-project task query: only `GET /api/v1/tasks/search?q=...` (`SearchLinkableTasksUseCase` → `PrismaTaskLinkRepository.searchVisibleTasks`), limited to 20 lightweight rows for the issue-link picker.
  - Existing indexes on `tasks`: `task_code`, `(stage, created_at DESC, task_id DESC)`, `(created_at DESC, task_id DESC)`, `completed_at`, `due_date`, `lower(title)` GIN trigram (`ix_tasks_title_trgm` — `pg_trgm` is already installed in `20261009100001_extensions_enums_roles.sql`), `task_type_id`, `parent_task_id`, `(project_id, stage)`, `sprint_id`, `qa_assignee_id`, `issue_type_id`, `epic_id`, `(project_id, sprint_id, rank, task_id)`, `timer_started_by`.
- **What is missing:**
  - No global **Issues** page (`/issues`) in the left sidebar (`Sidebar.tsx`) or router (`App.tsx`), and no global `/` shortcut to focus its search input.
  - No server-side paginated cross-project issue search endpoint supporting all 15 filter dimensions, sorting, and Excel/CSV export.
  - No `saved_filters` table, CRUD/star/share API, or favourite filters in the sidebar.
  - Missing indexes on `tasks` for full search: `lower(description)` trigram (`ix_tasks_description_trgm`), `lower(task_code)` trigram (`ix_tasks_task_code_trgm`), `created_by`, `updated_at`, and (with 2.2) `fix_version_id`.
- **Bugs / gaps to note:**
  - `PrismaTaskLinkRepository.searchVisibleTasks` currently lets any `project_members` row see all tasks of that project for linking. Full Issues search must apply the stricter `visibility.ts` / `getProjectTasks` rule (Admin/PM see all project tasks; regular members see only tasks assigned to them, sub-tasks assigned to them, tasks they lead, QA-test, created as quick tasks, or watch).
  - `TaskListView.tsx` has a native `<select>` for employee stage change; `MyBugsView.tsx` has native `<select>` elements; `TaskFormModal.tsx` and `CreateBugModal.tsx` have native `<select>` elements. All new and touched screens in Phase 4 will use `SearchSelect` / `FilterButton` / Jira-style pickers (no native `<select>` or `<datalist>`).

### 1.2 Releases / Versions
- **What exists:**
  - Nothing in DB, API, or UI (`version` / `release` greps found only `delivery.ts` comment comparing project delivery to closing a release). `master_lookup` is not needed because versions are per-project user-created entities (same pattern as `project_epics` and `project_labels`).
- **What is missing:**
  - `project_versions` table, `tasks.fix_version_id` column + index + `fn_tasks_integrity()` trigger support.
  - Project versions CRUD + Release + Release Notes APIs.
  - `FixVersionPicker`, create/edit/bulk-edit support, Releases page in `ProjectWorkspaceNav`, Release confirmation modal (move unresolved issues), and Release Notes drawer/modal with Markdown copy and Excel export.

### 1.3 Components
- **What exists:**
  - Nothing in DB, API, or UI (`component` / `module` greps found zero matches).
- **What is missing:**
  - `project_components` and `task_components` tables.
  - Components CRUD API + `CreateTaskUseCase` / `UpdateTaskUseCase` / `BulkTasksUseCase` / `CreateProjectTask` integration.
  - Components settings view in `ProjectWorkspaceNav` (with issue count per component), component multi-picker in create form / Details / bulk edit, optional card chips, and search/board filters.
- **Potential conflict / design point:**
  - Currently `CreateTaskUseCase` (`validateAssigneeIds`), `CreateProjectTaskUseCase`, and `TaskFormModal.tsx` **require** at least one assignee (`assignee_ids.length >= 1`), and `QuickCreateInline.tsx` auto-fills the creator as assignee.
  - For 2.3 ("When an issue is created with a component and no assignee, apply the default assignee rule. Never overwrite an assignee that was chosen"), `CreateTaskUseCase` and `TaskFormModal` must allow submitting with `assignee_ids: []` on project tasks so the server can apply `component_lead` or `project_lead` (`projects.project_manager_id`) when configured (see Open Question #2).

### 1.4 Board Settings (PM & Admin only)
- **What exists:**
  - `ProjectSprintBoard.tsx` renders 6 hardcoded `COLUMNS` (`assigned`, `in_progress`, `in_qa`, `hold`, `requested`, `completed`).
  - Sub-tasks (`parentTaskId`) are grouped into an expandable list inside the parent's `BoardCard`; orphan sub-tasks (whose parent is filtered out) render as top-level cards.
  - Drag-and-drop uses `@dnd-kit/core` with `BoardColumn` droppable IDs `col:<stage>` and `BoardCard` draggable IDs `<task_id>`. `handleDragEnd` checks stage transitions (`hold`, `in_qa`, `requested`, `completed`, `canDrag`, `approver`) and calls `onMoveStage`.
  - `ProjectDetailsDrawer.tsx` + `ProjectWorkspaceNav.tsx` house the project workspace sections (`Planning`, `Work`, `Project`).
- **What is missing:**
  - No per-project board configuration table (`project_board_settings`).
  - No swimlanes (`none | epic | assignee | priority`), no column WIP limits (header turns red when count > limit, warning only, never blocks drops), no configurable card fields, and no custom named quick filters.
- **Technical note on DnD:**
  - With swimlanes active, each swimlane × column needs a unique droppable ID (`col:<laneKey>:<stage>` or `data: { stage }`), while preserving `col:<stage>` when `swimlane === 'none'`. `handleDragEnd` will extract `stage` cleanly without altering epic/assignee/priority on cross-swimlane drops.

### 1.5 Multiple Attachments
- **What exists:**
  - Unified `attachments` table (`20261029110000_unified_attachments_schema.sql`) with `entity_type`, `entity_id`, `file_name`, `file_url`, `file_size_bytes` (`CHECK (file_size_bytes > 0 AND file_size_bytes <= 26214400)` = 25 MB), `mime_type`, `display_order`, `created_at`, `created_by`, `deleted_at`, `deleted_by`.
  - `AttachmentsModule` (`AttachmentsService` + `AttachmentFileStore` + `AttachmentsController`) saves to Cloudinary (`cld:...`) or local disk (`/files/attachments/...`).
  - `DiscussionFiles.tsx` provides upload validation (`isShareableType`: images, video, audio, text, pdf, zip, json, Office docs; blocks `image/svg+xml` and `text/html`), file cards, and an image-only zoom modal.
  - `project_bugs.attachment_url` is populated on bug creation (`CreateBugModal.tsx` → `projects.api.ts` uploads with `entity_type='project_bug'`, `entity_id=0`, sets `attachment_url = /api/v1/attachments/<id>/download`).
- **What is missing / buggy:**
  1. `AttachmentsController` has **no `JwtAuthGuard`** on `GET :entityType/:entityId`, `GET :id`, and `GET :id/download`, and **no ownership/role check** on `DELETE :id`.
  2. `POST /attachments/upload` only enforces `isShareableType` for `project_discussion` and `task_comment`, not `task` or `project_bug`.
  3. Neither `ProjectIssueView` nor `TaskDrawer` has an issue-level Attachments panel.
  4. `BugDetailsModal.tsx` does **not** render `bug.attachment_url` at all right now, nor does it support multiple attachments.
  5. `BoardCard` and `TaskCard` do not show attachment counts.
  6. `DiscussionFiles.tsx` lacks drag-and-drop, clipboard paste-image, upload progress bar, PDF preview lightbox, and delete action.

---

## 2. Database Changes (Migrations & `schema.prisma`)

All migrations will be created with `pnpm db:new <name>`, include full `-- migrate:up` and `-- migrate:down`, use soft delete triggers (`fn_prevent_hard_delete`, `fn_prevent_truncate`, `fn_handle_update_audit`), `GRANT SELECT, INSERT, UPDATE ... TO pulse_app`, and mark new `CHECK` / `FK` constraints on existing tables as `NOT VALID`.

### Migration 1 (Feature 2.1): `saved_filters` & task search indexes
- **Table `saved_filters`:**
  - `filter_id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY`
  - `name varchar(100) NOT NULL` (`CHECK (length(btrim(name)) > 0)`)
  - `owner_emp_id integer NOT NULL REFERENCES employees(emp_id)`
  - `share_scope varchar(20) NOT NULL DEFAULT 'private'` (`CHECK (share_scope IN ('private', 'project'))`)
  - `project_id integer NULL REFERENCES projects(project_id)` (`CHECK ((share_scope = 'private' AND project_id IS NULL) OR (share_scope = 'project' AND project_id IS NOT NULL))`)
  - `criteria jsonb NOT NULL DEFAULT '{}'::jsonb`
  - `created_at`, `created_by`, `updated_at`, `updated_by`, `deleted_at`, `deleted_by` + `ck_saved_filters_soft_delete` + audit/no-delete/no-truncate triggers.
- **Table `saved_filter_stars`:** (per-user favourites, so any member of a shared project filter can star it independently, or owner can star their own)
  - `filter_id integer NOT NULL REFERENCES saved_filters(filter_id)`
  - `emp_id integer NOT NULL REFERENCES employees(emp_id)`
  - `created_at timestamptz NOT NULL DEFAULT clock_timestamp()`
  - `PRIMARY KEY (filter_id, emp_id)` (note: or soft-delete / toggle row — if `fn_prevent_hard_delete` is skipped on this join/preference table, or add `deleted_at`? To stay consistent with "No hard deletes" rule, use `star_id IDENTITY PK`, `deleted_at`, `deleted_by`, unique partial index `(filter_id, emp_id) WHERE deleted_at IS NULL`, and hard-delete trigger!).
- **Indexes on `tasks`:**
  - `ix_tasks_task_code_trgm` ON `tasks USING gin (lower(task_code) gin_trgm_ops) WHERE deleted_at IS NULL`
  - `ix_tasks_description_trgm` ON `tasks USING gin (lower(description) gin_trgm_ops) WHERE deleted_at IS NULL AND description IS NOT NULL`
  - `ix_tasks_created_by` ON `tasks (created_by) WHERE deleted_at IS NULL`
  - `ix_tasks_updated_at` ON `tasks (updated_at DESC NULLS LAST, task_id DESC) WHERE deleted_at IS NULL`
- **Down migration:** drops new indexes and `saved_filter_stars`, `saved_filters` triggers and tables.

### Migration 2 (Feature 2.2): `project_versions` & `tasks.fix_version_id`
- **Table `project_versions`:**
  - `version_id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY`
  - `project_id integer NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE`
  - `name varchar(100) NOT NULL` (`CHECK (length(btrim(name)) > 0)`)
  - `description text NULL`
  - `start_date date NULL`, `release_date date NULL` (`CHECK (start_date IS NULL OR release_date IS NULL OR start_date <= release_date)`)
  - `status varchar(20) NOT NULL DEFAULT 'unreleased'` (`CHECK (status IN ('unreleased', 'released', 'archived'))`)
  - `released_at timestamptz NULL`, `released_by integer NULL REFERENCES employees(emp_id)`
  - `row_version integer NOT NULL DEFAULT 1`, `created_at`, `created_by`, `updated_at`, `updated_by`, `deleted_at`, `deleted_by`, soft-delete & audit triggers.
  - Unique partial index: `ux_project_versions_project_name ON project_versions (project_id, lower(btrim(name))) WHERE deleted_at IS NULL`
  - Index: `ix_project_versions_project_active ON project_versions (project_id, status) WHERE deleted_at IS NULL`
- **Alter `tasks`:**
  - `ADD COLUMN IF NOT EXISTS fix_version_id integer NULL`
  - `ADD CONSTRAINT fk_tasks_fix_version_id FOREIGN KEY (fix_version_id) REFERENCES project_versions(version_id) NOT VALID`
  - `CREATE INDEX IF NOT EXISTS ix_tasks_fix_version_id ON tasks (fix_version_id) WHERE deleted_at IS NULL AND fix_version_id IS NOT NULL`
- **Update `fn_tasks_integrity()`:**
  - Validate `fix_version_id`: must belong to an active (`deleted_at IS NULL`) `project_versions` row of the same `project_id` (and reject if `NEW.project_id IS NULL`).
  - Lock `fix_version_id` on `completed` tasks, EXCEPT allowing `OLD.fix_version_id IS NOT NULL AND NEW.fix_version_id IS NULL` when a version is soft-deleted (matching `epic_id`).
- **Down migration:** restores previous `fn_tasks_integrity()`, drops index, FK, column, and `project_versions`.

### Migration 3 (Feature 2.3): `project_components` & `task_components`
- **Table `project_components`:**
  - `component_id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY`
  - `project_id integer NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE`
  - `name varchar(100) NOT NULL` (`CHECK (length(btrim(name)) > 0)`)
  - `description text NULL`
  - `lead_emp_id integer NULL REFERENCES employees(emp_id)`
  - `default_assignee varchar(20) NOT NULL DEFAULT 'none'` (`CHECK (default_assignee IN ('none', 'component_lead', 'project_lead'))`)
  - `created_at`, `created_by`, `updated_at`, `updated_by`, `deleted_at`, `deleted_by`, soft-delete & audit triggers.
  - Unique partial index: `ux_project_components_project_name ON project_components (project_id, lower(btrim(name))) WHERE deleted_at IS NULL`
  - Index: `ix_project_components_project_active ON project_components (project_id) WHERE deleted_at IS NULL`
- **Table `task_components`:**
  - `task_component_id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY`
  - `task_id integer NOT NULL REFERENCES tasks(task_id) ON DELETE CASCADE`
  - `component_id integer NOT NULL REFERENCES project_components(component_id) ON DELETE CASCADE`
  - `created_at`, `created_by`, `deleted_at`, `deleted_by` + soft-delete trigger (`fn_prevent_hard_delete`, `fn_prevent_truncate`).
  - Unique partial index: `ux_task_components_active ON task_components (task_id, component_id) WHERE deleted_at IS NULL`
  - Indexes: `ix_task_components_task ON task_components (task_id) WHERE deleted_at IS NULL`, `ix_task_components_component ON task_components (component_id) WHERE deleted_at IS NULL`.
- **Down migration:** drops `task_components` and `project_components` triggers, indexes, tables.

### Migration 4 (Feature 2.4): `project_board_settings`
- **Table `project_board_settings`:**
  - `project_id integer PRIMARY KEY REFERENCES projects(project_id) ON DELETE CASCADE`
  - `swimlane varchar(20) NOT NULL DEFAULT 'none'` (`CHECK (swimlane IN ('none', 'epic', 'assignee', 'priority'))`)
  - `wip_limits jsonb NOT NULL DEFAULT '{}'::jsonb` (map of `stage -> positive integer | null`)
  - `card_fields jsonb NOT NULL DEFAULT '["story_points","labels","epic","due_date","fix_version","components","priority","assignee"]'::jsonb`
  - `quick_filters jsonb NOT NULL DEFAULT '[]'::jsonb` (array of `{ id, name, criteria }`)
  - `row_version integer NOT NULL DEFAULT 1`, `created_at`, `created_by`, `updated_at`, `updated_by`, `deleted_at`, `deleted_by`, soft-delete & audit triggers.
- **Down migration:** drops triggers and `project_board_settings`.

### Migration 5 (Feature 2.5): Attachments indexes & bug/task constraints
- `attachments` table already exists and supports `entity_type` (`TASK`, `PROJECT_BUG`) and `entity_id`, up to 25 MB (`26214400` bytes).
- Check/add partial index if needed (already has `ix_attachments_entity ON attachments (entity_type, entity_id, display_order ASC) WHERE deleted_at IS NULL`). No schema table changes needed unless we add an index on `(entity_type, entity_id)` for fast `COUNT(*)` — `ix_attachments_entity` already covers that! So 2.5 may need **0 migrations** (verified against `20261029110000_unified_attachments_schema.sql`).

### `schema.prisma`
- Update `schema.prisma` strictly for the new models (`saved_filters`, `saved_filter_stars`, `project_versions`, `project_components`, `task_components`, `project_board_settings`) and new relations/columns on `tasks` and `projects` only (never committing unrelated `db pull` diffs).

---

## 3. API Endpoints & Permission Rules

All endpoints require `JwtAuthGuard`, use `ProjectAccessService` / `ProjectScopePort` / `TaskAudienceService`, follow clean architecture (`domain` → `application` → `infrastructure` → `presentation`), and use parameterised Prisma / `$queryRaw` tagged templates only (no string-concatenated SQL).

### 3.1 Issues Search & Saved Filters (`TasksModule`)
| Method | Endpoint | Purpose | Permission Rule |
|---|---|---|---|
| `GET` | `/api/v1/issues` | Paginated cross-project issue search (page size 50 default, max 100), sortable (`updated_at`, `created_at`, `due_date`, `priority`, `task_code`, `title`, `stage`), supports all filters: `project_id`, `issue_type`, `stage`, `assignee_id`, `reporter_id`, `qa_assignee_id`, `label`, `epic_id`, `sprint_id`, `fix_version_id`, `component_id`, `priority`, `due_from`/`due_to`, `created_from`/`created_to`, `updated_from`/`updated_to`, `watching`, `q` (key/title/description) | Authenticated user. Admin sees all tasks; PM sees all tasks in projects they manage; regular member sees only tasks in accessible projects where they are assignee, sub-task assignee, lead, QA assignee, quick-task creator, or watcher (plus their personal/quick tasks). |
| `GET` | `/api/v1/issues/export` | Export current filtered results to `.xlsx` or `.csv` (`?format=xlsx\|csv`, capped e.g. 2,000 rows) | Same visibility scoping as `GET /api/v1/issues`. |
| `GET` | `/api/v1/issues/filters/options` | Return filter dropdown options visible to the user (accessible projects, epics, sprints, versions, components, labels, people) | Scoped to projects the user can access. |
| `GET` | `/api/v1/saved-filters` | List saved filters visible to user (`private` owned by user + `project` for projects user belongs to + starred flag) | Owner for `private`; project member/PM/Admin for `project`-scoped filters. |
| `POST` | `/api/v1/saved-filters` | Create saved filter (`name`, `share_scope`, `project_id`, `criteria`) | Any authenticated user; if `share_scope === 'project'`, user must be a member/PM of `project_id` or Admin. |
| `PATCH` | `/api/v1/saved-filters/:id` | Rename, update criteria, or change sharing | **Owner only** (403 otherwise). If changing to `project`, must have access to `project_id`. |
| `DELETE` | `/api/v1/saved-filters/:id` | Soft-delete saved filter | **Owner or Admin** (403 otherwise). |
| `POST` | `/api/v1/saved-filters/:id/star` | Star / unstar (`{ starred: boolean }`) | Anyone who can see the filter. |

### 3.2 Releases / Versions (`ProjectsModule` & `TasksModule`)
| Method | Endpoint | Purpose | Permission Rule |
|---|---|---|---|
| `GET` | `/api/v1/projects/:id/versions` | List versions with issue counts & story-point progress (done / in progress / to do) and overdue flag | Project member, PM, or Admin (`access.assertMember`). Progress counts respect viewer visibility (or project-wide summary for PM/Admin; scoped counts or project counts — see Open Questions). |
| `POST` | `/api/v1/projects/:id/versions` | Create version | Project PM or Admin (`access.assertManager`). |
| `PATCH` | `/api/v1/projects/:id/versions/:versionId` | Update version (name, description, dates, archive/unarchive) | Project PM or Admin (`access.assertManager`). |
| `DELETE` | `/api/v1/projects/:id/versions/:versionId` | Soft-delete version (clears `tasks.fix_version_id` on tasks) | Project PM or Admin (`access.assertManager`). |
| `POST` | `/api/v1/projects/:id/versions/:versionId/release` | Release version; if unresolved issues exist, move them to `move_to_version_id` (or `null` to leave). Sets `released_at`/`released_by`, logs task & project history, notifies project members | Project PM or Admin (`access.assertManager`). |
| `GET` | `/api/v1/projects/:id/versions/:versionId/release-notes` | Generated release notes grouped by issue type (`Story`, `Task`, `Bug` — bugs linked to tasks or project bugs? see Open Questions) + Markdown text | Project member, PM, or Admin (`access.assertMember`). |
| `GET` | `/api/v1/projects/:id/versions/:versionId/release-notes/export` | Export release notes as `.xlsx` | Project member, PM, or Admin (`access.assertMember`). |
| `PATCH` | `/api/v1/tasks/:id/fix-version` | Set or clear `fix_version_id` on a task; writes history & emits realtime event | Whoever can edit the task (`canEditIssueCollaborationFields`: Admin, PM, assignee, lead, QA; blocked on `completed` tasks). |
- Also extend `CreateTaskDto` / `CreateProjectTaskDto`, `UpdateTaskDto`, and `BulkTasksUseCase` (`fix_version_id`) with the same permission rules.

### 3.3 Components (`ProjectsModule` & `TasksModule`)
| Method | Endpoint | Purpose | Permission Rule |
|---|---|---|---|
| `GET` | `/api/v1/projects/:id/components` | List active components with lead info, `default_assignee`, and active issue count | Project member, PM, or Admin (`access.assertMember`). |
| `POST` | `/api/v1/projects/:id/components` | Create component (`name`, `description`, `lead_emp_id`, `default_assignee`) | Project PM or Admin (`access.assertManager`). Lead must be active member/PM of project. |
| `PATCH` | `/api/v1/projects/:id/components/:componentId` | Update component | Project PM or Admin (`access.assertManager`). |
| `DELETE` | `/api/v1/projects/:id/components/:componentId` | Soft-delete component and remove `task_components` assignments | Project PM or Admin (`access.assertManager`). |
| `PUT` | `/api/v1/tasks/:id/components` | Set `component_ids` on a task; writes history & emits realtime event | Whoever can edit the task (`canEditIssueCollaborationFields`; blocked on `completed` tasks). |
- Extend `CreateTaskUseCase`, `CreateProjectTaskDto`, `UpdateTaskUseCase`, and `BulkTasksUseCase` (`component_ids`, `add_component_ids`, `remove_component_ids`). On task creation, if `assignee_ids` is empty and `component_ids` are provided, apply `default_assignee` (`component_lead` → `lead_emp_id`, `project_lead` → `projects.project_manager_id`); never overwrite an explicit assignee.

### 3.4 Board Settings (`ProjectsModule`)
| Method | Endpoint | Purpose | Permission Rule |
|---|---|---|---|
| `GET` | `/api/v1/projects/:id/board-settings` | Get board settings (returns defaults if no row yet: `swimlane: 'none'`, empty `wip_limits`, default `card_fields`, empty `quick_filters`) | Project member, PM, or Admin (`access.assertMember`). |
| `PUT` | `/api/v1/projects/:id/board-settings` | Update `swimlane`, `wip_limits`, `card_fields`, `quick_filters`; writes a `PROJECT` activity entry and emits `project:board_settings_updated` | Project PM or Admin (`access.assertManager`). |

### 3.5 Multiple Attachments (`TasksModule`, `ProjectsModule`, `AttachmentsModule`)
- Expose `AttachmentsModule` via a new `apps/api/src/modules/attachments/public-api.ts` (clean architecture, zero new `arch:check` violations).
- Limits enforced in API: max **25 MB** per file (matches DB `ck_attachments_file_size`), max **20 files** per issue, MIME allow-list via `isShareableType` (`image/*`, `video/*`, `audio/*`, `text/*`, PDF, zip, JSON, MS Office/OpenXML; rejects empty files, `image/svg+xml`, `text/html`).
| Method | Endpoint | Purpose | Permission Rule |
|---|---|---|---|
| `GET` | `/api/v1/tasks/:id/attachments` | List active attachments on a task | Anyone who can see the task (`GetTaskDetailUseCase`). |
| `POST` | `/api/v1/tasks/:id/attachments` | Upload file (`multipart/form-data`), write `TASK` history + emit `task:attachments_updated` & `task:updated` | Anyone who can see the task (`GetTaskDetailUseCase`). |
| `GET` | `/api/v1/tasks/:id/attachments/:attachmentId/download` | Download/stream file inline (safe types) or attachment | Anyone who can see the task. |
| `DELETE` | `/api/v1/tasks/:id/attachments/:attachmentId` | Soft-delete attachment, write `TASK` history + emit `task:attachments_updated` & `task:updated` | Uploader (`created_by === empId`), project PM, or Admin (403 otherwise). |
| `GET` | `/api/v1/projects/:id/bugs/:bugId/attachments` | List active attachments for a bug (plus `legacy_attachment_url` from `project_bugs.attachment_url`) | Project member who can see the bug (`canSeeBug`). |
| `POST` | `/api/v1/projects/:id/bugs/:bugId/attachments` | Upload file to bug, write `BUG` history + emit `bug:updated` | Anyone who can see the bug (`canSeeBug`). |
| `GET` | `/api/v1/projects/:id/bugs/:bugId/attachments/:attachmentId/download` | Download/stream bug attachment | Anyone who can see the bug (`canSeeBug`). |
| `DELETE` | `/api/v1/projects/:id/bugs/:bugId/attachments/:attachmentId` | Soft-delete bug attachment, write `BUG` history + emit `bug:updated` | Uploader, project PM, or Admin. |
- **Direct `/attachments/*` hardening:** In `AttachmentsController`, enforce `JwtAuthGuard` + issue visibility/delete rules whenever `entity_type` is `TASK` or `PROJECT_BUG` so the generic endpoints cannot bypass issue permissions.

---

## 4. UI Screens & Components (Desktop + Mobile)

All UI uses Atlassian/Jira tokens (`#172B4D`, `#0052CC`, `#DEEBFF`, `#5E6C84`, `#DFE1E6`), shared `FilterButton`, `SearchSelect`, `RowActionsMenu`, `JiraModal`, `JiraAvatar`, and **no native `<select>` or `<datalist>`**.

1. **Issues Search Page (`/issues`)**:
   - Left nav (`Sidebar.tsx`): **Issues** entry under Common (plus expandable/list **Starred filters** shortcuts underneath or in a quick drawer on the Issues page).
   - Global `/` keyboard shortcut (ignored when focus is in `input`, `textarea`, `select`, or `contentEditable`) navigates to `/issues` (or focuses its search input when already there).
   - Filter bar: text input (`q`), `FilterButton` / Jira multi-filter chips for Project, Issue Type, Status, Assignee, Reporter, QA Assignee, Label, Epic, Sprint, Fix Version, Component, Priority, Due date range popover, Created/Updated range popover, and "Watching" toggle. Clear all filters button.
   - URL sync (`useSearchParams`): every filter, sort column/direction, and page number encoded cleanly in URL query params.
   - Desktop: sortable Jira issue table (Key, Type, Summary, Status lozenge, Assignee avatar, Priority icon, Due date, Updated, plus Fix version / Components chips) with server-side pagination (50/page), skeleton rows, empty state, and clicking a row opens `TaskIssuePanel`.
   - Mobile (`375px` / `<768px`): card list layout + collapsible filter sheet/drawer so nothing overflows horizontally.
   - Saved filters sidebar/bar on Issues page: Save current filter modal, Rename, Delete (confirmation), Share (`Private` vs `Project` with project picker), Star toggle, and **Export (Excel / CSV)** menu.

2. **Releases Page & Fix Version Pickers**:
   - `ProjectWorkspaceNav.tsx`: add **Releases** under `Planning` (and **Components** & **Board settings** under a new `Settings` group visible to PM/Admin).
   - `ProjectReleasesView.tsx`: version list with stacked 3-color progress bar (Done green / In Progress blue / To Do grey) toggled or shown for both issue count and story points, start/release dates, overdue badge, status lozenge (`UNRELEASED` / `RELEASED` / `ARCHIVED`), `⋯` `RowActionsMenu` (Edit, Release, Archive/Unarchive, Release notes, Delete). Stacks cleanly on mobile.
   - `ReleaseVersionModal.tsx`: if unresolved issues remain, prompts to move them to another unreleased version or leave them, then confirms release.
   - `ReleaseNotesModal.tsx`: grouped by issue type (`Story`, `Task`, `Bug`), **Copy as Markdown** button, and **Download Excel** button.
   - `FixVersionPicker.tsx` (modelled on `EpicPicker` / `SprintPicker`) in `ProjectIssueView` Details, `TaskDrawer`, `TaskFormModal`, `BulkEditModal`, and optional chip on `BoardCard` / `TaskCard`.

3. **Components Management & Pickers**:
   - `ProjectComponentsView.tsx` (PM/Admin in Project Settings): table/card list of components with description, Lead (`JiraPerson`), Default assignee badge (`Unassigned` / `Component lead` / `Project lead`), issue count (clickable to open Issues filtered by component), Create/Edit modal, Delete confirmation.
   - `ComponentPicker.tsx` (multi-select Jira dropdown, `SearchSelect`-based) in `TaskFormModal` / `CreateProjectTaskModal`, `ProjectIssueView` Details, `TaskDrawer`, `BulkEditModal`, and filter option in Issues search & Board filters.

4. **Board Settings & Upgraded `ProjectSprintBoard`**:
   - Gear button (**Board settings**) on `ProjectSprintBoard` header (PM/Admin only) opening `BoardSettingsModal.tsx` (or navigating to Settings → Board settings):
     - **Swimlanes**: `None`, `Epic`, `Assignee`, `Priority`.
     - **Column WIP limits**: optional max integer per column (`To Do`, `In Progress`, `In QA`, `On Hold`, `In Review`, `Done`).
     - **Card fields**: checkboxes for `Story points`, `Labels`, `Epic`, `Due date`, `Fix version`, `Components`, `Priority`, `Assignee`.
     - **Quick filters**: create/edit/delete/reorder named filters using the shared 2.1 filter builder criteria.
   - `ProjectSprintBoard.tsx` updates:
     - Renders named custom quick-filter toggle buttons above the board alongside existing toggles.
     - Renders column header WIP badge (`3 / 2`) in red (`bg-[#FFEBE6] text-[#BF2600] border-[#FF8F73]`) when `count > wipLimit` (never blocks drag-and-drop).
     - Groups cards into collapsible swimlane rows (`Epic`, `Assignee`, `Priority`, with an "Unassigned / No epic" lane at bottom) while preserving drag-and-drop across columns (`col:<lane>:<stage>`). On mobile, swimlanes render as collapsible accordion sections.
     - `BoardCard` respects `card_fields` config and shows `fix_version`, `components`, and `attachment_count` icon badge when present.

5. **Multiple Attachments UI**:
   - Reusable `IssueAttachmentsSection.tsx` used in `ProjectIssueView`, `TaskDrawer`, and `BugDetailsModal`:
     - Drag-and-drop dropzone + "Attach files" button + `onPaste` image upload support.
     - Per-file upload progress bar (using `XMLHttpRequest` upload progress with Bearer token).
     - Thumbnail grid for images + file cards for PDFs/docs/videos/archives, with download and delete (shown to uploader, PM, Admin).
     - **Lightbox modal** supporting both **images** (zoom/download) and **PDFs** (embedded preview via authenticated Blob URL + download).
     - On `BugDetailsModal.tsx`, also shows `bug.attachment_url` as a **Legacy attachment** item when present.
   - Show attachment count pill (`Paperclip` + count) on `BoardCard` and `TaskCard`.

---

## 5. Tests

- **API Unit Tests:**
  - Issue search query builder & visibility scoping (Admin vs PM vs Member vs Non-member).
  - Saved filters sharing/edit/delete/star rules.
  - Version validation, progress math (counts + story points), release-with-move rules, release-notes grouping.
  - Component default-assignee resolution (`none`, `component_lead`, `project_lead`, never overwriting explicit assignee).
  - Board settings validation & WIP limit evaluation.
  - Attachment size/MIME allow-list validation & delete permission policy.
- **API E2E Tests (`apps/api/test/`):**
  - `issues-search.e2e-spec.ts` (all filters, pagination, sorting, export, saved filters CRUD/star/share, 403/404/400, **explicit test that User B cannot see User A's inaccessible project issues**).
  - `project-versions.e2e-spec.ts` (CRUD, fix version on task, release + move unresolved, release notes + export, 403 for non-PM).
  - `project-components.e2e-spec.ts` (CRUD, default assignee on create, explicit assignee preserved, task component picker, bulk edit, 403 for non-PM).
  - `board-settings.e2e-spec.ts` (get defaults, PM/Admin update + activity log, 403 for member).
  - `issue-attachments.e2e-spec.ts` (upload/list/download/delete on task and bug, size/type 400 rejection, uploader/PM/Admin delete vs 403 for other member, legacy `attachment_url` preserved).
- **Web Unit Tests (explicitly added to `apps/web/package.json` `test` script):**
  - `issue-search-params.spec.ts` (URL ↔ filter state serialization/parsing).
  - `release-notes.spec.ts` (grouping by issue type & Markdown formatting).
  - `board-settings.spec.ts` (WIP warning color/threshold evaluation, swimlane grouping, quick filter matching).
  - `attachment-validation.spec.ts` (client size/MIME checks & legacy URL handling).
- **Playwright E2E (`apps/web/e2e/jira-phase4.spec.ts`, `_test` DB guard):**
  1. Search issues, save a project-shared filter, copy/open shared URL as another member.
  2. Create a version, assign fix version on an issue, release version moving unresolved issues, view release notes.
  3. Create a component with `component_lead` default assignee, create an issue with no manual assignee and verify auto-assignment.
  4. Configure board swimlanes + WIP limit, verify swimlane grouping and red WIP header warning while drag-and-drop still succeeds.
  5. Upload multiple files (including image/PDF), preview in lightbox, delete attachment.
  6. Mobile viewport check (`375×812`) across Issues search, Releases, and Board swimlanes (no horizontal overflow).
  - Screenshots saved to `apps/web/test-results/phase4-shots/`.
- **Verification commands:** `tsc` (api & web), `npm run arch:check` (stays at 71), full API unit + Web unit, all new e2e specs + Playwright, `db:migrate` → `db:rollback` → `db:migrate` on DEV, and regression checks (board DnD, backlog ranking, sprint reports, timer rules, Log work, timesheet, QA flow).

---

## 6. Open Questions for Approval

Please confirm your preferences on these points before I start coding:

1. **Issues search visibility for regular project members:**
   - Today, inside a project (`GET /projects/:id/tasks` and `visibility.ts`), a non-PM/non-Admin member sees **only** tasks assigned to them, sub-tasks assigned to them, tasks they lead, QA-test, or created (`quick`).
   - Should `/issues` follow that same strict rule (so a developer only sees their own/QA/watched issues, plus personal/quick tasks), or should project members see all issues in projects they belong to? *(Recommended: follow `visibility.ts` so `/issues` never leaks tasks hidden on the project board.)*
2. **Component default assignee vs mandatory assignee on project task creation:**
   - Today `CreateTaskUseCase` and `TaskFormModal` require at least 1 assignee (`assignee_ids.length >= 1`).
   - When creating a project task with a component whose `default_assignee` is `component_lead` or `project_lead` (`projects.project_manager_id`), leaving "Assigned To" blank will auto-assign that lead.
   - If the selected component has `default_assignee = 'none'` (or no lead), should creating a project task **allow an unassigned task** (`assignees = []`), or require picking an assignee? *(Recommended: allow unassigned project tasks when creating from a project, since `TaskCard`/`BoardCard`/`ProjectIssueView` already render "Unassigned" cleanly; alternatively require assignee only if no component default resolves one.)*
3. **Sub-tasks & Fix Version / Components:**
   - Should sub-tasks be allowed their own `fix_version_id` and `task_components`, or should only top-level issues hold them (like epics)? *(Recommended: allow on any project task/sub-task unless you prefer parent-only.)*
4. **Release notes & Bugs:**
   - Should release notes include only `tasks` with `fix_version_id = versionId` (grouped by `Story` / `Task` / `Bug` issue type), or do `project_bugs` also need an optional `fix_version_id`? *(Prompt 2.2 only specifies `tasks.fix_version_id`, and `issue_type` already has `story`, `task`, `bug`; confirming we do not touch `project_bugs` schema for versions.)*
5. **Swimlane drag-and-drop:**
   - Confirmed per 2.4: dragging a card between swimlanes on the board will **only** change its stage (column) and will **not** auto-change its epic, assignee, or priority unless you want it to.
6. **Bug attachments in `CreateBugModal`:**
   - Should we keep `CreateBugModal`'s 5 MB single-file rule on create or upgrade bug creation/details to use the unified 25 MB multi-file upload while keeping `project_bugs.attachment_url` readable as a legacy attachment? *(Recommended: keep `attachment_url` readable as a legacy item on existing bugs, and allow multi-file uploads up to 25 MB / 20 files in `BugDetailsModal` and `CreateBugModal`.)*
