# Phase 4 report: Search and Project Tools (Jira parity)

Branch: `feature/jira-parity-phase-4`, based on `develop` (`b3ee121`). Not pushed and not merged.

---

## 1. Features delivered

| # | Feature | Commits | Summary |
|---|---|---|---|
| 2.1 | Advanced search & saved filters | `6e42599` (API), `e8b72b9` (UI), `3797032` (visibility fix) | Cross-project `/issues` search page in left nav with global `/` shortcut, 15+ filter dimensions, URL sync (`useSearchParams`), Excel/CSV export, and `saved_filters` + `saved_filter_stars` (private/project sharing, star, rename, delete). |
| 2.2 | Releases / versions | `1be163b` (API), `41d5649` (UI) | `project_versions` table & `tasks.fix_version_id`, Releases view under Planning with 3-color issue/story-point progress bars, `FixVersionPicker`, Release modal (move unresolved issues), and auto-generated Release Notes (Markdown copy + Excel export). |
| 2.3 | Components & default assignee | `a4374f6` (API), `9ca2322` (UI) | `project_components` & `task_components`, Components view under Settings (PM/Admin) with clickable issue counts opening `/issues`, `ComponentPicker` in create/edit/details/drawer/bulk-edit, board/search filters, and `component_lead` / `project_lead` default-assignee resolution (never overwrites an explicit assignee). |
| 2.4 | Board settings | `84d0a85` (API), `fce4e4d` (UI), `124a9a9` (domain purity fix) | `project_board_settings` table, `GET`/`PUT /projects/:id/board-settings` (PM/Admin only, activity log + `project:board_settings_updated`), `BoardSettingsModal`, collapsible swimlanes (`none`, `epic`, `assignee`, `priority`), red WIP limit header warnings (never blocks drops), configurable card fields, custom quick filters, and mobile accordion swimlanes. |
| 2.5 | Multiple attachments | `51089b7` (API), `b1de0ff` (UI) | Hardened `AttachmentsController` (`JwtAuthGuard` + `TASK` / `PROJECT_BUG` visibility & delete rules + `isShareableType` + 25 MB / 20 files limit), `attachments/public-api.ts`, `/tasks/:id/attachments` and `/projects/:id/bugs/:bugId/attachments` endpoints, `IssueAttachmentsSection` (drag-and-drop, paste image, upload progress bars, image thumbnails, image/PDF authenticated lightbox), legacy `project_bugs.attachment_url` preserved, and `attachment_count` pills on `BoardCard` & `TaskCard`. |

---

## 2. Database migrations (in apply order)

Apply these to QA **by hand** in order before deploying (after a Neon backup and with owner approval):

1. `20261217160000_issue_search_and_saved_filters.sql` — `saved_filters`, `saved_filter_stars`, and `tasks` search indexes (`ix_tasks_task_code_trgm`, `ix_tasks_description_trgm`, `ix_tasks_created_by`, `ix_tasks_updated_at`).
2. `20261217170000_project_versions.sql` — `project_versions`, `tasks.fix_version_id`, `ix_tasks_fix_version_id`, and `fn_tasks_integrity()` update.
3. `20261217180000_project_components.sql` — `project_components` and `task_components`.
4. `20261223092447_project_board_settings.sql` — `project_board_settings` (`swimlane`, `wip_limits`, `card_fields`, `quick_filters`, `row_version`).

*(Feature 2.5 reuses the existing `attachments` table; no new migration required.)*

Rollback/re-apply verified on DEV for `20261223092447_project_board_settings.sql` (`pnpm db:rollback` → `pnpm db:migrate`). Applied to `pulse_test` (`.env.test`) as well.

---

## 3. Endpoints & permission rules

### 2.1 Issues Search & Saved Filters
- `GET /api/v1/issues`, `GET /api/v1/issues/export`, `GET /api/v1/issues/filters/options` — Authenticated; Admin sees all tasks, PM sees all tasks in managed projects, regular members see only tasks in accessible projects where they are assignee, sub-task assignee, lead, QA assignee, quick-task creator, or watcher.
- `GET /api/v1/saved-filters`, `POST /api/v1/saved-filters`, `POST /api/v1/saved-filters/:id/star` — Private filters visible to owner; project-shared filters visible/creatable/starrable by project members, PM, or Admin.
- `PATCH /api/v1/saved-filters/:id` — Owner only (`403` otherwise).
- `DELETE /api/v1/saved-filters/:id` — Owner or Admin (`403` otherwise).

### 2.2 Releases / Versions
- `GET /api/v1/projects/:id/versions`, `GET /api/v1/projects/:id/versions/:versionId/release-notes`, `GET /api/v1/projects/:id/versions/:versionId/release-notes/export` — Project member, PM, or Admin (`access.assertMember`).
- `POST /api/v1/projects/:id/versions`, `PATCH /api/v1/projects/:id/versions/:versionId`, `DELETE /api/v1/projects/:id/versions/:versionId`, `POST /api/v1/projects/:id/versions/:versionId/release` — Project PM or Admin (`access.assertManager`).
- `PATCH /api/v1/tasks/:id/fix-version` — Task collaboration editors (Admin, PM, assignee, lead, QA; blocked on `completed` tasks).

### 2.3 Components
- `GET /api/v1/projects/:id/components` — Project member, PM, or Admin (`access.assertMember`).
- `POST /api/v1/projects/:id/components`, `PATCH /api/v1/projects/:id/components/:componentId`, `DELETE /api/v1/projects/:id/components/:componentId` — Project PM or Admin (`access.assertManager`).
- `PUT /api/v1/tasks/:id/components` — Task collaboration editors (Admin, PM, assignee, lead, QA; blocked on `completed` tasks).

### 2.4 Board Settings
- `GET /api/v1/projects/:id/board-settings` — Project member, PM, or Admin (`access.assertMember`); returns defaults when no row exists.
- `PUT /api/v1/projects/:id/board-settings` — Project PM or Admin only (`access.assertManager`, `403` for members); writes `PROJECT` `board_settings_updated` activity log and emits `project:board_settings_updated`.

### 2.5 Multiple Attachments
- `GET /api/v1/attachments/:id/download`, `GET /api/v1/attachments/:entityType/:entityId`, `GET /api/v1/attachments/:id`, `POST /api/v1/attachments/upload`, `DELETE /api/v1/attachments/:id` — Hardened with `JwtAuthGuard` and `TASK` / `PROJECT_BUG` visibility & delete rules + `isShareableType` + 25 MB / 20 files limit.
- `GET /api/v1/tasks/:id/attachments`, `POST /api/v1/tasks/:id/attachments`, `GET /api/v1/tasks/:id/attachments/:attachmentId/download` — Anyone who can see the task (`GetTaskDetailUseCase`).
- `DELETE /api/v1/tasks/:id/attachments/:attachmentId` — Uploader, project PM, or Admin (`403` otherwise).
- `GET /api/v1/projects/:id/bugs/:bugId/attachments`, `POST /api/v1/projects/:id/bugs/:bugId/attachments`, `GET /api/v1/projects/:id/bugs/:bugId/attachments/:attachmentId/download` — Project member who can see the bug (`canSeeBug`).
- `DELETE /api/v1/projects/:id/bugs/:bugId/attachments/:attachmentId` — Uploader, project PM, or Admin (`403` otherwise).

---

## 4. Verification & test results

- **TypeScript (`tsc --noEmit`)**:
  - `apps/api`: passed (0 errors)
  - `apps/web`: passed (0 errors)
- **Architecture (`pnpm arch:check`)**: 71 violations (unchanged from baseline; 0 new violations).
- **API unit tests (`pnpm --filter @vernoxy-pulse/api test:unit`)**: **127 suites, 1056 tests passed, 0 failed, 0 skipped**.
- **Web unit tests (`pnpm --filter @vernoxy-pulse/web test`)**: **62 suites, 173 tests passed, 0 failed, 0 skipped** (includes `issue-search-params.spec.ts`, `release-notes.spec.ts`, `component-rules.spec.ts`, `board-settings.spec.ts`, `attachment-validation.spec.ts`).
- **Phase 4 API E2E tests (`apps/api/test/*.e2e-spec.ts` against `pulse_test`)**:
  - `issues-search.e2e-spec.ts`: passed
  - `project-versions.e2e-spec.ts`: passed
  - `project-components.e2e-spec.ts`: passed
  - `board-settings.e2e-spec.ts`: passed
  - `issue-attachments.e2e-spec.ts`: passed
- **Playwright E2E (`apps/web/e2e/jira-phase4.spec.ts` against `pulse_test`)**: **6 passed, 0 failed, 0 skipped**:
  1. `2.1 Issues search, "/" shortcut, save & star shared filter, shared link & mobile view`
  2. `2.2 Releases: create versions, set fix version, release with move, and view release notes`
  3. `2.3 Components: create component with default assignee, pre-fill create form, verify count & board chip`
  4. `2.4 Board settings: configure swimlanes & WIP limit, verify red warning & drag-and-drop`
  5. `2.5 Multiple attachments: upload PNG & PDF on issue, preview in lightbox, delete attachment`
  6. `Mobile 375x812 viewport: Issues search & Releases have no horizontal overflow`

---

## 5. Screenshots (`apps/web/test-results/phase4-shots/`)

- `2.1-issues-search-desktop.png`
- `2.1-issues-search-mobile.png`
- `2.2-releases-list.png`
- `2.2-release-notes.png`
- `2.3-components.png`
- `2.4-board-settings.png`
- `2.5-attachments-lightbox.png`
- `mobile-issues.png`
- `mobile-releases.png`

---

## 6. Known limitations & notes

- Generated `@vernoxy-pulse/api-client` was intentionally not regenerated (per Phase 4 instructions); new endpoints are called via small typed API modules using `customFetch`.
- Unrelated working-tree changes in `apps/web/src/features/messenger/*` and untracked prompt docs in `docs/` were left untouched and uncommitted.
- Regression checks (board drag-and-drop, backlog ranking, sprint reports, bulk edit, timer rules, Log work, timesheet, QA flow, legacy bug `attachment_url`, Issues search, Releases) remain intact; full Playwright suite + all 5 Phase 4 API E2E specs + full API/Web unit suites passed after the final code edit.

---

## 7. Review fixes (after the Phase 4 UI review)

The UI review found gaps against the Jira standard. All of them are fixed on this branch (not pushed).

| Finding | Fix |
|---|---|
| Components page showed **0 issues** after an issue was created with that component (cached for 45 min), and the Playwright check passed falsely because it matched the digit "1" anywhere in the row (the lead's name contains digits). | The Components and Releases views always refetch when opened, and a task change in the project now refreshes component counts and release progress. The test now reads the Issues cell itself (`component-issue-count-<id>`) and expects exactly `1`. |
| Swimlanes repeated the column headers inside every lane, showed a per-lane WIP badge, scrolled each lane on its own (columns drifted out of line) and had a dead collapse button in every lane cell. | Jira layout: column headers once at the top (sticky), WIP `count / limit` only there and counted across all lanes (`countByStage`), one shared scroll area so every lane uses the same column grid, lane cells are plain drop targets, the lane name stays visible while scrolling sideways. Lane headers show the assignee avatar, epic colour or priority icon and "(n issues)". Mobile lanes group cards by status. |
| "Board settings" button sat among the filters. | Moved into the board's ⋯ menu as **Configure board** (PM/Admin only). |
| The mobile Playwright check captured loading skeletons, and mobile board / attachments / components were never checked. | The mobile test waits for real data. New screenshots: `mobile-board-swimlanes.png`, `mobile-issue-attachments.png`, `mobile-components.png`. |
| Components table was cut off on phones (default assignee, issue count and actions hidden). | Found by the new mobile check. Phones now get one card per component with every field. |
| Releases dates showed as `2027-02-01`. | Shown as `1 Feb 2027`, like the rest of the project screens. |
| Issues table: type column titled "T", Key before Type, Summary squeezed, project chip inside the summary. | Columns are Type, Key, Summary…; sentence-case headers; the project key sits under the issue key; fixed layout so long names truncate and Summary keeps its room. |
| Attachments sat below Linked issues. | Moved directly below Description in the issue view and the task drawer (Playwright checks the order). |
| Create/Edit task form had 7 native `<select>` (project, assignee, sprint, QA, lead, priority, task type). | All replaced with the shared `SearchSelect`; behaviour and validation unchanged. |

New test: dragging the PM's To Do card into another person's lane, In Progress column, changes **only the stage**: the card stays in the PM's lane (assignee unchanged).

Issue keys: at first left as `TSK-YYYY-NNNN`; the user then asked for Jira-style per-project keys (section 8).

### Verification after the fixes
- `tsc --noEmit` (web): 0 errors. No API code changed.
- Web unit tests: **175 passed, 0 failed** (2 new swimlane tests).
- `arch:check`: **71** (unchanged).
- Playwright `jira-phase4.spec.ts`: **6/6 passed** against the `pulse_test` DB (API on 3210 with local file storage, web on 5181).

## 8. Jira project keys

Every project has a **key** (`PWA`) and its issues are numbered `PWA-1`, `PWA-2`, ... as in Jira. Sub-tasks take the next number of their project too (`PWA-3`, not `PWA-1-01`). Tasks outside any project keep `TSK-YYYY-NNNN`.

| Part | What it does |
|---|---|
| Migration `20261223150000_project_issue_keys.sql` | Adds `projects.project_key` (2-10 capitals or digits, starting with a letter; unique, never reused) and `tasks.legacy_task_code`. Gives every project a key from its name (initials of up to 4 words, or the first 3 letters of one word, numbered when taken: `TP1`, `TP2`). Renumbers the issues of each project in creation order and keeps the old code in `legacy_task_code`. Rewrites old `[TSK-…]` comment prefixes in the team chat. Seeds one counter per project. A project inserted without a key (scripts, seeds, tests) gets one from a trigger. The down migration restores the old codes. |
| Create project form | New **Key** field under the name. It follows the name until the user types their own, keeps capitals and digits only, shows "Issues will be keyed KEY-1, KEY-2, ...", and warns at once when the key is taken (`GET /projects/key-check`, Admin only). In Edit the key is read-only, next to the project number. |
| API | `POST /projects` accepts `project_key` (suggested when left out; 400 when malformed, reserved (`TSK`, `BUG`) or taken). Issues created from a project, from the task form with a project, and sub-tasks all use the project counter. Search (Issues, link picker, task list) also finds the old `TSK-…` code. The Issues table sorts keys by number (`PWA-2` before `PWA-10`). |
| Screens | Projects list, project sidebar, drawer header and Summary show the key (the project number stays as its own row or tooltip). The Issues table shows the project name under the key. The board's sub-task list shows the full sub-task key. |

Not done: changing a project's key after creation. Jira allows it and keeps old keys working; here the key is fixed once set.

Applied on `pulse_test` and on the DEV DB (old codes backed up first). Not applied on QA.

### Verification
- `tsc --noEmit`: API 0 errors, web 0 errors.
- API unit tests (projects + tasks): **285 passed**, including the new `project-key.spec.ts`.
- Web unit tests: **178 passed**, including the new `project-key.spec.ts`.
- API e2e `project-issue-keys.e2e-spec.ts`: **2/2** (suggestion, taken and malformed keys refused, `KEY-1`, `KEY-2`, sub-task `KEY-3`, a separate counter per project).
- Playwright `jira-project-keys.spec.ts` + `jira-phase4.spec.ts`: **7/7 passed**.
- Migration rolled back and re-applied on `pulse_test`: the old codes come back exactly.
- `arch:check`: **71** (unchanged).
