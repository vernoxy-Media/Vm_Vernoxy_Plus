# Task timer rules (Jira / Tempo style)

## Rules
| Situation | What happens |
|---|---|
| Start a task while another is running | One timer per person. The other task is paused and its time is logged. The person sees "TASK-12 paused (25m logged). Only one timer runs at a time." |
| Attendance: Start break | The running timer is paused at the break start, so break time is never added to the task. |
| Attendance: Resume work | Nothing starts by itself. The top bar and dashboard offer **Resume TASK-12** (one click) or **Dismiss**. The offer lasts 12 hours. |
| Attendance: Punch out | The running timer stops at the punch-out time. |
| Forgot to pause and forgot to punch out | One session is capped at *working hours per day* (Settings, 8h by default). A timer still running past midnight stops at the end of the day it started. The owner gets the notification "Timer stopped: TASK-12" and can correct the entry with Log work. |
| QA tester on an In QA task | Start testing and Pause testing in the issue view and task drawer. The time is logged as QA work and counts as their one timer. |

## Where it shows
- **Top bar (every page):** `TASK-12 0:42:10 ⏸` ticks live. Click the code to open the task, or ⏸ to pause. After a break it shows `TASK-12 paused [Resume] ✕`.
- **Home dashboard:** a "Current timer" card (or "Timer paused" with Resume / Dismiss).

## Technical notes
- Migration `database/migrations/20261217150000_task_timer_pause_reason.sql` adds `tasks.timer_paused_reason`, `timer_paused_at`, `timer_paused_by` and a partial index. **QA needs it applied (after a Neon backup) before this code is deployed there.**
- API: `GET /api/v1/my-timer`, `POST /api/v1/my-timer/dismiss-resume`. Starting a task returns `paused_other_tasks`.
- The forgotten-timer job runs every 10 minutes. Set `TASK_TIMER_JOBS_ENABLED=false` to turn it off. It is off in tests. On serverless hosts the same check also runs when the person opens the app (`GET /my-timer`), so a timer is never left running.
- Each auto pause writes an activity entry ("Work session paused (Xm logged): …").
- e2e: `apps/web/e2e/task-timer-rules.spec.ts`.
