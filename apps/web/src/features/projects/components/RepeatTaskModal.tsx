import React, { useEffect, useMemo, useState } from 'react';
import { Repeat, X } from 'lucide-react';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { parseApiError } from '@/shared/utils/api-error';
import {
  upsertTaskRecurrence,
  type RecurrenceEndType,
  type RecurrenceFrequency,
  type TaskRecurrenceItem,
} from '../api/task-recurrence.api';
import {
  formatRecurrenceSummaryText,
  previewNextRecurrenceDates,
} from '../utils/recurrence-preview';
import { Spinner } from '@/shared/ui/Loader';

const JIRA_SELECT_BTN =
  'h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D] hover:bg-[#EBECF0]';

const WEEKDAYS = [
  { d: 1, short: 'Mon' },
  { d: 2, short: 'Tue' },
  { d: 3, short: 'Wed' },
  { d: 4, short: 'Thu' },
  { d: 5, short: 'Fri' },
  { d: 6, short: 'Sat' },
  { d: 0, short: 'Sun' },
];

export const RepeatTaskModal: React.FC<{
  taskId: number;
  taskCode: string;
  initial?: TaskRecurrenceItem | null;
  isOpen: boolean;
  onClose: () => void;
  onSaved: (item: TaskRecurrenceItem) => void;
}> = ({ taskId, taskCode, initial, isOpen, onClose, onSaved }) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [frequency, setFrequency] = useState<RecurrenceFrequency>('weekly');
  const [intervalCount, setIntervalCount] = useState(1);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(() => [new Date().getDay()]);
  const [dayOfMonth, setDayOfMonth] = useState<number>(() => new Date().getDate());
  const [isLastDay, setIsLastDay] = useState(false);
  const [startDate, setStartDate] = useState(todayIso);
  const [endType, setEndType] = useState<RecurrenceEndType>('never');
  const [endDate, setEndDate] = useState('');
  const [maxOccurrences, setMaxOccurrences] = useState(10);
  const [dueOffsetDays, setDueOffsetDays] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (initial) {
      setFrequency(initial.frequency);
      setIntervalCount(initial.interval_count);
      setDaysOfWeek(initial.days_of_week?.length ? initial.days_of_week : [1]);
      setDayOfMonth(initial.day_of_month ?? 1);
      setIsLastDay(initial.is_last_day_of_month);
      setStartDate(initial.start_date);
      setEndType(initial.end_type);
      setEndDate(initial.end_date ?? '');
      setMaxOccurrences(initial.max_occurrences ?? 10);
      setDueOffsetDays(initial.due_offset_days ?? 0);
    } else {
      setFrequency('weekly');
      setIntervalCount(1);
      setDaysOfWeek([new Date().getDay()]);
      setDayOfMonth(new Date().getDate());
      setIsLastDay(false);
      setStartDate(todayIso);
      setEndType('never');
      setEndDate('');
      setMaxOccurrences(10);
      setDueOffsetDays(0);
    }
  }, [isOpen, initial, todayIso]);

  const previewSpec = useMemo(
    () => ({
      frequency,
      interval_count: intervalCount,
      days_of_week: frequency === 'weekly' ? daysOfWeek : null,
      day_of_month: frequency === 'monthly' && !isLastDay ? dayOfMonth : null,
      is_last_day_of_month: frequency === 'monthly' && isLastDay,
      start_date: startDate,
      end_type: endType,
      end_date: endType === 'on_date' ? endDate || null : null,
      max_occurrences: endType === 'after_count' ? maxOccurrences : null,
    }),
    [frequency, intervalCount, daysOfWeek, dayOfMonth, isLastDay, startDate, endType, endDate, maxOccurrences],
  );

  const summary = useMemo(() => formatRecurrenceSummaryText(previewSpec), [previewSpec]);
  const next3 = useMemo(() => previewNextRecurrenceDates(previewSpec, 3), [previewSpec]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (frequency === 'weekly' && daysOfWeek.length === 0) {
      setError('Select at least one day of the week.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await upsertTaskRecurrence(taskId, {
        frequency,
        interval_count: Math.max(1, intervalCount),
        days_of_week: frequency === 'weekly' ? daysOfWeek : null,
        day_of_month: frequency === 'monthly' && !isLastDay ? dayOfMonth : null,
        is_last_day_of_month: frequency === 'monthly' && isLastDay,
        start_date: startDate,
        end_type: endType,
        end_date: endType === 'on_date' ? endDate : null,
        max_occurrences: endType === 'after_count' ? maxOccurrences : null,
        due_offset_days: Math.max(0, dueOffsetDays),
      });
      onSaved(saved);
    } catch (err) {
      setError(parseApiError(err, 'Failed to save recurring rule').message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(9,30,66,0.54)] p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Repeat ${taskCode}`}
        className="w-full max-w-lg rounded-[3px] bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-[#DFE1E6] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Repeat className="h-4 w-4 text-[#0052CC]" />
            <h3 className="text-[16px] font-semibold text-[#172B4D]">Repeat {taskCode}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-[3px] p-1 text-[#5E6C84] hover:bg-[#EBECF0]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-[14px]">
          {error && (
            <div className="rounded-[3px] border border-[#FFBDAD] bg-[#FFEBE6] px-3 py-2 text-[13px] text-[#BF2600]">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">
                Frequency
              </label>
              <SearchSelect
                value={frequency}
                onChange={(v) => setFrequency(v as RecurrenceFrequency)}
                options={[
                  { value: 'daily', label: 'Daily' },
                  { value: 'weekly', label: 'Weekly' },
                  { value: 'monthly', label: 'Monthly' },
                ]}
                buttonClassName={JIRA_SELECT_BTN}
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">
                Every N {frequency === 'daily' ? 'days' : frequency === 'weekly' ? 'weeks' : 'months'}
              </label>
              <input
                type="number"
                min={1}
                max={365}
                value={intervalCount}
                onChange={(e) => setIntervalCount(Math.max(1, Number(e.target.value) || 1))}
                className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D] focus:border-[#4C9AFF] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {frequency === 'weekly' && (
            <div>
              <label className="mb-1.5 block text-[12px] font-semibold text-[#42526E]">
                Days of the week
              </label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((w) => {
                  const on = daysOfWeek.includes(w.d);
                  return (
                    <button
                      key={w.d}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setDaysOfWeek((prev) =>
                          prev.includes(w.d) ? prev.filter((x) => x !== w.d) : [...prev, w.d],
                        )
                      }
                      className={`h-8 cursor-pointer rounded-[3px] border px-2.5 text-[12px] font-medium transition ${
                        on
                          ? 'border-[#0052CC] bg-[#DEEBFF] text-[#0052CC]'
                          : 'border-[#DFE1E6] bg-[#FAFBFC] text-[#42526E] hover:bg-[#EBECF0]'
                      }`}
                    >
                      {w.short}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {frequency === 'monthly' && (
            <div className="flex items-center gap-4">
              <div className="flex-1">
                <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">
                  Day of month
                </label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  disabled={isLastDay}
                  value={dayOfMonth}
                  onChange={(e) => setDayOfMonth(Math.min(31, Math.max(1, Number(e.target.value) || 1)))}
                  className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D] disabled:opacity-50"
                />
              </div>
              <label className="mt-5 flex cursor-pointer items-center gap-2 text-[13px] text-[#172B4D]">
                <input
                  type="checkbox"
                  checked={isLastDay}
                  onChange={(e) => setIsLastDay(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#0052CC]"
                />
                Last day of month
              </label>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">
                Start date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">
                Due date offset (days)
              </label>
              <input
                type="number"
                min={0}
                max={365}
                value={dueOffsetDays}
                onChange={(e) => setDueOffsetDays(Math.max(0, Number(e.target.value) || 0))}
                className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">Ends</label>
              <SearchSelect
                value={endType}
                onChange={(v) => setEndType(v as RecurrenceEndType)}
                options={[
                  { value: 'never', label: 'Never' },
                  { value: 'on_date', label: 'On a date' },
                  { value: 'after_count', label: 'After N issues' },
                ]}
                buttonClassName={JIRA_SELECT_BTN}
              />
            </div>
            {endType === 'on_date' && (
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">
                  End date
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D]"
                />
              </div>
            )}
            {endType === 'after_count' && (
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#42526E]">
                  Number of issues
                </label>
                <input
                  type="number"
                  min={1}
                  value={maxOccurrences}
                  onChange={(e) => setMaxOccurrences(Math.max(1, Number(e.target.value) || 1))}
                  className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D]"
                />
              </div>
            )}
          </div>

          <div className="rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] p-3 text-[13px]">
            <p className="font-medium text-[#172B4D]">{summary}</p>
            {next3.length > 0 && (
              <p className="mt-1 text-[12px] text-[#5E6C84]">
                Next dates: {next3.join(', ')}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-[3px] px-3 py-1.5 text-[13px] font-medium text-[#42526E] hover:bg-[#F4F5F7]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] bg-[#0052CC] px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-[#0747A6] disabled:opacity-50"
            >
              {busy && <Spinner className="h-3.5 w-3.5" />}
              Save schedule
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
