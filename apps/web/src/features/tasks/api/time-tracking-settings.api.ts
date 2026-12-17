import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@vernoxy-pulse/api-client';
import { DEFAULT_WORKING_HOURS, type WorkingHoursConfig } from '@/shared/utils/duration-format';

export interface TimeTrackingSettings extends WorkingHoursConfig {
  updated_at?: string | null;
}

export interface TimeTrackingSettingsHistoryItem {
  log_id: number;
  summary: string;
  details: Record<string, unknown> | null;
  performed_by: number | null;
  performed_by_name: string | null;
  performed_at: string;
}

export const TIME_TRACKING_SETTINGS_QUERY_KEY = ['settings', 'time-tracking'] as const;
export const TIME_TRACKING_HISTORY_QUERY_KEY = ['settings', 'time-tracking', 'history'] as const;

export async function fetchTimeTrackingSettings(): Promise<TimeTrackingSettings> {
  const res = await customFetch<TimeTrackingSettings | { data?: TimeTrackingSettings }>(
    '/api/v1/settings/time-tracking',
  );
  return (res as { data?: TimeTrackingSettings })?.data ?? (res as TimeTrackingSettings);
}

export async function updateTimeTrackingSettings(
  payload: WorkingHoursConfig,
): Promise<TimeTrackingSettings> {
  const res = await customFetch<TimeTrackingSettings | { data?: TimeTrackingSettings }>(
    '/api/v1/settings/time-tracking',
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  return (res as { data?: TimeTrackingSettings })?.data ?? (res as TimeTrackingSettings);
}

export async function fetchTimeTrackingSettingsHistory(): Promise<TimeTrackingSettingsHistoryItem[]> {
  const res = await customFetch<
    TimeTrackingSettingsHistoryItem[] | { data?: TimeTrackingSettingsHistoryItem[] }
  >('/api/v1/settings/time-tracking/history');
  if (Array.isArray(res)) return res;
  if (res && Array.isArray((res as { data?: TimeTrackingSettingsHistoryItem[] }).data)) {
    return (res as { data: TimeTrackingSettingsHistoryItem[] }).data;
  }
  return [];
}

export function useTimeTrackingSettings() {
  const query = useQuery({
    queryKey: TIME_TRACKING_SETTINGS_QUERY_KEY,
    queryFn: fetchTimeTrackingSettings,
    staleTime: 5 * 60 * 1000,
  });

  return {
    ...query,
    config: query.data ?? DEFAULT_WORKING_HOURS,
  };
}

export function useTimeTrackingSettingsHistory(enabled = true) {
  return useQuery({
    queryKey: TIME_TRACKING_HISTORY_QUERY_KEY,
    queryFn: fetchTimeTrackingSettingsHistory,
    enabled,
  });
}

export function useUpdateTimeTrackingSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: updateTimeTrackingSettings,
    onSuccess: (updated) => {
      qc.setQueryData(TIME_TRACKING_SETTINGS_QUERY_KEY, updated);
      void qc.invalidateQueries({ queryKey: TIME_TRACKING_HISTORY_QUERY_KEY });
    },
  });
}
