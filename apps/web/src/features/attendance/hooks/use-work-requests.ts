import { useQuery, useQueryClient } from '@tanstack/react-query';
import { attendanceAdminApi, workRequestsApi, type RequestFilter } from '../api/work-requests.api';
import { useRefreshAttendance } from './use-attendance';

const KEY = 'attendance_requests';

export const useRequestPolicy = (date?: string, enabled = true) =>
  useQuery({ queryKey: [KEY, 'policy', date ?? 'now'], queryFn: () => workRequestsApi.policy(date), enabled, staleTime: 30_000 });

export const useWorkRequests = (filter: RequestFilter, enabled = true) =>
  useQuery({ queryKey: [KEY, 'list', filter], queryFn: () => workRequestsApi.list(filter), enabled, staleTime: 15_000 });

export const useWorkRequest = (id: number | null) =>
  useQuery({ queryKey: [KEY, 'one', id], queryFn: () => workRequestsApi.one(id!), enabled: id !== null, staleTime: 0, retry: false });

export const useOvertimeDays = (enabled: boolean) =>
  useQuery({ queryKey: [KEY, 'overtime'], queryFn: workRequestsApi.overtimeDays, enabled, staleTime: 30_000 });

export const useAttendanceRules = () => useQuery({ queryKey: ['attendance_admin', 'rules'], queryFn: attendanceAdminApi.rules });

/** A request, a decision, a roster change or an edited day shows up on every attendance screen */
export function useRefreshRequests() {
  const client = useQueryClient();
  const days = useRefreshAttendance();
  return () => {
    days();
    void client.invalidateQueries({ queryKey: [KEY] });
    void client.invalidateQueries({ queryKey: ['attendance_admin'] });
  };
}
