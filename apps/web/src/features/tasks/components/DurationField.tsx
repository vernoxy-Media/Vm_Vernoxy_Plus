import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { useTimeTrackingSettings } from '../api/time-tracking-settings.api';
import {
  DEFAULT_WORKING_HOURS,
  formatJiraDuration,
  parseJiraDuration,
  type WorkingHoursConfig,
} from '@/shared/utils/duration-format';

export interface DurationFieldProps {
  value?: number | null;
  onChange: (minutes: number | null) => void;
  id?: string;
  name?: string;
  label?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  helperText?: string;
  maxMinutes?: number;
  allowZero?: boolean;
}

const PRESETS_MINUTES = [30, 60, 120, 240, 480];

export function formatMinutesToHuman(
  minutes?: number | null,
  config?: Partial<WorkingHoursConfig> | null,
): string {
  if (minutes == null || minutes <= 0) return '';
  return formatJiraDuration(minutes, config ?? DEFAULT_WORKING_HOURS, true);
}

export function parseDurationInput(
  raw: string,
  config?: Partial<WorkingHoursConfig> | null,
): number | null {
  const res = parseJiraDuration(raw, {
    allowZero: false,
    maxMinutes: 144000,
    config: config ?? DEFAULT_WORKING_HOURS,
  });
  return res.valid ? res.minutes : null;
}

export const DurationField: React.FC<DurationFieldProps> = ({
  value,
  onChange,
  id = 'duration-field',
  name = 'duration',
  label = 'Allocated Duration',
  required = false,
  disabled = false,
  error,
  helperText,
  maxMinutes = 14400,
  allowZero = false,
}) => {
  const { config } = useTimeTrackingSettings();
  const [text, setText] = useState<string>(formatMinutesToHuman(value, config));
  const [parseError, setParseError] = useState<string | null>(null);

  useEffect(() => {
    setText(formatMinutesToHuman(value, config));
    setParseError(null);
  }, [value, config.working_hours_per_day, config.working_days_per_week]);

  const handleBlur = () => {
    if (!text.trim()) {
      setParseError(null);
      onChange(null);
      return;
    }
    const res = parseJiraDuration(text, {
      allowZero,
      maxMinutes,
      config,
    });
    if (!res.valid) {
      setParseError(res.error ?? 'Enter a valid duration (e.g. 1w 2d 3h 30m, 1.5h, 90m).');
      return;
    }
    setParseError(null);
    onChange(res.minutes);
    setText(res.minutes === 0 ? '0m' : formatMinutesToHuman(res.minutes, config));
  };

  const applyPreset = (mins: number) => {
    if (disabled) return;
    setParseError(null);
    onChange(mins);
    setText(formatMinutesToHuman(mins, config));
  };

  const shownError = error || parseError;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="block text-sm font-medium text-slate-700">
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
        <span className="text-[11px] font-medium text-slate-400">
          e.g. 1w 2d 3h 30m · {config.working_hours_per_day}h/d, {config.working_days_per_week}d/w
        </span>
      </div>

      <div className="relative">
        <Clock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          id={id}
          name={name}
          type="text"
          value={text}
          disabled={disabled}
          onChange={(e) => {
            setText(e.target.value);
            if (parseError) setParseError(null);
          }}
          onBlur={handleBlur}
          placeholder="e.g. 2h 30m, 1.5h, 90m, 1d"
          aria-invalid={Boolean(shownError)}
          className={`w-full pl-9 pr-3 py-2 text-sm border rounded-lg transition-colors focus:outline-none focus:ring-2 ${
            shownError
              ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-200'
              : 'border-slate-300 focus:border-indigo-500 focus:ring-indigo-100'
          } ${disabled ? 'bg-slate-50 text-slate-400 cursor-not-allowed' : 'bg-white text-slate-900'}`}
        />
      </div>

      {!disabled && (
        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
          <span className="text-[11px] text-slate-400 mr-0.5">Quick:</span>
          {PRESETS_MINUTES.map((mins) => (
            <button
              key={mins}
              type="button"
              onClick={() => applyPreset(mins)}
              className={`px-2 py-0.5 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                value === mins
                  ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {formatMinutesToHuman(mins, config)}
            </button>
          ))}
        </div>
      )}

      {shownError && <p className="text-xs text-rose-600">{shownError}</p>}
      {!shownError && helperText && <p className="text-xs text-slate-500">{helperText}</p>}
    </div>
  );
};
