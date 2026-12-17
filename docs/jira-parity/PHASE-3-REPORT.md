# Phase 3 report: Time tracking (Jira parity)

Branch: `feature/jira-parity-phase-3`, based on `develop` (`f28688f`). Not pushed and not merged.

## What was built

| Item | Commit | Result |
|---|---|---|
| 2.1 Work log table | `c1ff3c9` | `task_work_logs` table (Development / QA / Bug-fix; source: timer, manual or legacy; soft delete; edited by/at). Old JSON logs backfilled. Rule kept: `tasks.actual_minutes` = sum of the task's logs. |
| 2.2 Estimates | `e6eb4cd` | Original estimate, remaining estimate and QA estimate on tasks. Jira time bar on the issue. `PATCH /tasks/:id/estimates`. |
| 2.3 Durations and working hours | `d5c4275` | Jira duration format (`1w 2d 3h 30m`), parsed and shown using the company's hours per day and days per week. New Time tracking section in Settings. |
| 2.4 Log work | `0cbff6f` | Jira "Log work" dialog on the issue view and the task drawer: time spent, date started, work type, remaining-estimate options (adjust automatically / leave / set to), description. Edit and delete from the Work log tab. Timer sessions also lower the remaining estimate. |
| Overrun alert | `0cbff6f` | When time spent on a task (or on its sub-tasks, counted on the parent) passes the original estimate, assignees, lead and PM get one notification. The person who logged the time is not notified. The alert resets if the task drops back under its estimate. |
| 2.5 Roll-ups and 2.6 reports (API) | `c6b4cb9` | `GET /projects/:id/reports/time` (+ `/export`): estimate vs spent vs remaining, rolled up from issue to epic to sprint to project, split by work type and by person, and the issues most over estimate. Filters: date, person, work type, sprint. `GET /time-tracking/timesheet` (+ `/export`). |
| 2.6 Reports (UI) | `5b300f4` | Timesheet page and the Reports → Time Tracking view (details below). |

### Timesheet (`/timesheet`, Sidebar → Common)
- Weekly grid in Tempo style: issues down the side, Monday to Sunday across, with row, day and week totals.
- Weekends and company holidays are shaded, and holiday names are shown. Past working days with less than a full day logged show their total in red.
- Click a cell, or use **Log time** and pick an issue, to open Log work for that day.
- Who sees what:
  - Everyone sees their own timesheet.
  - A PM can switch to another person but sees only time on projects they manage, with a banner saying so.
  - An Admin can see anyone.
- Excel export. On phones the grid becomes a day-by-day list.

### Project → Reports → Time Tracking
- Filter buttons: Date, Person, Work type, Sprint.
- Summary cards: original estimate, time spent, remaining, and how many issues are over estimate.
- Bar showing the split by work type.
- List of the issues most over estimate.
- Tabs: **By epic**, **Issues** and **People**, with Jira time bars (blue = spent, orange = over the estimate).
- Excel export with Issues, Epics, Sprints and People sheets, in hours.

## Rules agreed with the owner
- On a Done issue, only the PM or an Admin can log, edit or delete work, and they must give a reason. The reason is saved in the issue history.
- Timer sessions shorter than 30 seconds are not logged.
- A parent's estimate is the sum of its sub-tasks' estimates. Overrun is checked per task, and the parent is checked using the rolled-up total.
- Weeks start on Monday.
- `project_bugs` is unchanged.

## Checks run
- API type check: passes.
- Architecture check (`arch:check`): 71 violations, the same as before Phase 3, so no new ones.
- API unit tests for tasks and projects: 42 suites, 241 tests, all passing. New tests:
  - `manage-task-work-logs.use-case.spec.ts`
  - `get-timesheet.use-case.spec.ts`
  - the `work-log-sync` spec mock was updated
- Web type check: passes. Web unit tests: 151 of 151 pass.
- Browser test `apps/web/e2e/jira-phase3.spec.ts`, run against the `pulse_test` database with all migrations applied, passes 2 of 2:
  - a developer logs time from the Timesheet in Development and QA;
  - the PM's notification count goes up (overrun alert);
  - the PM's Time Tracking report shows the over-estimate issue;
  - the PM's team timesheet shows only their projects;
  - both Excel files download.
  - Desktop and phone layouts were checked from screenshots.

## Database
Two migrations, both applied to the dev and test databases:
- `20261217120000_task_work_logs.sql`
- `20261217130000_task_estimates_and_time_settings.sql`

**Before this goes to `qa`**, apply both to the QA database by hand, after a Neon backup and with the owner's approval. The QA deploy does not run migrations.

## Follow-up: the two remaining items (branch `feature/jira-parity-phase-3-extras`)
- **Include sub-tasks** checkbox under the time tracking bar of a parent issue, in the issue view and the task drawer. On by default, and the choice is remembered in the browser.
  - **On:** time from the parent and all its sub-tasks. Original estimate = sum of the sub-tasks; remaining = sum of their remaining estimates.
  - **Off:** only the parent's own logged time and work-type split.
- **Work type filter on the project Time log tab** (Development / QA / Bug-fix). It filters:
  - the totals: Logged shows the chosen type and its share of all logged time;
  - time by person: the project tasks API now returns each person's time split by work type;
  - time by sprint and time by issue: issues and sub-tasks without time of that type are hidden;
  - the CSV export.

  While a type is chosen, the "left / over estimate" text and bug time are hidden, because estimates and bug time are not split by work type.
- Checks:
  - web and API type checks pass; `arch:check` stays at 71;
  - web unit tests 155/155, including the new `time-tracking-rollup.spec.ts`;
  - API unit tests 241/241;
  - `jira-phase3.spec.ts` 4/4.
