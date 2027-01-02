import { AssigneeValidationError, TaskPermissionDeniedError } from '../../domain/errors/task.errors';
import type { TimesheetPerson, TimesheetRepositoryPort } from '../../domain/ports/timesheet.repository.port';
import type { TimeTrackingSettingsPort } from '../../domain/ports/time-tracking-settings.port';
import { buildTimesheet, mondayOf, type Timesheet } from '../../domain/services/timesheet';

export interface TimesheetResult extends Timesheet {
  /** People the viewer may switch to (only themselves for most employees). */
  people: TimesheetPerson[];
  /** The viewer is a PM looking at someone else: only time on their projects is shown. */
  scoped_to_managed_projects: boolean;
  working_hours_per_day: number;
}

/**
 * Weekly timesheet. Everyone sees their own week; a reporting manager sees the whole week of the people who report
 * to them; a PM sees other people's time only on the projects they manage; an Admin sees anyone's.
 */
export class GetTimesheetUseCase {
  constructor(
    private readonly repo: TimesheetRepositoryPort,
    private readonly settings?: TimeTrackingSettingsPort,
  ) {}

  async execute(cmd: { viewerEmpId: number; isAdmin: boolean; employeeId?: number | null; weekStart?: string | null }): Promise<TimesheetResult> {
    let monday: Date;
    try {
      monday = mondayOf(cmd.weekStart);
    } catch (e) {
      throw new AssigneeValidationError((e as Error).message);
    }
    const target = cmd.employeeId ?? cmd.viewerEmpId;
    const [managed, reports] = cmd.isAdmin
      ? [[], []]
      : await Promise.all([this.repo.managedProjectIds(cmd.viewerEmpId), this.repo.directReports(cmd.viewerEmpId)]);

    let onlyProjects: number[] | null = null;
    if (target !== cmd.viewerEmpId && !cmd.isAdmin && !reports.some((p) => p.emp_id === target)) {
      if (managed.length === 0) throw new TaskPermissionDeniedError('You can only see your own timesheet.');
      onlyProjects = managed;
    }

    const name = await this.repo.employeeName(target);
    if (!name) throw new AssigneeValidationError('Employee not found.');

    const end = new Date(monday);
    end.setDate(end.getDate() + 7);
    const [logs, holidays, cfg, others] = await Promise.all([
      this.repo.logsFor(target, monday, end, onlyProjects),
      this.repo.holidays(monday, end),
      this.settings ? this.settings.getSettings() : Promise.resolve({ working_hours_per_day: 8, working_days_per_week: 5 }),
      cmd.isAdmin ? this.repo.peopleFor(null) : managed.length ? this.repo.peopleFor(managed) : Promise.resolve([]),
    ]);

    const sheet = buildTimesheet({
      employeeId: target,
      employeeName: name,
      weekStart: monday,
      logs,
      holidays,
      workingDaysPerWeek: cfg.working_days_per_week,
    });
    const self = { emp_id: cmd.viewerEmpId, name: (await this.repo.employeeName(cmd.viewerEmpId)) ?? 'Me' };
    const known = new Set(others.map((p) => p.emp_id));
    const people = [...others, ...reports.filter((p) => !known.has(p.emp_id))].sort((a, b) => a.name.localeCompare(b.name));
    const list = people.some((p) => p.emp_id === self.emp_id) ? people : [self, ...people];
    return { ...sheet, people: list, scoped_to_managed_projects: onlyProjects !== null, working_hours_per_day: cfg.working_hours_per_day };
  }
}
