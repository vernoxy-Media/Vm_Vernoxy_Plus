import type { CreateNotificationUseCase } from '../../../notifications/public-api';
import type { BugWorkRepositoryPort, PausedBugTimer, ResumableBugTimer, RunningBugTimer } from '../../domain/ports/bug-work.repository.port';
import type { TaskRepositoryPort } from '../../domain/ports/task.repository.port';
import type {
  PausedTimer,
  ResumableTimer,
  RunningTimer,
  TaskTimerRepositoryPort,
  TimerPauseReason,
} from '../../domain/ports/task-timer.repository.port';
import type { TaskWorkLogRepositoryPort } from '../../domain/ports/task-work-log.repository.port';
import type { TimeTrackingSettingsPort } from '../../domain/ports/time-tracking-settings.port';
import { decideForgottenTimer } from '../../domain/services/forgotten-timer';
import { formatJiraDuration } from '../../domain/services/duration-format';
import { notifyOverrun } from './manage-task-work-logs.use-case';

export interface MyTimerResult {
  running: RunningTimer[];
  resumable: ResumableTimer | null;
  /** The person's timer is on a bug. */
  running_bugs: RunningBugTimer[];
  resumable_bug: ResumableBugTimer | null;
  server_time: string;
}

const AUTO_STOP_TEXT: Record<TimerPauseReason, string> = {
  break: 'you started a break',
  punch_out: 'you punched out',
  switched: 'you started other work',
  max_session: 'it ran for a full working day',
  day_end: 'it was still running at the end of the day',
};

/**
 * Jira / Tempo style timer rules, on top of the work-session timer:
 *  - one running timer per person, on a task or on a bug (enforced when a timer starts);
 *  - attendance "Start break" and "Punch out" pause the person's timer;
 *  - a forgotten timer is stopped by a job and the person is asked to review it.
 */
export class TaskTimerUseCase {
  constructor(
    private readonly timers: TaskTimerRepositoryPort,
    private readonly taskRepo: TaskRepositoryPort,
    private readonly createNotification: CreateNotificationUseCase,
    private readonly workLogRepo?: TaskWorkLogRepositoryPort,
    private readonly settings?: TimeTrackingSettingsPort,
    private readonly bugWork?: BugWorkRepositoryPort,
  ) {}

  async getMine(empId: number): Promise<MyTimerResult> {
    // If the job could not run (serverless, restarts), a forgotten timer is stopped when its owner comes back
    await this.stopForgottenTimers(new Date(), 'Asia/Kolkata', empId).catch(() => undefined);
    const [tasks, bugs] = await Promise.all([
      this.timers.findForEmployee(empId),
      this.bugWork ? this.bugWork.findForEmployee(empId) : { running: [], resumable: null },
    ]);
    // One thing to resume, the last one paused, and nothing while a timer is running
    const busy = tasks.running.length + bugs.running.length > 0;
    const bugIsLater = Boolean(bugs.resumable && (!tasks.resumable || bugs.resumable.paused_at > tasks.resumable.paused_at));
    return {
      running: tasks.running,
      resumable: busy || bugIsLater ? null : tasks.resumable,
      running_bugs: bugs.running,
      resumable_bug: !busy && bugIsLater ? bugs.resumable : null,
      server_time: new Date().toISOString(),
    };
  }

  /** The person starts working on a bug: whatever else they were timing is paused. */
  async pauseOthersForBug(empId: number, bugId: number): Promise<{ paused_other_tasks: PausedTimer[]; paused_other_bugs: PausedBugTimer[] }> {
    const now = new Date();
    const [tasks, bugs] = await Promise.all([
      this.timers.pauseAllForEmployee(empId, '', now, 'switched'),
      this.bugWork?.pauseAllForEmployee(empId, now, 'switched', bugId) ?? [],
    ]);
    await this.afterPause(tasks, empId);
    return { paused_other_tasks: tasks, paused_other_bugs: bugs };
  }

  /** Called by attendance: pause whatever the person has running. Never throws. */
  async pauseForAttendance(empId: number, actorName: string, at: Date, reason: 'break' | 'punch_out'): Promise<PausedTimer[]> {
    await this.bugWork?.pauseAllForEmployee(empId, at, reason).catch(() => undefined);
    try {
      const paused = await this.timers.pauseAllForEmployee(empId, actorName, at, reason);
      await this.afterPause(paused, empId);
      return paused;
    } catch {
      return [];
    }
  }

  async dismissResume(empId: number, item: { task_id?: number; bug_id?: number }): Promise<void> {
    if (item.task_id) await this.timers.dismissResumable(empId, item.task_id);
    if (item.bug_id) await this.bugWork?.dismissResumable(empId, item.bug_id);
  }

  /** The forgotten-timer job: stop timers that outlived the working day and tell their owners. */
  async stopForgottenTimers(now = new Date(), timeZone = 'Asia/Kolkata', empId?: number): Promise<PausedTimer[]> {
    const cfg = this.settings ? await this.settings.getSettings().catch(() => null) : null;
    const maxMinutes = Math.round((cfg?.working_hours_per_day ?? 8) * 60);
    const stopped: PausedTimer[] = [];
    for (const t of await this.timers.listRunning(empId)) {
      const decision = decideForgottenTimer({
        startedAt: new Date(t.timer_started_at),
        punchOutAt: t.punch_out_at ? new Date(t.punch_out_at) : null,
        now,
        maxMinutes,
        timeZone,
      });
      if (!decision) continue;
      const paused = await this.timers.pauseOne(t.task_id, decision.endAt, decision.reason).catch(() => null);
      if (!paused) continue;
      stopped.push(paused);
      await this.afterPause([paused], t.employee_id);
      await this.createNotification
        .executeMany([
          {
            recipient_id: t.employee_id,
            kind: 'task_timer_auto_stopped',
            title: `Timer stopped: ${paused.task_code}`,
            body:
              `Your timer on "${paused.title}" was stopped because ${AUTO_STOP_TEXT[decision.reason]}. ` +
              `${formatJiraDuration(paused.logged_minutes, cfg ?? undefined)} was logged. Please check the work log and correct it if needed.`,
            entity_type: 'task',
            entity_id: paused.task_id,
            created_by: t.employee_id,
          },
        ])
        .catch(() => undefined);
    }
    await this.stopForgottenBugTimers(now, timeZone, maxMinutes, empId);
    return stopped;
  }

  private async stopForgottenBugTimers(now: Date, timeZone: string, maxMinutes: number, empId?: number): Promise<void> {
    if (!this.bugWork) return;
    for (const t of await this.bugWork.listRunning(empId)) {
      const decision = decideForgottenTimer({
        startedAt: new Date(t.timer_started_at),
        punchOutAt: t.punch_out_at ? new Date(t.punch_out_at) : null,
        now,
        maxMinutes,
        timeZone,
      });
      if (!decision) continue;
      const paused = await this.bugWork.pauseOne(t.bug_id, decision.endAt, decision.reason).catch(() => null);
      if (!paused) continue;
      await this.createNotification
        .executeMany([
          {
            recipient_id: t.employee_id,
            kind: 'bug_timer_auto_stopped',
            title: `Timer stopped: ${paused.bug_code}`,
            body: `Your timer on "${paused.title}" was stopped because ${AUTO_STOP_TEXT[decision.reason]}. Please check its time and log any missing work.`,
            entity_type: 'bug',
            entity_id: paused.bug_id,
            created_by: t.employee_id,
          },
        ])
        .catch(() => undefined);
    }
  }

  /** A stopped session may push a task over its estimate: alert once, as on a manual pause. */
  private async afterPause(paused: PausedTimer[], actorEmpId: number): Promise<void> {
    if (!this.workLogRepo) return;
    for (const p of paused) {
      const overrun = await this.workLogRepo.claimOverrunAlerts(p.task_id).catch(() => [] as number[]);
      if (overrun.length) await notifyOverrun(this.taskRepo, this.createNotification, overrun, actorEmpId).catch(() => undefined);
    }
  }
}
