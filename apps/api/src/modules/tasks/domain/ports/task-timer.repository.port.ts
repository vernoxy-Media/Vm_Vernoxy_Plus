/** Why the system (not the person) stopped a running task timer. */
export type TimerPauseReason = 'break' | 'punch_out' | 'switched' | 'max_session' | 'day_end';

export interface RunningTimer {
  task_id: number;
  task_code: string;
  title: string;
  stage: string;
  project_id: number | null;
  timer_started_at: Date;
  /** The person is the task's tester and the task is In QA (a testing timer). */
  as_tester: boolean;
}

export interface PausedTimer {
  task_id: number;
  task_code: string;
  title: string;
  logged_minutes: number;
}

/** A timer the system paused for a break, offered again on "Resume work". */
export interface ResumableTimer {
  task_id: number;
  task_code: string;
  title: string;
  paused_at: Date;
  reason: TimerPauseReason;
}

/** A running timer with what the job needs to decide whether it was forgotten. */
export interface TimerForReview {
  task_id: number;
  task_code: string;
  title: string;
  employee_id: number;
  employee_name: string;
  timer_started_at: Date;
  /** Punch-out on the day the timer was started, if any (after the timer started). */
  punch_out_at: Date | null;
}

export interface TaskTimerRepositoryPort {
  /** The person's running timer(s) and a timer they can resume after a break. */
  findForEmployee(empId: number): Promise<{ running: RunningTimer[]; resumable: ResumableTimer | null }>;
  /** Stops every timer the person has running, at `endedAt`, and logs the time. */
  pauseAllForEmployee(
    empId: number,
    actorName: string,
    endedAt: Date,
    reason: TimerPauseReason,
    exceptTaskId?: number | null,
  ): Promise<PausedTimer[]>;
  /** Stops one timer at `endedAt` (for the forgotten-timer job). Returns null if it is no longer running. */
  pauseOne(taskId: number, endedAt: Date, reason: TimerPauseReason): Promise<PausedTimer | null>;
  /** Running timers (all, or one person's), with the punch-out after each started. */
  listRunning(empId?: number): Promise<TimerForReview[]>;
  /** Clears a break pause when the person chooses not to resume. */
  dismissResumable(empId: number, taskId: number): Promise<void>;
}
