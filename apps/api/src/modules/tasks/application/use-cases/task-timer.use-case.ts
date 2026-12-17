import type { CreateNotificationUseCase } from '../../../notifications/public-api';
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
  server_time: string;
}

const AUTO_STOP_TEXT: Record<TimerPauseReason, string> = {
  break: 'you started a break',
  punch_out: 'you punched out',
  switched: 'you started another task',
  max_session: 'it ran for a full working day',
  day_end: 'it was still running at the end of the day',
};

/**
 * Jira / Tempo style timer rules, on top of the work-session timer:
 *  - one running timer per person (enforced when a timer starts);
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
  ) {}

  async getMine(empId: number): Promise<MyTimerResult> {
    // If the job could not run (serverless, restarts), a forgotten timer is stopped when its owner comes back
    await this.stopForgottenTimers(new Date(), 'Asia/Kolkata', empId).catch(() => undefined);
    const res = await this.timers.findForEmployee(empId);
    return { ...res, server_time: new Date().toISOString() };
  }

  /** Called by attendance: pause whatever the person has running. Never throws. */
  async pauseForAttendance(empId: number, actorName: string, at: Date, reason: 'break' | 'punch_out'): Promise<PausedTimer[]> {
    try {
      const paused = await this.timers.pauseAllForEmployee(empId, actorName, at, reason);
      await this.afterPause(paused, empId);
      return paused;
    } catch {
      return [];
    }
  }

  async dismissResume(empId: number, taskId: number): Promise<void> {
    await this.timers.dismissResumable(empId, taskId);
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
    return stopped;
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
