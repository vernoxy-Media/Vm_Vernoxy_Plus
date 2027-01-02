export interface TeamMemberDay {
  empId: number;
  name: string;
  employeeCode: string | null;
  designation: string | null;
  checkInAt: Date | null;
  checkOutAt: Date | null;
  checkInMode: string | null;
  onBreak: boolean;
  /** Minutes of break so far today, with the one that is still open */
  breakMinutes: number;
  productionMinutes: number;
  leaveType: string | null;
  leavePart: 'FULL_DAY' | 'FIRST_HALF' | 'SECOND_HALF' | null;
}

export interface TeamFinishedDay {
  empId: number;
  checkInAt: Date;
  productionMinutes: number;
}

export interface TeamAttendanceRepository {
  /** The manager's active direct reports and where each of them is on that day. */
  findTeamDay(managerId: number, date: string): Promise<TeamMemberDay[]>;
  /** Clocked-out days of the team in a range (both ends included). */
  findFinishedDays(empIds: number[], from: string, to: string): Promise<TeamFinishedDay[]>;
  /** Requests waiting for this person; an administrator can decide everybody's but their own. */
  countWaitingForApproval(empId: number, isAdmin: boolean): Promise<number>;
}
