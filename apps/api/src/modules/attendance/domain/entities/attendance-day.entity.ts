export interface AttendanceDayEntity {
  attendanceId: number;
  empId: number;
  workDate: string; // YYYY-MM-DD
  checkInAt: Date;
  checkOutAt: Date | null;
  breakMinutes: number;
  productionMinutes: number;
  dayStatus: 'present' | 'half_day' | 'short' | 'incomplete' | 'leave' | 'absent' | 'holiday' | 'weekly_off';
  source: 'web' | 'correction' | 'admin' | 'biometric';
  workedOnNonWorkingDay: boolean;
  note?: string | null;
  /** 'Web' (office), 'Work From Home', 'Remote' or 'On Duty' */
  checkInMode?: string;
  createdAt: Date;
  createdBy?: number | null;
  updatedAt?: Date | null;
  updatedBy?: number | null;
  deletedAt?: Date | null;
  deletedBy?: number | null;
}
