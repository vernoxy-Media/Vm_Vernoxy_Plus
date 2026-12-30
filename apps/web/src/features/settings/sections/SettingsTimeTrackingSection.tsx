import React, { useEffect, useState } from 'react';
import { Clock, History, Save } from 'lucide-react';
import {
  useTimeTrackingSettings,
  useTimeTrackingSettingsHistory,
  useUpdateTimeTrackingSettings,
} from '@/features/tasks/api/time-tracking-settings.api';
import { formatJiraDuration } from '@/shared/utils/duration-format';
import { LoadingText } from '@/shared/ui/Loader';

export const SettingsTimeTrackingSection: React.FC = () => {
  const { config, isLoading } = useTimeTrackingSettings();
  const { data: history = [], isLoading: historyLoading } = useTimeTrackingSettingsHistory(true);
  const updateMut = useUpdateTimeTrackingSettings();

  const [hoursPerDay, setHoursPerDay] = useState<string>(String(config.working_hours_per_day));
  const [daysPerWeek, setDaysPerWeek] = useState<string>(String(config.working_days_per_week));
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setHoursPerDay(String(config.working_hours_per_day));
    setDaysPerWeek(String(config.working_days_per_week));
  }, [config.working_hours_per_day, config.working_days_per_week]);

  const parsedHours = Number(hoursPerDay);
  const parsedDays = Number(daysPerWeek);
  const previewValid =
    Number.isFinite(parsedHours) &&
    parsedHours >= 1 &&
    parsedHours <= 24 &&
    Number.isInteger(parsedDays) &&
    parsedDays >= 1 &&
    parsedDays <= 7;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(null);

    if (!Number.isFinite(parsedHours) || parsedHours < 1 || parsedHours > 24 || Math.round(parsedHours * 2) !== parsedHours * 2) {
      setError('Working hours per day must be between 1 and 24 (in 0.5h increments).');
      return;
    }
    if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 7) {
      setError('Working days per week must be a whole number from 1 to 7.');
      return;
    }

    try {
      await updateMut.mutateAsync({
        working_hours_per_day: parsedHours,
        working_days_per_week: parsedDays,
      });
      setSavedNotice('Time tracking settings saved.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save time tracking settings.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#DEEBFF] text-[#0052CC]">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-[#172B4D]">Time Tracking</h2>
            <p className="text-sm text-[#5E6C84]">
              Configure how Jira-style duration inputs (1d, 1w) and displays convert hours and days across tasks, work logs, and reports.
            </p>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-lg border border-slate-200 bg-white p-5 shadow-2xs space-y-5"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="tt-working-hours-per-day"
              className="block text-sm font-medium text-[#172B4D]"
            >
              Working hours per day (1d)
            </label>
            <input
              id="tt-working-hours-per-day"
              type="number"
              step="0.5"
              min="1"
              max="24"
              disabled={isLoading || updateMut.isPending}
              value={hoursPerDay}
              onChange={(e) => setHoursPerDay(e.target.value)}
              className="mt-1.5 w-full rounded-[3px] border border-[#DFE1E6] bg-white px-3 py-2 text-sm text-[#172B4D] focus:border-[#4C9AFF] focus:outline-none"
            />
            <p className="mt-1 text-xs text-[#5E6C84]">Default: 8 hours per day (0.5h increments supported).</p>
          </div>

          <div>
            <label
              htmlFor="tt-working-days-per-week"
              className="block text-sm font-medium text-[#172B4D]"
            >
              Working days per week (1w)
            </label>
            <input
              id="tt-working-days-per-week"
              type="number"
              step="1"
              min="1"
              max="7"
              disabled={isLoading || updateMut.isPending}
              value={daysPerWeek}
              onChange={(e) => setDaysPerWeek(e.target.value)}
              className="mt-1.5 w-full rounded-[3px] border border-[#DFE1E6] bg-white px-3 py-2 text-sm text-[#172B4D] focus:border-[#4C9AFF] focus:outline-none"
            />
            <p className="mt-1 text-xs text-[#5E6C84]">Default: 5 days per week.</p>
          </div>
        </div>

        {previewValid && (
          <div className="rounded-[3px] bg-[#F4F5F7] px-3.5 py-2.5 text-xs text-[#42526E]">
            <strong>Preview:</strong> 1d = {parsedHours}h · 1w = {parsedDays}d ({parsedHours * parsedDays}h) ·{' '}
            Example 2,400m formats as{' '}
            <code className="font-mono font-semibold text-[#172B4D]">
              {formatJiraDuration(2400, {
                working_hours_per_day: parsedHours,
                working_days_per_week: parsedDays,
              })}
            </code>
          </div>
        )}

        {error && (
          <p className="rounded-[3px] bg-[#FFEBE6] px-3 py-2 text-sm text-[#BF2600]" role="alert">
            {error}
          </p>
        )}
        {savedNotice && (
          <p className="rounded-[3px] bg-[#E3FCEF] px-3 py-2 text-sm text-[#006644]" role="status">
            {savedNotice}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isLoading || updateMut.isPending}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] bg-[#0052CC] px-4 py-2 text-sm font-medium text-white hover:bg-[#0747A6] disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {updateMut.isPending ? 'Saving...' : 'Save Time Tracking Settings'}
          </button>
        </div>
      </form>

      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
          <History className="h-4 w-4 text-[#5E6C84]" />
          <h3 className="text-sm font-semibold text-[#172B4D]">Change Log</h3>
        </div>

        {historyLoading ? (
          <p className="text-xs text-[#5E6C84]"><LoadingText>Loading change log...</LoadingText></p>
        ) : history.length === 0 ? (
          <p className="text-xs text-[#5E6C84]">No changes recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[#5E6C84]">
                  <th className="py-2 pr-3 font-semibold">When</th>
                  <th className="py-2 pr-3 font-semibold">Changed By</th>
                  <th className="py-2 font-semibold">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((item) => (
                  <tr key={item.log_id}>
                    <td className="py-2 pr-3 whitespace-nowrap text-[#5E6C84]">
                      {new Date(item.performed_at).toLocaleString()}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap font-medium text-[#172B4D]">
                      {item.performed_by_name ?? 'Admin'}
                    </td>
                    <td className="py-2 text-[#42526E]">{item.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
