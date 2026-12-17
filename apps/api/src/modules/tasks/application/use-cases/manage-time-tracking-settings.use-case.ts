import { AssigneeValidationError } from '../../domain/errors/task.errors';
import type {
  TimeTrackingSettingsEntity,
  TimeTrackingSettingsHistoryEntry,
  TimeTrackingSettingsPort,
} from '../../domain/ports/time-tracking-settings.port';

export class GetTimeTrackingSettingsUseCase {
  constructor(private readonly settingsPort: TimeTrackingSettingsPort) {}

  async execute(): Promise<TimeTrackingSettingsEntity> {
    return this.settingsPort.getSettings();
  }
}

export class UpdateTimeTrackingSettingsUseCase {
  constructor(private readonly settingsPort: TimeTrackingSettingsPort) {}

  async execute(cmd: {
    working_hours_per_day: number;
    working_days_per_week: number;
    actor_emp_id: number;
  }): Promise<TimeTrackingSettingsEntity> {
    const hours = Number(cmd.working_hours_per_day);
    const days = Number(cmd.working_days_per_week);

    if (!Number.isFinite(hours) || hours < 1 || hours > 24 || Math.round(hours * 2) !== hours * 2) {
      throw new AssigneeValidationError(
        'Working hours per day must be between 1 and 24 (in 0.5h increments).',
      );
    }
    if (!Number.isInteger(days) || days < 1 || days > 7) {
      throw new AssigneeValidationError('Working days per week must be a whole number between 1 and 7.');
    }

    return this.settingsPort.updateSettings({
      working_hours_per_day: hours,
      working_days_per_week: days,
      actor_emp_id: cmd.actor_emp_id,
    });
  }
}

export class GetTimeTrackingSettingsHistoryUseCase {
  constructor(private readonly settingsPort: TimeTrackingSettingsPort) {}

  async execute(): Promise<TimeTrackingSettingsHistoryEntry[]> {
    return this.settingsPort.getHistory();
  }
}
