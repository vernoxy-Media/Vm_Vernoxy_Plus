import { WorkingHoursConfig } from '../services/duration-format';

export interface TimeTrackingSettingsEntity extends WorkingHoursConfig {
  updated_at: Date | null;
}

export interface TimeTrackingSettingsHistoryEntry {
  log_id: number;
  summary: string;
  details: Record<string, unknown> | null;
  performed_by: number | null;
  performed_by_name: string | null;
  performed_at: Date;
}

export interface TimeTrackingSettingsPort {
  getSettings(): Promise<TimeTrackingSettingsEntity>;
  updateSettings(input: {
    working_hours_per_day: number;
    working_days_per_week: number;
    actor_emp_id: number;
  }): Promise<TimeTrackingSettingsEntity>;
  getHistory(): Promise<TimeTrackingSettingsHistoryEntry[]>;
}
