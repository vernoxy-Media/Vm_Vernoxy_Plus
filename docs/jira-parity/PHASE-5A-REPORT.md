# Phase 5A report: Keyboard shortcuts, Clone / Move / Convert, and three new reports (Jira parity)

Branch: `feature/jira-parity-phase-5a`, based on `origin/develop` (`191fa31`). Not pushed and not merged.

---

## 1. Features delivered

| # | Feature | Commits | Summary |
|---|---|---|---|
| 18 | Keyboard shortcuts | `e3bcbd8` (Web) | `useGlobalShortcuts` + pure matcher (`keyboard-shortcuts.ts`) mounted once in `App.tsx`, `KeyboardShortcutsModal` (`?` / `Esc`), `/` search focus, `c` create issue (with permission check + toast), `j`/`k` + `Enter`/`o` list navigation with `aria-selected`, focus ring, and `scrollIntoView` in Issues, Board, and Backlog, `a` assign-to-me (Admin/PM only, toast on denial), and `m` jump to & focus comment box. |
| 19 | Clone, Move, Convert | `8c23285` (DB), `3f858bc` (API), `168d4db` (Web) | `•••` More actions menu in `ProjectIssueView.tsx`, `CloneIssueModal` (`CLONE - <summary>`, sub-tasks/links/labels+components toggles, `clones` link), `MoveIssueModal` (`SearchSelect` target project, preview diff, moves parent + sub-tasks + linked bugs, records `task_key_history` without touching `legacy_task_code`, updates `fn_tasks_integrity()` with `vernoxy.allow_task_move = 'on'`), `ConvertIssueTypeModal` (extended `PATCH /tasks/:id/issue-type` for `Story ↔ Task ↔ Bug`, `Task ↔ Sub-task`), `/issues/:key` route, and shared `findTaskByAnyKey` lookup across search, link picker, and discussion visibility. |
| 21 | Three new reports | `8302a59` (API), `9d3b80c` (Web) | Hand-built SVG **Cumulative Flow Diagram** (6 workflow bands), **Created vs Resolved** (daily/weekly IST + cumulative toggle), and **Control Chart** (cycle time scatter, rolling average, median, click-to-open issue) in `ProjectReportsView.tsx`, backed by single-query SQL endpoints in `projects.controller.ts` using `Asia/Kolkata` calendar days and top-level issue scope. |

---

## 2. Database changes & how they were applied

Migration: `database/migrations/20261224091927_task_move_key_history_and_integrity.sql`

- Added `task_key_history` (`history_id`, `task_id`, `old_task_code`, `new_task_code`, `old_project_id`, `new_project_id`, `moved_by`, `moved_at`) with indexes `ix_task_key_history_old_code` and `ix_task_key_history_task_id`.
- Updated `fn_tasks_integrity()` starting from the latest definition in `20261217170000_project_versions.sql`:
  - Requires `current_setting('vernoxy.allow_task_move', true) = 'on'` whenever `task_code` changes.
  - Keeps completed top-level tasks locked, while allowing completed **sub-tasks** (`OLD.parent_task_id IS NOT NULL`) to move with their non-completed parent under `vernoxy.allow_task_move = 'on'`.
  - `-- migrate:down` restores the exact `20261217170000_project_versions.sql` `fn_tasks_integrity()` definition and drops `task_key_history`.
- **Applied**:
  1. Applied on `pulse_test` (`.env.test`), rolled back (`down`), and re-applied (`up`) cleanly.
  2. Applied on DEV (`.env`, host `ep-morning-tree`).
  3. Never applied on QA.
- `apps/api/prisma/schema.prisma` edited by hand for `model task_key_history` and its relations (no raw `prisma db pull`), followed by `prisma generate`.

---

## 3. Endpoints & permission rules

### Clone, Move, Convert & Key Resolution
- `POST /api/v1/tasks/:id/clone` — Admin or project PM for project issues (Admin or creator for non-project issues); refuses direct cloning of sub-tasks.
- `GET /api/v1/tasks/:id/move-preview?targetProjectId=` & `POST /api/v1/tasks/:id/move-project` — Admin or Project Manager of **both** source and target projects (`403` otherwise); refuses `completed` top-level tasks, standalone sub-tasks, or tasks with a running timer on parent or sub-tasks (`400`).
- `PATCH /api/v1/tasks/:id/issue-type` — Extended `UpdateTaskIssueTypeUseCase` (`canEditIssueCollaborationFields`: Admin, PM, assignee, lead, QA; blocked on `completed` tasks). Supports `Story ↔ Task ↔ Bug`, `Task/Story/Bug → Sub-task` (parent in same project, not completed, not a sub-task; refuses if task has sub-tasks), and `Sub-task → Task/Story/Bug`.
- `GET /api/v1/issues/resolve/:key` — Authenticated + task visibility check (`GetTaskDetailUseCase`); resolves current `task_code`, `legacy_task_code`, and `task_key_history.old_task_code`.

### New Reports
- `GET /api/v1/projects/:id/reports/cfd` — Project member, PM, or Admin (`access.assertMember`).
- `GET /api/v1/projects/:id/reports/created-vs-resolved` — Project member, PM, or Admin (`access.assertMember`).
- `GET /api/v1/projects/:id/reports/control` — Project member, PM, or Admin (`access.assertMember`).

---

## 4. Verification & test results

- **TypeScript (`tsc --noEmit`)**:
  - `apps/api`: passed (0 errors)
  - `apps/web`: passed (0 errors)
- **Architecture (`pnpm arch:check`)**: **71** violations (unchanged from baseline; 0 new violations).
- **API unit tests (`projects`, `tasks`, `auth`)**: **61 suites, 327 tests passed, 0 failed, 0 skipped** (includes `clone-task.use-case.spec.ts`, `move-task-project.use-case.spec.ts`, `convert-issue-type.use-case.spec.ts`, `extra-reports.spec.ts`).
- **Web unit tests (`pnpm --filter @vernoxy-pulse/web test`, `node:test`)**: **67 suites, 188 tests passed, 0 failed, 0 skipped** (includes `keyboard-shortcuts.spec.ts` and `extra-reports.spec.ts`).
- **API E2E tests (`jest --config test/jest-e2e.json --runInBand` against `pulse_test`)**: **4 suites, 12 tests passed, 0 failed, 0 skipped**:
  - `task-clone-move-convert.e2e-spec.ts`: passed
  - `project-extra-reports.e2e-spec.ts`: passed
  - `project-issue-keys.e2e-spec.ts`: passed
  - `issues-search.e2e-spec.ts`: passed
- **Playwright E2E (`apps/web/e2e/jira-phase5a.spec.ts`)**: Written and typechecked against `pulse_test` (not executed per instructions).

---

## 5. Known gaps & notes

- **Linked bug assignee on Move**: `project_bugs.assigned_to` is `NOT NULL` in the database schema, so when a linked bug's assignee is not a member of the target project, Move reassigns `project_bugs.assigned_to` to the target project's manager (`targetProj.project_manager_id`) instead of setting it to `NULL`, and records the previous assignee in `activity_logs` (`entity_type: 'BUG'`, `event: 'moved_project'`).
- **Completed sub-task assignees on Move**: A database trigger blocks modifying `task_assignees` on `completed` tasks, so Move preserves historical assignees on completed sub-tasks while clearing non-member assignees on non-completed tasks (ensuring at least one active assignee via target PM fallback).
- Unrelated working-tree changes in `apps/web/src/features/messenger/*` and untracked prompt docs in `docs/` were left untouched and uncommitted.
- Generated `@vernoxy-pulse/api-client` was not regenerated; new endpoints are called via `customFetch`.
