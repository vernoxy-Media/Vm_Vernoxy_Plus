import type { TimesheetLogRow } from '../services/timesheet';

export interface TimesheetPerson {
  emp_id: number;
  name: string;
}

export interface TimesheetRepositoryPort {
  /** Logs of one person in [from, to), optionally only on these projects (a PM looking at someone else). */
  logsFor(employeeId: number, from: Date, to: Date, onlyProjectIds: number[] | null): Promise<TimesheetLogRow[]>;
  holidays(from: Date, to: Date): Promise<Array<{ date: string; name: string }>>;
  /** Projects this person manages (PM). */
  managedProjectIds(empId: number): Promise<number[]>;
  /** People whose timesheet the viewer may open: everyone (Admin) or members of the given projects. */
  peopleFor(projectIds: number[] | null): Promise<TimesheetPerson[]>;
  /** Active employees who report to this person. */
  directReports(empId: number): Promise<TimesheetPerson[]>;
  employeeName(empId: number): Promise<string | null>;
}
