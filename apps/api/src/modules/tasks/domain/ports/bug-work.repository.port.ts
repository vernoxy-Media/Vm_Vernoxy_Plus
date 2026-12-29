import type { BugWorkKind } from '../services/bug-time';
import type { TimerPauseReason } from './task-timer.repository.port';

/** A bug whose timer is running, for the top bar. */
export interface RunningBugTimer {
  bug_id: number;
  bug_code: string;
  title: string;
  project_id: number;
  status: string;
  timer_started_at: Date;
}

/** A bug whose timer a break paused, offered again on "Resume". */
export interface ResumableBugTimer {
  bug_id: number;
  bug_code: string;
  title: string;
  project_id: number;
  paused_at: Date;
  reason: TimerPauseReason;
}

export interface PausedBugTimer {
  bug_id: number;
  bug_code: string;
  title: string;
  /** Length of the stretch that just ended. */
  logged_minutes: number;
}

/** A running bug timer with what the job needs to decide whether it was forgotten. */
export interface BugTimerForReview {
  bug_id: number;
  employee_id: number;
  timer_started_at: Date;
  punch_out_at: Date | null;
}

export interface BugWorkLogInput {
  category: BugWorkKind;
  started_at: Date;
  duration_minutes: number;
  description: string | null;
}

/** Why nothing changed; the caller turns it into a message. */
export type BugWorkRefusal = 'not_found' | 'not_in_progress' | 'on_hold' | 'already_running' | 'not_running' | 'closed' | 'not_on_hold';

export interface BugWorkRepositoryPort {
  /** Starts counting again on a paused bug that is in development or in QA. Null when it was started. */
  resume(bugId: number, empId: number): Promise<BugWorkRefusal | null>;
  /** The person pauses the bug (it keeps its status). */
  pause(bugId: number, empId: number): Promise<BugWorkRefusal | null>;
  /** Stops the bug's timer and marks it as waiting for something; the status stays. */
  putOnHold(bugId: number, empId: number, reason: string): Promise<BugWorkRefusal | null>;
  takeOffHold(bugId: number, empId: number): Promise<BugWorkRefusal | null>;

  findForEmployee(empId: number): Promise<{ running: RunningBugTimer[]; resumable: ResumableBugTimer | null }>;
  /** The system stops every bug timer the person has running. */
  pauseAllForEmployee(empId: number, endedAt: Date, reason: TimerPauseReason, exceptBugId?: number | null): Promise<PausedBugTimer[]>;
  /** The system stops one timer at `endedAt`. Null if it is no longer running. */
  pauseOne(bugId: number, endedAt: Date, reason: TimerPauseReason): Promise<PausedBugTimer | null>;
  listRunning(empId?: number): Promise<BugTimerForReview[]>;
  dismissResumable(empId: number, bugId: number): Promise<void>;

  findWorkLog(bugId: number, workLogId: number): Promise<{ employee_id: number } | null>;
  addWorkLog(bugId: number, empId: number, input: BugWorkLogInput): Promise<void>;
  updateWorkLog(bugId: number, workLogId: number, actorId: number, input: BugWorkLogInput): Promise<void>;
  deleteWorkLog(bugId: number, workLogId: number, actorId: number): Promise<void>;
}
