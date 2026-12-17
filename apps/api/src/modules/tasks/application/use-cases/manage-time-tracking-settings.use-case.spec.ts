import { AssigneeValidationError } from '../../domain/errors/task.errors';
import {
  GetTimeTrackingSettingsHistoryUseCase,
  GetTimeTrackingSettingsUseCase,
  UpdateTimeTrackingSettingsUseCase,
} from './manage-time-tracking-settings.use-case';

describe('manage-time-tracking-settings use-cases', () => {
  it('returns settings from port without touching Prisma directly', async () => {
    const port = {
      getSettings: jest.fn().mockResolvedValue({
        working_hours_per_day: 8,
        working_days_per_week: 5,
        updated_at: null,
      }),
      updateSettings: jest.fn(),
      getHistory: jest.fn(),
    };
    const uc = new GetTimeTrackingSettingsUseCase(port);
    await expect(uc.execute()).resolves.toMatchObject({
      working_hours_per_day: 8,
      working_days_per_week: 5,
    });
  });

  it('validates working_hours_per_day and working_days_per_week on update', async () => {
    const port = {
      getSettings: jest.fn(),
      updateSettings: jest.fn().mockResolvedValue({
        working_hours_per_day: 7.5,
        working_days_per_week: 5,
        updated_at: new Date(),
      }),
      getHistory: jest.fn(),
    };
    const uc = new UpdateTimeTrackingSettingsUseCase(port);

    await expect(
      uc.execute({ working_hours_per_day: 0, working_days_per_week: 5, actor_emp_id: 1 }),
    ).rejects.toThrow(AssigneeValidationError);
    await expect(
      uc.execute({ working_hours_per_day: 8.3, working_days_per_week: 5, actor_emp_id: 1 }),
    ).rejects.toThrow(AssigneeValidationError);
    await expect(
      uc.execute({ working_hours_per_day: 8, working_days_per_week: 8, actor_emp_id: 1 }),
    ).rejects.toThrow(AssigneeValidationError);

    await uc.execute({ working_hours_per_day: 7.5, working_days_per_week: 5, actor_emp_id: 1 });
    expect(port.updateSettings).toHaveBeenCalledWith({
      working_hours_per_day: 7.5,
      working_days_per_week: 5,
      actor_emp_id: 1,
    });
  });

  it('reads change log history via port', async () => {
    const port = {
      getSettings: jest.fn(),
      updateSettings: jest.fn(),
      getHistory: jest.fn().mockResolvedValue([{ log_id: 10, summary: 'Updated' }]),
    };
    const uc = new GetTimeTrackingSettingsHistoryUseCase(port);
    await expect(uc.execute()).resolves.toHaveLength(1);
  });
});
