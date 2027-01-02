/**
 * Who sees and who works on what inside a project, the way a Jira project role scheme does it.
 *
 *  - Admin (a role marked is_admin) and the project's manager see everything in the project.
 *  - Every other member sees only the work that is theirs: the tasks and sub-tasks assigned to them,
 *    the bugs assigned to, tested by or reported by them, and the discussion and activity about those.
 *  - A member whose role is QA also reads every bug of the project, so the same bug is not reported twice.
 *
 * Pure functions, so every rule can be tested without a database.
 */

export interface Viewer {
  empId: number;
  isAdmin: boolean;
  isPM: boolean;
  /** A tester by role (QA Engineer and the like). */
  isQA?: boolean;
}

/** Admin and the project's manager are not limited to their own work. */
export const seesEverything = (v: Viewer): boolean => v.isAdmin || v.isPM;

/** The tester of a task (its QA assignee) sees it in the project, whatever its stage, so they can test and pass it. */
export const isTesterOf = (v: Viewer, task: { qa_assignee_id?: number | null }): boolean =>
  task.qa_assignee_id != null && Number(task.qa_assignee_id) === v.empId;

export interface BugRef {
  assigned_to: number;
  reported_by: number;
  /** Who tests the fix; empty means the person who reported the bug. */
  qa_assignee_id?: number | null;
}

/** The person who verifies the fix of a bug. */
export const bugTesterId = (bug: BugRef): number => Number(bug.qa_assignee_id ?? bug.reported_by);

/** A member sees a bug when it is assigned to them, they reported it or they test it; a QA person sees them all. */
export const canSeeBug = (v: Viewer, bug: BugRef): boolean =>
  seesEverything(v) || Boolean(v.isQA) || Number(bug.assigned_to) === v.empId || Number(bug.reported_by) === v.empId || bugTesterId(bug) === v.empId;

/**
 * Who moves a bug out of a given status:
 *  - New / Open (triage) is the manager's call;
 *  - Ready for dev / In dev is the developer's work, so the person the bug is assigned to;
 *  - Ready for QA / In QA is the tester's work: the chosen QA person, or whoever reported it;
 *  - Done / Not a bug can be opened again by the tester or the person who reported it.
 * Admin and the project's manager can move a bug from any status.
 */
export const canMoveBug = (v: Viewer, bug: BugRef, from: string): boolean => {
  if (seesEverything(v)) return true;
  if (from === 'ready_for_dev' || from === 'dev_in_progress') return Number(bug.assigned_to) === v.empId;
  if (from === 'ready_for_qa' || from === 'qa_in_progress') return bugTesterId(bug) === v.empId;
  if (from === 'done' || from === 'not_a_bug') return bugTesterId(bug) === v.empId || Number(bug.reported_by) === v.empId;
  return false;
};

/**
 * Who is asked to accept a newly reported bug: everyone who may triage it (the project's manager and the admins),
 * once each, except the person who reported it.
 */
export const bugReviewerIds = (managerIds: readonly number[], reporterId: number): number[] =>
  [...new Set(managerIds.map(Number))].filter((id) => id > 0 && id !== Number(reporterId));

/** The [PWA-12] (or older [TSK-2026-0016]) a task comment starts with, or null for a plain team message. */
export const taskKeyOfMessage = (message: string): string | null => /^\[([A-Z][A-Z0-9]{1,9}-[\w-]+)\]\s/.exec(message)?.[1] ?? null;

/**
 * Team messages are for everyone in the project. A comment on a task is for the people who can see that task,
 * and always for whoever wrote it.
 */
export const canSeeDiscussionMessage = (v: Viewer, msg: { message: string; sender_emp_id: number }, myTaskCodes: ReadonlySet<string>): boolean => {
  if (seesEverything(v) || Number(msg.sender_emp_id) === v.empId) return true;
  const key = taskKeyOfMessage(msg.message);
  return key === null || myTaskCodes.has(key);
};

/** Whether a text names this exact task or bug: TED-1 is not in "TED-10: moved to Done". */
const mentions = (text: string, code: string): boolean =>
  new RegExp(`(?<![A-Za-z0-9-])${code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!-?[A-Za-z0-9])`).test(text);

/** Activity a member sees: what they did themselves, or what happened to their own tasks and bugs. */
export const canSeeActivity = (v: Viewer, log: { actor_emp_id?: number | null; description?: string | null }, myCodes: readonly string[]): boolean => {
  if (seesEverything(v) || Number(log.actor_emp_id) === v.empId) return true;
  const text = log.description ?? '';
  return myCodes.some((code) => mentions(text, code));
};
