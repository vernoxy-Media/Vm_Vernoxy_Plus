import type { AnalyticsDayRow, AnalyticsEmployee, AnalyticsLeaveDay, AnalyticsShift } from '../services/attendance-analytics';
import type { ApprovalLevel } from '../services/regularization-policy';
import type { DayPlan } from '../services/day-plan';
import type { WorkingMinutes } from '../services/regularized-day';
import { AttendanceDayEntity } from '../entities/attendance-day.entity';
import { AttendanceBreakEntity } from '../entities/attendance-break.entity';
import { AttendanceCorrectionEntity } from '../entities/attendance-correction.entity';

export interface AnalyticsSource {
  employees: AnalyticsEmployee[];
  days: AnalyticsDayRow[];
  leaves: AnalyticsLeaveDay[];
  defaultShift: AnalyticsShift | null;
  regularizations: Array<{
    correctionId: number;
    requestId: string;
    empId: number;
    workDate: string;
    status: string;
    requestType: string;
    reason: string;
    createdAt: string;
    decidedAt: string | null;
  }>;
}

export interface AttendanceRepository {
  findDayByEmpAndDate(empId: number, workDate: string): Promise<AttendanceDayEntity | null>;
  findDaysByEmpAndMonth(empId: number, yearMonth: string): Promise<AttendanceDayEntity[]>;
  createAttendanceDay(data: Omit<AttendanceDayEntity, 'attendanceId' | 'createdAt'>): Promise<AttendanceDayEntity>;
  /** Where the day's work is done from. False when the person has not clocked in on that day. */
  setCheckInMode(empId: number, workDate: string, mode: string): Promise<boolean>;
  closeAttendanceDayWithBreak(
    attendanceId: number,
    checkOutAt: Date,
    breakMinutes: number,
    productionMinutes: number,
    dayStatus: 'present' | 'half_day' | 'short' | 'incomplete' | 'absent',
  ): Promise<AttendanceDayEntity>;
  /**
   * Opens a day that was clocked out and records the time since the clock-out as a finished "Clocked out" break, so the
   * hours worked stay honest. The day is reopened first: the database refuses a break on a closed day.
   */
  reopenAttendanceDay(attendanceId: number, previousCheckOutAt: Date, resumedAt: Date): Promise<AttendanceDayEntity>;
  findOpenBreak(attendanceId: number): Promise<AttendanceBreakEntity | null>;
  findBreaksByAttendanceId(attendanceId: number): Promise<AttendanceBreakEntity[]>;
  findBreaksByAttendanceIds(attendanceIds: number[]): Promise<AttendanceBreakEntity[]>;
  createBreak(
    attendanceId: number,
    startedAt: Date,
    breakType?: string | null,
    reason?: string | null,
  ): Promise<AttendanceBreakEntity>;
  closeBreak(breakId: number, endedAt: Date): Promise<AttendanceBreakEntity>;
  createCorrection(data: Omit<AttendanceCorrectionEntity, 'correctionId' | 'createdAt'>): Promise<AttendanceCorrectionEntity>;
  findCorrectionById(correctionId: number): Promise<AttendanceCorrectionEntity | null>;
  findCorrectionByEmpAndDate(empId: number, workDate: string): Promise<AttendanceCorrectionEntity | null>;
  listRegularizations(params: {
    empId?: number;
    status?: string;
    tab?: string;
    departmentId?: number;
    requestType?: string;
    fromDate?: string;
    toDate?: string;
    search?: string;
    isManagerOrAdmin?: boolean;
    viewerEmpId?: number;
    /** Only the requests this person approves (a manager's queue) */
    approverEmpId?: number;
  }): Promise<AttendanceCorrectionEntity[]>;
  createRegularization(data: {
    empId: number;
    workDate: string;
    requestType: string;
    currentCheckInAt?: Date | null;
    currentCheckOutAt?: Date | null;
    requestedCheckInAt?: Date | null;
    requestedCheckOutAt?: Date | null;
    reason: string;
    remarks: string;
    attachmentName?: string | null;
    createdBy: number;
    /** Who has to approve, in order */
    levels: ApprovalLevel[];
    /** Given how many the employee already raised for that month; a problem stops the request */
    checkLimits?: (usedThisMonth: number) => { code: string; message: string } | null;
  }): Promise<AttendanceCorrectionEntity>;
  /** Requests the employee raised themselves for the month of `workDate`, not counting rejected or cancelled ones. */
  countOwnRegularizations(empId: number, workDate: string): Promise<number>;
  setRegularizationAttachment(correctionId: number, url: string): Promise<void>;
  /** "November 2026" when payroll for that day is locked or paid, else null. */
  findClosedPayrollMonth(workDate: string): Promise<string | null>;
  /** The active reporting manager, or null. */
  findActiveManagerId(empId: number): Promise<number | null>;
  isReportingManager(managerId: number, empId: number): Promise<boolean>;
  cancelRegularization(correctionId: number, empId: number): Promise<AttendanceCorrectionEntity>;
  /** Active administrators: the people who approve regularizations. */
  listAdminEmpIds(): Promise<number[]>;
  /** A manager's approval may only pass the request on: the result is then still 'pending'. */
  approveRegularization(
    correctionId: number,
    approverId: number,
    options: { comment?: string; isAdmin: boolean; hours: WorkingMinutes },
  ): Promise<AttendanceCorrectionEntity>;
  rejectRegularization(
    correctionId: number,
    approverId: number,
    options: { comment: string; isAdmin: boolean },
  ): Promise<AttendanceCorrectionEntity>;
  approveCorrection(
    correctionId: number,
    decidedBy: number,
    dayData: {
      empId: number;
      workDate: string;
      checkInAt: Date;
      checkOutAt: Date;
      breakMinutes: number;
      productionMinutes: number;
      dayStatus: 'present' | 'half_day' | 'short' | 'absent';
    },
  ): Promise<AttendanceDayEntity>;
  rejectCorrection(
    correctionId: number,
    decidedBy: number,
    rejectionReason: string,
  ): Promise<AttendanceCorrectionEntity>;
  adminUpsertDay(
    empId: number,
    workDate: string,
    checkInAt: Date,
    checkOutAt: Date,
    breakMinutes: number,
    productionMinutes: number,
    dayStatus: 'present' | 'half_day' | 'short' | 'absent',
    adminId: number,
    note?: string | null,
  ): Promise<AttendanceDayEntity>;
  getEmployeeProfile(empId: number): Promise<{ empId: number; status: string; joiningDate: string; exitDate: string | null } | null>;
  getDashboardMonthData(
    empId: number,
    yearMonth: string,
    weekStartDay: number,
    todayDate: string,
    now: Date,
    options?: {
      workingDays?: number[];
      holidays?: Array<{ date: string; name: string }>;
      fullDayMinutes?: number;
      halfDayMinutes?: number;
      graceMinutes?: number;
      /** The shift, hours and day off of each date, with the roster */
      planOf?: (date: string) => DayPlan;
    },
  ): Promise<{
    days: Array<{
      date: string;
      state: 'present' | 'half_day' | 'short' | 'incomplete' | 'leave' | 'holiday' | 'weekly_off' | 'absent' | 'upcoming';
      check_in_at: Date | null;
      check_out_at: Date | null;
      production_minutes: number;
      break_minutes: number;
      day_status: string | null;
      leave: { type_name: string; part: string; [key: string]: any } | null;
      holiday_name: string | null;
      flags: Record<string, any>;
      breaks: Array<{ started_at: Date; ended_at: Date | null; break_type?: string | null; reason?: string | null }>;
    }>;
  }>;
  findDayDetail(empId: number, date: string): Promise<{
    date: string;
    state: string;
    events: Array<{
      type: 'punch_in' | 'break_start' | 'break_end' | 'punch_out';
      at: string;
      break_type?: string | null;
      reason?: string | null;
    }>;
    breaks: Array<{ started_at: string; ended_at: string | null; minutes: number }>;
    production_minutes: number;
    break_minutes: number;
    status: string;
    leave: { type_name: string; part: string; [key: string]: any } | null;
    holiday: string | null;
    correction: { id: number; status: string } | null;
    can_request_correction: boolean;
  } | null>;
  getTeamAttendance(query: { date?: string; month?: string; depId?: number }): Promise<any[]>;
  /** Everything the Attendance Analytics dashboard needs for a date range, read from the database. */
  getAnalyticsSource(from: string, to: string): Promise<AnalyticsSource>;
  /** Approved / pending leave on a date, read from Leave Management. */
  findLeaveForDate?(empId: number, date: string): Promise<{
    approved: {
      day_part: 'FULL_DAY' | 'FIRST_HALF' | 'SECOND_HALF';
      leave_type_name: string;
      request_no: string;
      from_date: string;
      to_date: string;
      approved_by: string | null;
    } | null;
    pending: { request_no: string; leave_type_name: string } | null;
    second_half_starts_at: Date | null;
  }>;
  getAttendanceCsvReport(yearMonth: string): Promise<string>;
  getAttendanceRegister(query: {
    date?: string;
    departmentId?: number;
    shiftId?: number;
    status?: string;
    search?: string;
  }): Promise<any>;
  getAttendanceReports(query: {
    reportType?: string;
    fromDate?: string;
    toDate?: string;
    departmentId?: string;
    employeeId?: number;
    shiftId?: number;
    status?: string;
  }): Promise<any>;
}
