import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  customFetch,
  attendanceControllerGetDashboard,
  attendanceControllerPunchOut0 as attendanceControllerPunchOut,
  attendanceControllerStartBreak,
  attendanceControllerEndBreak,
  attendanceControllerGetDayDetail,
  attendanceControllerCreateCorrection,
} from '@vernoxy-pulse/api-client';
import type {
  AttendanceDashboardResponse,
  DayDetailResponse,
  TodayAttendanceData,
  CorrectionRequestPayload,
} from '../types/attendance.types';
import { workRequestsApi } from '../api/work-requests.api';
import { fetchMyTeam, getBrowserLocation, fetchRegularizationPolicy, punchInAs, setWorkMode, startBreak, savePunchLocation, resumeWork, type WorkMode } from '../api/attendance.api';
import { mapApiDashboardToUiModel, mapApiDayDetail, mapApiTodayBlock } from '../utils/attendance-mappers';
import { fetchAttendanceRegister, fetchAttendanceReports } from '../api/attendance.api';
import type {
  AttendanceRegisterQuery,
  AttendanceRegisterResponse,
  AttendanceReportsQuery,
  AttendanceReportsResponse,
} from '../api/attendance.api';

export const ATTENDANCE_QUERY_KEY = 'attendance_dashboard';
export const ATTENDANCE_DAY_QUERY_KEY = 'attendance_day_detail';
export const ATTENDANCE_REGISTER_QUERY_KEY = 'attendance_register';
export const ATTENDANCE_REPORTS_QUERY_KEY = 'attendance_reports';

function currentMonthKey(): string {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;
}

/** One month of attendance: mine, or another employee's (their manager and administrators only) */
export function attendanceMonthQuery(month: string, empId?: number | null) {
  return {
    queryKey: empId ? [ATTENDANCE_QUERY_KEY, month, empId] : [ATTENDANCE_QUERY_KEY, month],
    queryFn: async (): Promise<AttendanceDashboardResponse> => {
      const res = empId
        ? await customFetch<any>(`/api/v1/attendance/me/dashboard?month=${month}&emp_id=${empId}`)
        : await attendanceControllerGetDashboard({ month });
      return mapApiDashboardToUiModel(res);
    },
    // The API refuses months that have not started yet, so do not ask for them.
    enabled: month <= currentMonthKey(),
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
  };
}

export function useAttendanceDashboard(month: string, empId?: number | null, options: { live?: boolean } = {}) {
  const live = options.live ?? true;
  return useQuery<AttendanceDashboardResponse>({
    ...attendanceMonthQuery(month, empId),
    refetchInterval: live ? 60 * 1000 : false,
    refetchOnWindowFocus: live,
    refetchOnReconnect: true,
  });
}

export function useEmployeeAttendanceDashboard(empId?: number, month?: string) {
  const currentMonth = month || new Date().toISOString().slice(0, 7);
  return useQuery<AttendanceDashboardResponse>({
    queryKey: ['employee_attendance_dashboard', empId, currentMonth],
    queryFn: async () => {
      if (!empId) throw new Error('Employee ID required');
      const qs = currentMonth ? `?month=${currentMonth}` : '';
      const res = await customFetch<any>(`/api/v1/attendance/employees/${empId}/dashboard${qs}`);
      return mapApiDashboardToUiModel(res);
    },
    enabled: Boolean(empId),
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
    refetchInterval: 60 * 1000,
    refetchOnWindowFocus: true,
  });
}

export function useDayDetail(date: string | null, empId?: number | null) {
  return useQuery<DayDetailResponse>({
    queryKey: empId ? [ATTENDANCE_DAY_QUERY_KEY, date, empId] : [ATTENDANCE_DAY_QUERY_KEY, date],
    queryFn: async () => {
      const res = empId
        ? await customFetch<any>(`/api/v1/attendance/me/days/${date}?emp_id=${empId}`)
        : await attendanceControllerGetDayDetail(date!);
      return mapApiDayDetail(res);
    },
    enabled: Boolean(date),
    retry: false,
    staleTime: 60 * 1000,
  });
}

/** Where I am, but only when the company checks it: most clock-ins should not wait for a location */
async function placeWhenNeeded() {
  const policy = await workRequestsApi.policy().catch(() => null);
  return policy?.needs_location ? getBrowserLocation(12_000, 100) : null;
}

interface PunchMutationOptions {
  month: string;
  onConflict?: (message: string, resyncedToday: TodayAttendanceData) => void;
  onAnnounce?: (announcement: string) => void;
}

export function usePunchActions({ month, onConflict, onAnnounce }: PunchMutationOptions) {
  const queryClient = useQueryClient();

  const updateTodayData = (rawToday: any) => {
    const newToday = mapApiTodayBlock(rawToday);
    queryClient.setQueryData<AttendanceDashboardResponse>(
      [ATTENDANCE_QUERY_KEY, month],
      (old) => {
        if (!old) return old;
        return {
          ...old,
          today: newToday,
        };
      }
    );
    queryClient.invalidateQueries({ queryKey: [ATTENDANCE_QUERY_KEY] });
    // A break or clock-out pauses the task timer on the server: refresh the top bar timer
    queryClient.invalidateQueries({ queryKey: ['my-timer'] });
  };

  const handleConflict = (err: any) => {
    if (err?.status === 409 && err?.today) {
      updateTodayData(err.today);
      onConflict?.(err.message || 'Already synchronized', mapApiTodayBlock(err.today));
      return true;
    }
    return false;
  };

  const punchInMutation = useMutation({
    mutationFn: async (mode?: WorkMode) => {
      const at = await placeWhenNeeded();
      const res = await punchInAs(mode, at);
      // fire and forget: the map pin is a bonus, the punch is already done
      void savePunchLocation('in').then(() => queryClient.invalidateQueries({ queryKey: [ATTENDANCE_QUERY_KEY] }));
      return (res as any)?.data ?? res;
    },
    onSuccess: (data) => {
      updateTodayData(data);
      const timeStr = data.check_in_at
        ? new Date(data.check_in_at).toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
          })
        : 'now';
      onAnnounce?.(`Punched in at ${timeStr}`);
    },
    onError: (err: any) => {
      handleConflict(err);
    },
  });

  const workModeMutation = useMutation({
    mutationFn: async (mode: WorkMode) => setWorkMode(mode, mode === 'office' ? await placeWhenNeeded() : null),
    onSuccess: (_r, mode) => {
      queryClient.invalidateQueries({ queryKey: [ATTENDANCE_QUERY_KEY] });
      onAnnounce?.(mode === 'office' ? 'Today is marked as office' : mode === 'wfh' ? 'Today is marked as work from home' : 'Today is marked as remote work');
    },
  });

  const punchOutMutation = useMutation({
    mutationFn: async () => {
      const res = await attendanceControllerPunchOut();
      void savePunchLocation('out').then(() => queryClient.invalidateQueries({ queryKey: [ATTENDANCE_QUERY_KEY] }));
      return (res as any)?.data ?? res;
    },
    onSuccess: (data) => {
      updateTodayData(data);
      const hrs = Math.floor((data.worked_minutes_so_far ?? 0) / 60);
      const mins = (data.worked_minutes_so_far ?? 0) % 60;
      onAnnounce?.(`Punched out, production ${hrs} hours ${mins} minutes`);
    },
    onError: (err: any) => {
      handleConflict(err);
    },
  });

  const resumeWorkMutation = useMutation({
    mutationFn: () => resumeWork(),
    onSuccess: (data) => {
      updateTodayData(data);
      onAnnounce?.('Back at work. The time since you clocked out is counted as a break.');
    },
    onError: (err: any) => {
      handleConflict(err);
    },
  });

  const startBreakMutation = useMutation({
    mutationFn: async (variables?: { breakType?: string; reason?: string }) => {
      try {
        const res = await startBreak(variables?.breakType, variables?.reason);
        return (res as any)?.today ?? (res as any)?.data ?? res;
      } catch (err) {
        const res = await attendanceControllerStartBreak({
          break_type: variables?.breakType as any,
          reason: variables?.reason,
        });
        return (res as any)?.data ?? res;
      }
    },
    onSuccess: (data, variables) => {
      updateTodayData(data);
      onAnnounce?.(`${variables?.breakType || 'Break'} started`);
    },
    onError: (err: any) => {
      handleConflict(err);
    },
  });

  const resumeBreakMutation = useMutation({
    mutationFn: async () => {
      const res = await attendanceControllerEndBreak();
      return (res as any)?.data ?? res;
    },
    onSuccess: (data) => {
      updateTodayData(data);
      onAnnounce?.('Break ended');
    },
    onError: (err: any) => {
      handleConflict(err);
    },
  });

  const isPending =
    workModeMutation.isPending ||
    punchInMutation.isPending ||
    punchOutMutation.isPending ||
    resumeWorkMutation.isPending ||
    startBreakMutation.isPending ||
    resumeBreakMutation.isPending;

  return {
    punchInMutation,
    workModeMutation,
    punchOutMutation,
    resumeWorkMutation,
    startBreakMutation,
    resumeBreakMutation,
    isPending,
  };
}

export function useSubmitCorrection(onSuccessCallback?: () => void) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: CorrectionRequestPayload) => {
      const requestedCheckIn = `${payload.date}T${payload.punch_in}:00`;
      const requestedCheckOut = `${payload.date}T${payload.punch_out}:00`;
      const res = await attendanceControllerCreateCorrection({
        work_date: payload.date,
        requested_check_in_at: new Date(requestedCheckIn).toISOString(),
        requested_check_out_at: new Date(requestedCheckOut).toISOString(),
        requested_break_minutes: payload.break_minutes,
        reason: payload.reason,
      });
      return (res as any)?.data ?? res;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [ATTENDANCE_QUERY_KEY] });
      queryClient.invalidateQueries({ queryKey: [ATTENDANCE_DAY_QUERY_KEY] });
      onSuccessCallback?.();
    },
  });
}


export function useAttendanceRegister(params: AttendanceRegisterQuery) {
  return useQuery<AttendanceRegisterResponse>({
    queryKey: [ATTENDANCE_REGISTER_QUERY_KEY, params.date, params.departmentId, params.shiftId, params.status, params.search],
    queryFn: () => fetchAttendanceRegister(params),
    staleTime: 30 * 1000,
    refetchOnWindowFocus: true,
  });
}

export function useAttendanceReports(params: AttendanceReportsQuery) {
  return useQuery<AttendanceReportsResponse>({
    queryKey: [
      ATTENDANCE_REPORTS_QUERY_KEY,
      params.reportType,
      params.fromDate,
      params.toDate,
      params.departmentId,
      params.employeeId,
      params.shiftId,
      params.status,
    ],
    queryFn: () => fetchAttendanceReports(params),
    staleTime: 30 * 1000,
    refetchOnWindowFocus: true,
  });
}

/** The people who report to me, today. Everybody may ask: the answer is empty for a person without a team. */
export function useMyTeam() {
  return useQuery({ queryKey: ['attendance_my_team'], queryFn: fetchMyTeam, staleTime: 60 * 1000, refetchInterval: 2 * 60 * 1000 });
}

/** The company's rules, and what I have left in the month of that date */
export function useRegularizationPolicy(date?: string, enabled = true) {
  return useQuery({
    queryKey: ['attendance_regularization_policy', date?.slice(0, 7) ?? 'now'],
    queryFn: () => fetchRegularizationPolicy(date),
    enabled,
    staleTime: 30 * 1000,
  });
}

/** Everything a regularization changes on the screen */
export function useRefreshAttendance() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of [ATTENDANCE_QUERY_KEY, ATTENDANCE_DAY_QUERY_KEY, ATTENDANCE_REGISTER_QUERY_KEY, 'employee_attendance_dashboard', 'attendance_my_team', 'attendance_regularization_policy']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}
