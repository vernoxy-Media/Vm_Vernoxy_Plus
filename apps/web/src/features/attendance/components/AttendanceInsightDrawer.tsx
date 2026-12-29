import React, { useState, useEffect } from 'react';
import { describeLocationAccuracy, googleMapEmbedUrl, reverseGeocode } from '../api/attendance.api';
import { createPortal } from 'react-dom';
import {
  X,
  Clock,
  Edit3,
  MapPin,
  LogIn,
  LogOut,
  Coffee,
  Play,
} from 'lucide-react';
import { useDayDetail } from '../hooks/use-attendance';
import { resolveShift } from '../utils/attendance-metrics';
import { RegularizationForm } from './RegularizationForm';
import { workPlace } from './regularization-ui';
import type { DayRecord } from '../types/attendance.types';

export interface AttendanceInsightDrawerProps {
  isOpen: boolean;
  date: string | null; // "YYYY-MM-DD"
  record?: DayRecord | null;
  shift?: {
    shift_name?: string;
    start_time?: string;
    end_time?: string;
    late_arrival_grace_minutes?: number;
    early_exit_grace_minutes?: number;
  };
  initialMode?: 'insight' | 'regularize';
  /** Administrators looking at another employee: the day and any request are theirs */
  empId?: number | null;
  /** A manager may look at an employee's day but only an administrator files a request for them */
  canRequest?: boolean;
  onClose: () => void;
  onSuccessRegularization?: (message: string) => void;
}

export const AttendanceInsightDrawer: React.FC<AttendanceInsightDrawerProps> = ({
  isOpen,
  date,
  record,
  shift,
  initialMode = 'insight',
  empId,
  canRequest = true,
  onClose,
  onSuccessRegularization,
}) => {
  const [mode, setMode] = useState<'insight' | 'regularize'>(initialMode);
  const { data: dayDetail } = useDayDetail(isOpen && date ? date : null, empId);

  useEffect(() => {
    if (isOpen) setMode(initialMode);
  }, [isOpen, date, initialMode]);

  // Escape key handler
  useEffect(() => {
    if (isOpen) {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') onClose();
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [isOpen, onClose]);

  // Where the clock-in happened, in words: made from the coordinates
  const [geoPlace, setGeoPlace] = useState<string | null | undefined>(undefined);
  const lat = record?.latitude ?? null;
  const lng = record?.longitude ?? null;
  useEffect(() => {
    if (!isOpen || lat == null || lng == null) {
      setGeoPlace(undefined);
      return;
    }
    let live = true;
    setGeoPlace(undefined);
    reverseGeocode(lat, lng).then((a) => live && setGeoPlace(a));
    return () => {
      live = false;
    };
  }, [isOpen, lat, lng]);

  if (!isOpen || !date) return null;

  // Format Date for Header: e.g. "October 24, 2026"
  const [y, m, d] = date.split('-').map(Number);
  const dateObj = new Date(Date.UTC(y, m - 1, d));
  const fullDateFormatted = dateObj.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

  // Calculate Metrics Data (from dayDetail or record)
  const productionSeconds =
    record?.production_seconds ??
    dayDetail?.production_seconds ??
    0;

  const breakSeconds =
    record?.break_seconds ??
    dayDetail?.break_seconds ??
    0;

  const grossSeconds = productionSeconds + breakSeconds;

  const forgotOut = record?.status === 'incomplete' && !record.is_today;
  const statusLabel = forgotOut ? 'Missing clock-out' : record?.is_today && record.punch_in && !record.punch_out ? 'Working' : record?.status_label || 'Not clocked in';

  // Arrival / Departure
  const punchInTime =
    dayDetail?.punched_in_at ||
    record?.punch_in ||
    null;

  const punchOutTime =
    dayDetail?.punched_out_at ||
    record?.punch_out ||
    null;

  const formatTimeDisplay = (timeStr: string | null) => {
    if (!timeStr) return '--:--';
    if (timeStr.includes('T')) {
      const dt = new Date(timeStr);
      if (!isNaN(dt.getTime())) {
        return dt.toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        });
      }
    }
    // Parse HH:MM
    const match = timeStr.match(/^(\d{1,2}):(\d{2})/);
    if (match) {
      let h = parseInt(match[1], 10);
      const min = match[2];
      const ampm = h >= 12 ? 'PM' : 'AM';
      h = h % 12 || 12;
      return `${String(h).padStart(2, '0')}:${min} ${ampm}`;
    }
    return timeStr;
  };

  const arrivalDisplay = formatTimeDisplay(punchInTime);
  const departureDisplay = formatTimeDisplay(punchOutTime);

  // Shift Timing (e.g. 09:30 AM — 06:30 PM)
  const shiftDisplay =
    shift?.start_time && shift?.end_time
      ? `${formatTimeDisplay(shift.start_time)} — ${formatTimeDisplay(shift.end_time)}`
      : '09:30 AM — 06:30 PM';

  const statusChip =
    record?.status === 'present' ? 'bg-emerald-100 text-emerald-700'
    : record?.status === 'absent' || record?.status === 'incomplete' || record?.status === 'short_hours' ? 'bg-rose-100 text-rose-700'
    : record?.status === 'leave' || record?.status === 'half_day' ? 'bg-violet-100 text-violet-700'
    : 'bg-slate-100 text-slate-600';

  const clockMinutes = (t: string | null) => {
    if (!t) return null;
    if (t.includes('T')) {
      const dt = new Date(t);
      return isNaN(dt.getTime()) ? null : dt.getHours() * 60 + dt.getMinutes();
    }
    const m = t.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if (!m) return null;
    let h = parseInt(m[1], 10);
    const ap = m[3]?.toUpperCase();
    if (ap === 'PM' && h < 12) h += 12;
    if (ap === 'AM' && h === 12) h = 0;
    return h * 60 + parseInt(m[2], 10);
  };
  const inMin = clockMinutes(punchInTime);
  const outMin = clockMinutes(punchOutTime);
  const T0 = 360;
  const SPAN = 960;
  const barLeft = inMin === null ? 0 : Math.min(98, Math.max(0, ((inMin - T0) / SPAN) * 100));
  const barWidth = inMin === null || outMin === null ? 0 : Math.min(100 - barLeft, Math.max(1.5, ((outMin - inMin) / SPAN) * 100));
  const hrs = (sec: number) => {
    const t = Math.max(0, Math.round((sec || 0) / 60));
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} hrs`;
  };
  const leaveChip = record?.leave_half
    ? `${record.leave_half === 'FIRST_HALF' ? '1st' : '2nd'} half leave${record.leave_type ? ` · ${record.leave_type}` : ''}`
    : record?.status === 'leave'
    ? `Leave${record.leave_type ? ` · ${record.leave_type}` : ''}`
    : null;
  const sh = resolveShift(shift);
  const leaveWindow = record?.leave_half === 'FIRST_HALF' ? [sh.start, sh.split] : record?.leave_half === 'SECOND_HALF' ? [sh.split, sh.end] : null;
  const gapsMin = (record?.breaks || [])
    .map((b) => ({ s: clockMinutes(b.started_at), e: clockMinutes(b.ended_at) }))
    .filter((g): g is { s: number; e: number } => g.s !== null && g.e !== null && g.e > g.s);
  const hasPoint = record?.latitude != null && record.longitude != null;
  const punchPlace = record?.check_in_location || (hasPoint ? (geoPlace === undefined ? 'Finding address…' : geoPlace) : null);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 overflow-hidden"
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity animate-in fade-in duration-200 z-50"
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex w-full justify-end z-50 pointer-events-none">
        <div className="w-full sm:max-w-md h-full bg-white shadow-2xl flex flex-col justify-between border-l border-slate-200 animate-in slide-in-from-right duration-250 pointer-events-auto">
          {/* Top Section / Header matching reference images 2 & 3 */}
          <div className="px-5 py-4 sm:px-6 border-b border-slate-200 flex items-start justify-between gap-3 bg-white shrink-0">
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Attendance insight</div>
              <h2 className="mt-0.5 text-xl font-semibold text-slate-900 tracking-tight">{fullDateFormatted}</h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                <span>{shift?.shift_name || 'General Shift'}</span>
                <span className="text-slate-300">|</span>
                <span className="text-slate-700">{shiftDisplay}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${statusChip}`}>{statusLabel}</span>
                {workPlace(record?.check_in_mode)}
                {record?.is_regularized && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700">Regularized</span>}
                {leaveChip && (
                  <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold uppercase text-violet-700">{leaveChip}</span>
                )}
              </div>
            </div>

            <button
              onClick={onClose}
              type="button"
              className="w-8 h-8 rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              aria-label="Close insight"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Drawer Body */}
          {mode === 'regularize' ? (
            <RegularizationForm
              key={date}
              initialDate={date}
              empId={empId}
              lockDate
              onCancel={() => (initialMode === 'regularize' ? onClose() : setMode('insight'))}
              onSuccess={(message) => {
                onSuccessRegularization?.(message);
                onClose();
              }}
            />
          ) : (
          <div className="flex-1 overflow-y-auto p-5 sm:p-6">
              <div className="space-y-6 animate-in fade-in duration-200">
                {/* Hours summary */}
                <div className="grid grid-cols-3 divide-x divide-slate-200 rounded-xl border border-slate-200 bg-white">
                  {[
                    ['Effective hours', hrs(productionSeconds), 'text-sky-600'],
                    ['Gross hours', hrs(grossSeconds), 'text-slate-900'],
                    ['Break', hrs(breakSeconds), 'text-amber-600'],
                  ].map(([label, value, tone]) => (
                    <div key={label} className="px-3 py-3.5 text-center">
                      <div className={`text-base sm:text-lg font-semibold tabular-nums ${tone}`}>{value}</div>
                      <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</div>
                    </div>
                  ))}
                </div>

                {/* Attendance visual */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Attendance visual</h3>
                    {record?.regularization_status === 'pending' ? (
                      <span className="text-[13px] font-medium text-amber-700">Request pending</span>
                    ) : canRequest && (
                    <button
                      onClick={() => setMode('regularize')}
                      type="button"
                      className="inline-flex items-center gap-1.5 text-[13px] text-[color:var(--ac-main,#1471DD)] hover:underline cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Regularise
                    </button>
                    )}
                  </div>
                  <div
                    className="relative h-7 rounded-lg border border-slate-200 bg-slate-50"
                    style={{
                      backgroundImage: 'repeating-linear-gradient(to right, #CBD5E1 0, #CBD5E1 1px, transparent 1px, transparent 6.25%)',
                    }}
                  >
                    {leaveWindow && (
                      <div
                        className="absolute top-1/2 h-3 -translate-y-1/2 rounded-sm bg-violet-400"
                        style={{ left: `${((leaveWindow[0] - T0) / SPAN) * 100}%`, width: `${((leaveWindow[1] - leaveWindow[0]) / SPAN) * 100}%` }}
                        title={record?.leave_half === 'FIRST_HALF' ? 'First half on leave' : 'Second half on leave'}
                      />
                    )}
                    {barWidth > 0 && (
                      <div
                        className="absolute top-1/2 h-3 -translate-y-1/2 overflow-hidden rounded-sm bg-sky-400"
                        style={{ left: `${barLeft}%`, width: `${barWidth}%` }}
                      >
                        {gapsMin.map((g, i) => (
                          <span
                            key={i}
                            className="absolute inset-y-0 bg-sky-100"
                            style={{ left: `${((g.s - (inMin as number)) / Math.max(1, (outMin as number) - (inMin as number))) * 100}%`, width: `${((g.e - g.s) / Math.max(1, (outMin as number) - (inMin as number))) * 100}%` }}
                          />
                        ))}
                      </div>
                    )}
                    {inMin !== null && barWidth === 0 && (
                      <span className="absolute top-1/2 h-3 w-1.5 -translate-y-1/2 rounded-sm bg-sky-400" style={{ left: `${barLeft}%` }} />
                    )}
                  </div>
                  <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                    <span>6 AM</span><span>10 AM</span><span>2 PM</span><span>6 PM</span><span>10 PM</span>
                  </div>
                </div>

                {/* Arrival / departure */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-slate-200 p-3.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-600">
                      <LogIn className="h-3.5 w-3.5" /> Arrival
                    </div>
                    <div className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{arrivalDisplay}</div>
                  </div>
                  <div className="rounded-xl border border-slate-200 p-3.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-rose-500">
                      <LogOut className="h-3.5 w-3.5" /> Departure
                    </div>
                    <div className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{departureDisplay}</div>
                  </div>
                </div>
                {record?.latitude != null && record.longitude != null && (
                  <div className="-mt-1 overflow-hidden rounded-xl border border-slate-200">
                    <iframe
                      title="Punch location"
                      loading="lazy"
                      className="h-40 w-full"
                      src={googleMapEmbedUrl(record.latitude, record.longitude, record.location_accuracy_m)}
                    />
                  </div>
                )}
                {punchPlace && (() => {
                  const acc = describeLocationAccuracy(record?.location_accuracy_m);
                  return (
                    <div className="-mt-3 space-y-1 text-xs text-slate-500">
                      <div className="flex items-start gap-1.5">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span>{acc?.coarse && geoPlace ? `Near ${punchPlace}` : punchPlace}</span>
                      </div>
                      {acc && (
                        <p className={`pl-5 ${acc.coarse ? 'font-medium text-amber-700' : ''}`}>
                          {acc.coarse ? `Approximate location ${acc.text}: a laptop gives a WiFi/IP guess, not GPS. Punch from a phone for an exact place.` : `Accurate to ${acc.text}`}
                        </p>
                      )}
                    </div>
                  );
                })()}

                {/* Activity log (vertical timeline) */}
                <div>
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Activity log</h3>
                  {dayDetail?.timeline && dayDetail.timeline.length > 0 ? (
                    <ol className="relative ml-3 space-y-4 border-l border-slate-200 pl-6">
                      {dayDetail.timeline.map((event, idx) => {
                        let Icon = Clock;
                        let tone = 'bg-slate-100 text-slate-500';
                        if (event.type === 'punch_in') { Icon = LogIn; tone = 'bg-emerald-100 text-emerald-600'; }
                        else if (event.type === 'break_start') { Icon = Coffee; tone = 'bg-amber-100 text-amber-600'; }
                        else if (event.type === 'break_end') { Icon = Play; tone = 'bg-sky-100 text-sky-600'; }
                        else if (event.type === 'punch_out') { Icon = LogOut; tone = 'bg-rose-100 text-rose-600'; }
                        return (
                          <li key={event.id || idx} className="relative">
                            <span className={`absolute -left-[37px] top-0 flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-white ${tone}`}>
                              <Icon className="h-3 w-3" />
                            </span>
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-[13px] font-medium text-slate-800 capitalize">{event.label}</p>
                                {(event.break_type || event.reason) && (
                                  <p className="mt-0.5 text-xs text-slate-500">{[event.break_type, event.reason].filter(Boolean).join(' · ')}</p>
                                )}
                              </div>
                              <span className="shrink-0 text-xs tabular-nums text-slate-500">{event.display_time}</span>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  ) : (
                    <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
                      No clock-in or clock-out was recorded for this day.
                    </p>
                  )}
                </div>
              </div>
          </div>
          )}

        </div>
      </div>
    </div>,
    document.body,
  );
};
