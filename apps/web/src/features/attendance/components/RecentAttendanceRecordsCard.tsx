import React, { useState, useEffect, useMemo } from 'react';
import { u, uiScale } from '@/shared/utils/ui-scale';
import { createPortal } from 'react-dom';
import { useQueries } from '@tanstack/react-query';
import {

  Pencil,
  CheckCircle2,
  AlertCircle,
  MapPin,
  Snail,
  Smile,
  Plus,
  History,
} from 'lucide-react';
import type { DayRecord } from '../types/attendance.types';
import { AttendanceInsightDrawer } from './AttendanceInsightDrawer';
import { AddRegularizationModal } from './AddRegularizationModal';
import { MyRegularizationsDrawer } from './MyRegularizationsDrawer';
import { workPlace } from './regularization-ui';
import { attendanceMonthQuery } from '../hooks/use-attendance';
import { describeLocationAccuracy, fetchRegularizations, googleMapEmbedUrl, googleMapsLink, reverseGeocode } from '../api/attendance.api';
import { arrivalOf, describeMinutes, formatClock, overtimeMinutes, resolveShift, shiftOf } from '../utils/attendance-metrics';
import { KIND_LABEL, sayMinutes } from '../utils/work-requests';
import { Pagination } from '@/shared/ui/Pagination';

import { localToday } from '@/shared/utils/schedule.utils';
export interface RecentAttendanceRecordsCardProps {
  records: DayRecord[];
  shift?: {
    shift_name?: string;
    start_time?: string;
    end_time?: string;
    late_arrival_grace_minutes?: number;
    early_exit_grace_minutes?: number;
  };
  selectedDate?: string;
  onViewAll?: () => void;
  onRequestCorrection?: (date: string) => void;
  onSelectDate?: (date: string) => void;
  onSuccessCorrection?: (msg: string) => void;
  onOpenMyRequests?: () => void;
  /** Set when an administrator is looking at another employee */
  viewingEmpId?: number | null;
  viewingName?: string;
  /** Requests can be raised from here: for myself, or by an administrator for the employee */
  canRequest?: boolean;
  hideActionButtons?: boolean;
}

export const RecentAttendanceRecordsCard: React.FC<RecentAttendanceRecordsCardProps> = ({
  records: givenRecords,
  shift,
  selectedDate,
  onSelectDate: _onSelectDate,
  onSuccessCorrection,
  onOpenMyRequests,
  viewingEmpId,
  viewingName,
  canRequest = true,
  hideActionButtons = false,
}) => {
  // Drawer states: date, record, and mode
  const [insightDrawerDate, setInsightDrawerDate] = useState<string | null>(null);
  const [insightDrawerMode, setInsightDrawerMode] = useState<'insight' | 'regularize'>('insight');
  const [selectedRecordForDrawer, setSelectedRecordForDrawer] = useState<DayRecord | null>(null);

  // My Regularizations Drawer state & count
  const [isMyRequestsDrawerOpen, setIsMyRequestsDrawerOpen] = useState<boolean>(false);
  const [pendingRequestsCount, setPendingRequestsCount] = useState<number>(0);

  const [missingDayOpen, setMissingDayOpen] = useState(false);
  const todayStr = useMemo(() => localToday(), []);

  const loadPendingCount = () => {
    fetchRegularizations({ scope: 'me', status: 'pending' })
      .then((res) => {
        setPendingRequestsCount(res?.length || 0);
      })
      .catch(() => { });
  };

  useEffect(() => {
    if (!hideActionButtons) {
      loadPendingCount();
    }
  }, [hideActionButtons]);

  // Date Range filter states defaulting to full month (matching reference image)
  const baseDateStr = selectedDate || todayStr;

  const currentMonthRange = useMemo(() => {
    const refDate = new Date(`${baseDateStr}T00:00:00Z`);
    const y = refDate.getUTCFullYear();
    const m = refDate.getUTCMonth();
    const startDate = new Date(Date.UTC(y, m, 1));
    const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const endDate = new Date(Date.UTC(y, m, lastDay));
    const endStr = endDate.toISOString().slice(0, 10);
    return {
      start: startDate.toISOString().slice(0, 10),
      end: endStr > todayStr ? todayStr : endStr,
    };
  }, [baseDateStr, todayStr]);

  const [fromDate, setFromDate] = useState<string>(currentMonthRange.start);
  const [toDate, setToDate] = useState<string>(currentMonthRange.end);

  useEffect(() => {
    setPreset(currentMonthRange.start.slice(0, 7));
    setFromDate(currentMonthRange.start);
    setToDate(currentMonthRange.end);
  }, [currentMonthRange.start, currentMonthRange.end]);

  // Hover card (shift + in/out + Regularise), kept open while the pointer is on it
  const [hover, setHover] = useState<{ record: DayRecord; x: number; y: number } | null>(null);
  const hoverTimer = React.useRef<number | undefined>(undefined);
  const openHover = (record: DayRecord, el: HTMLElement) => {
    window.clearTimeout(hoverTimer.current);
    const r = el.getBoundingClientRect();
    const w = 272 * uiScale();
    const h = (120 + 46 * Math.max(1, (record.breaks || []).filter((b) => b.ended_at).length + 1)) * uiScale();
    const x = r.left - w - 8 >= 8 ? r.left - w - 8 : Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w));
    const y = Math.max(8, Math.min(window.innerHeight - h - 8, r.top - 24));
    setHover({ record, x, y });
  };
  const closeHover = () => {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setHover(null), 160);
  };
  React.useEffect(() => {
    if (!hover) return;
    const out = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (!t.closest('[data-att-pop]') && !t.closest('[data-att-log]')) setHover(null);
    };
    document.addEventListener('mousedown', out);
    return () => document.removeEventListener('mousedown', out);
  }, [hover]);
  const keepHover = () => window.clearTimeout(hoverTimer.current);
  const [mapFor, setMapFor] = useState<{ record: DayRecord; x: number; y: number } | null>(null);
  const [mapAddress, setMapAddress] = useState<string | null | undefined>(undefined);
  const mapLat = mapFor?.record.latitude ?? null;
  const mapLng = mapFor?.record.longitude ?? null;
  useEffect(() => {
    if (mapLat == null || mapLng == null) return;
    let live = true;
    setMapAddress(undefined);
    reverseGeocode(mapLat, mapLng).then((a) => live && setMapAddress(a));
    return () => {
      live = false;
    };
  }, [mapLat, mapLng]);

  /** '30', or a month such as "2026-11"; null when the dates were typed */
  const [preset, setPreset] = useState<string | null>(baseDateStr.slice(0, 7));
  const monthButtons = useMemo(() => {
    const [y, m] = todayStr.split('-').map(Number);
    return [0, 1, 2].map((back) => {
      const d = new Date(Date.UTC(y, m - 1 - back, 1));
      return { key: d.toISOString().slice(0, 7), label: d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) };
    });
  }, [todayStr]);
  const applyPreset = (p: string) => {
    setPreset(p);
    if (p === '30') {
      const from = new Date(`${todayStr}T00:00:00Z`);
      from.setUTCDate(from.getUTCDate() - 29);
      setFromDate(from.toISOString().slice(0, 10));
      setToDate(todayStr);
      return;
    }
    const [y, m] = p.split('-').map(Number);
    const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    setFromDate(`${p}-01`);
    setToDate(end > todayStr ? todayStr : end);
  };

  // The dates can reach into months the page has not loaded (30 days, an earlier month): fetch those, newest six at most
  const otherMonths = useMemo(() => {
    if (!fromDate || !toDate || fromDate > toDate) return [];
    const have = new Set(givenRecords.map((r) => r.date.slice(0, 7)));
    const list: string[] = [];
    const d = new Date(`${toDate.slice(0, 7)}-01T00:00:00Z`);
    while (list.length < 6 && d.toISOString().slice(0, 7) >= fromDate.slice(0, 7)) {
      list.push(d.toISOString().slice(0, 7));
      d.setUTCMonth(d.getUTCMonth() - 1);
    }
    return list.filter((m) => !have.has(m));
  }, [fromDate, toDate, givenRecords]);
  const others = useQueries({ queries: otherMonths.map((m) => attendanceMonthQuery(m, viewingEmpId)) });
  const loadingMore = others.some((q) => q.isLoading);
  const loadFailed = others.some((q) => q.isError);
  const othersKey = others.map((q) => q.dataUpdatedAt).join();
  const records = useMemo(
    () => [...givenRecords, ...others.flatMap((q) => q.data?.records ?? [])],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [givenRecords, othersKey, otherMonths],
  );
  const emptyText = loadingMore ? 'Loading…' : loadFailed ? 'These days could not be loaded. Please try again.' : 'No activity records found in this range.';

  // Minutes since midnight from "09:30 AM" / "13:05" style strings
  const toMinutes = (t?: string | null) => {
    const m = t?.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if (!m) return null;
    let h = parseInt(m[1], 10);
    const ap = m[3]?.toUpperCase();
    if (ap === 'PM' && h < 12) h += 12;
    if (ap === 'AM' && h === 12) h = 0;
    return h * 60 + parseInt(m[2], 10);
  };

  const todayRecord = records.find((r) => r.date === todayStr);
  const working = Boolean(todayRecord?.punch_in && !todayRecord.punch_out);
  const currentStatus = working ? ({ 'Work From Home': 'Working from home', Remote: 'Working remotely', 'On Duty': 'On duty' }[todayRecord?.check_in_mode ?? ''] ?? 'In office') : todayRecord?.punch_out ? 'Clocked out' : 'Not clocked in';

  const handleResetFilters = () => {
    setPreset(baseDateStr.slice(0, 7));
    setFromDate(currentMonthRange.start);
    setToDate(currentMonthRange.end);
  };

  // Filter and sort records (newest on top matching Image 1: Oct 24, Oct 23, Oct 22...)
  // Activity logs strictly show only today and past days (never future calendar days)
  const filteredRecords = useMemo(() => {
    return [...records]
      .filter((r) => {
        if (r.date > todayStr) return false;
        if (fromDate && r.date < fromDate) return false;
        if (toDate && r.date > toDate) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [records, fromDate, toDate, todayStr]);

  // Pagination: the logs of a month can be long
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  useEffect(() => setPage(1), [fromDate, toDate, pageSize]);
  const pagedRecords = useMemo(
    () => filteredRecords.slice((page - 1) * pageSize, page * pageSize),
    [filteredRecords, page, pageSize],
  );

  // Open Insight Drawer (Image 2) on clicking View or ⋮
  const handleOpenInsight = (rec: DayRecord) => {
    setSelectedRecordForDrawer(rec);
    setInsightDrawerDate(rec.date);
    setInsightDrawerMode('insight');
  };

  // Format Date for table row: e.g. "Sat, Oct 24"
  const formatDateColumn = (dateStr: string) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dateObj = new Date(Date.UTC(y, m - 1, d));
    const weekday = dateObj.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
    const month = dateObj.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
    const day = dateObj.getUTCDate();
    return `${weekday}, ${month} ${day}`;
  };

  const formatHrs = (sec?: number) => {
    const t = Math.max(0, Math.round((sec || 0) / 60));
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} hrs`;
  };

  // How full the day is, against the target of its own shift (a half-day leave only has to fill the other half)
  const getEffectivePercentage = (record: DayRecord) => {
    const sh = resolveShift(shiftOf(record, shift));
    const target = (record.leave_half ? sh.half : sh.full) * 60;
    return target ? Math.min(100, Math.round(((record.production_seconds || 0) / target) * 100)) : 0;
  };

  /** What to say about a day that is not in order, next to the red mark */
  const problemOf = (r: DayRecord): string | null => {
    if (r.regularization_status === 'pending') return 'Request pending';
    if (logOk(r)) return null;
    if (r.punch_in && !r.punch_out) return 'Missing clock-out';
    return r.status === 'half_day' ? 'Half day' : 'Absent';
  };

  /** Tags beside the date, in the way a timesheet marks a day */
  const tagsOf = (r: DayRecord) => {
    const half = r.leave_half === 'FIRST_HALF' ? '1ST HALF LEAVE' : r.leave_half === 'SECOND_HALF' ? '2ND HALF LEAVE' : null;
    const main = r.status === 'weekly_off' ? 'W-OFF' : r.status === 'holiday' ? 'HLDY' : half ?? (r.status === 'leave' ? 'LEAVE' : null);
    const partial = r.requests?.find((q) => q.kind === 'partial_day' && q.status === 'approved');
    const tag = (text: string, cls: string, title?: string) => (
      <span key={text} title={title} className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-bold ${cls}`}>{text}</span>
    );
    return (
      <>
        {main && tag(main, half || r.status === 'leave' ? 'bg-violet-200 text-violet-900' : 'bg-[#E4DBC8] text-[#5F5236]')}
        {workPlace(r.check_in_mode)}
        {partial && tag('PARTIAL', 'bg-amber-100 text-amber-900', `Partial day of ${sayMinutes(partial.minutes ?? 0)} approved`)}
        {r.is_regularized && tag('REGULARIZED', 'bg-slate-200 text-slate-700')}
        {Boolean(r.penalty_days) && tag('PENALTY', 'bg-rose-100 text-rose-800', `Late arrival penalty: ${r.penalty_days} day`)}
      </>
    );
  };

  const getArrivalInfo = (record: DayRecord) => {
    const a = arrivalOf(record, shift);
    return a
      ? { text: a.text, lateMinutes: a.lateMinutes, earlyMinutes: a.earlyMinutes, expected: a.expected }
      : { text: '—', lateMinutes: 0, earlyMinutes: 0, expected: '' };
  };

  const hm = (mins: number) => `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`;

  // Work sessions of a day: the punch-in/out split by its breaks, as "09:30 AM" strings
  const sessionsOf = (r: DayRecord): Array<{ in: string; out: string | null }> => {
    const fmt = (iso: string) =>
      new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const gaps = (r.breaks || []).filter((b) => b.ended_at);
    if (gaps.length === 0) return [{ in: r.punch_in ?? '—', out: r.punch_out }];
    const out: Array<{ in: string; out: string | null }> = [];
    let start = r.punch_in ?? '—';
    for (const g of gaps) {
      out.push({ in: start, out: fmt(g.started_at) });
      start = fmt(g.ended_at as string);
    }
    out.push({ in: start, out: r.punch_out });
    return out;
  };

  // Green tick when the day is fully recorded, red "!" when something needs regularising
  const logOk = (r: DayRecord) =>
    r.status === 'present' || r.status === 'holiday' || r.status === 'weekly_off' || r.status === 'leave' || (r.date === todayStr && !!r.punch_in);

  return (
    <div
      id="activity-logs-card"
      className="overflow-hidden rounded-xl border border-[#E4E8EF] bg-white"
    >
      {/* Header: Keka "Logs" with current status and period pills */}
      <div className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <div className="flex items-center gap-2 text-[13px] text-slate-600">
            <span className={`h-2 w-2 rounded-full ${working ? 'bg-emerald-500' : 'bg-slate-300'}`} />
            <span>Current Status: <strong className="font-semibold text-slate-800">{currentStatus}</strong></span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div role="group" aria-label="Period" className="inline-flex max-w-full overflow-hidden rounded border border-[color:var(--ac-main,#5B4CF8)]">
            {[{ key: '30', label: '30 Days' }, ...monthButtons].map(({ key: v, label }) => (
              <button
                key={v}
                type="button"
                aria-pressed={preset === v}
                onClick={() => applyPreset(v)}
                className={`min-h-[34px] px-3.5 text-xs font-medium transition cursor-pointer ${preset === v ? 'bg-[color:var(--ac-main,#5B4CF8)] text-white' : 'bg-white text-[color:var(--ac-main,#5B4CF8)] hover:bg-slate-50'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            type="date"
            aria-label="From date"
            value={fromDate}
            max={todayStr}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPreset(null);
            }}
            className="rounded border border-[#D4DCE6] bg-white px-2 py-1.5 text-xs text-slate-700 focus:border-[color:var(--ac-main,#5B4CF8)] focus:outline-none"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            aria-label="To date"
            value={toDate}
            max={todayStr}
            onChange={(e) => {
              setToDate(e.target.value);
              setPreset(null);
            }}
            className="rounded border border-[#D4DCE6] bg-white px-2 py-1.5 text-xs text-slate-700 focus:border-[color:var(--ac-main,#5B4CF8)] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleResetFilters}
            className="rounded border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Reset
          </button>
          {!hideActionButtons && !viewingEmpId && (
          <button
            type="button"
            onClick={() => {
              if (onOpenMyRequests) onOpenMyRequests();
              else setIsMyRequestsDrawerOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <History className="h-3.5 w-3.5 text-slate-500" />
            My Requests
            {pendingRequestsCount > 0 && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                {pendingRequestsCount}
              </span>
            )}
          </button>
          )}
          {!hideActionButtons && canRequest && (
          <button
            type="button"
            onClick={() => setMissingDayOpen(true)}
            className="inline-flex items-center gap-1.5 rounded border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Request regularization
          </button>
          )}
        </div>
      </div>

      {/* Table: DATE | ATTENDANCE VISUAL | EFFECTIVE | GROSS | ARRIVAL | LOG */}
      <div className="hidden overflow-x-auto scrollbar-thin lg:block">
        <table className="w-full min-w-[940px] text-left">
          <thead className="border-y border-[#E8EBF2] bg-slate-50">
            <tr className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <th className="w-[230px] py-3 pl-5 pr-4">Date</th>
              <th className="px-4 py-3">Attendance visual</th>
              <th className="w-[150px] px-4 py-3">Effective hours</th>
              <th className="w-[110px] px-4 py-3">Gross hours</th>
              <th className="w-[150px] px-4 py-3">Arrival</th>
              <th className="w-[160px] py-3 pl-4 pr-5 text-right">Log</th>
            </tr>
          </thead>
          <tbody className="bg-white">
            {filteredRecords.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-[13px] text-slate-500">
                  {emptyText}
                </td>
              </tr>
            ) : (
              pagedRecords.map((record) => {
                const effectivePct = getEffectivePercentage(record);
                const grossSec = (record.production_seconds || 0) + (record.break_seconds || 0);
                const arrival = getArrivalInfo(record);
                const hasPunch = !!record.punch_in;
                const off = record.status === 'weekly_off' || record.status === 'holiday' || (record.status === 'leave' && !hasPunch);
                const isSelected = selectedDate === record.date;
                const problem = problemOf(record);
                const onLeave = record.status === 'leave' || Boolean(record.leave_half);
                const tint = isSelected ? 'bg-sky-50' : onLeave ? 'bg-violet-50 hover:bg-violet-100/70' : off ? 'bg-[#FAF7F0] hover:bg-[#F5F0E4]' : 'hover:bg-slate-50';

                // Timeline on a 6 AM – 10 PM track
                const inM = toMinutes(record.punch_in);
                let outM = toMinutes(record.punch_out);
                if (inM !== null && outM === null && record.date === todayStr) outM = new Date().getHours() * 60 + new Date().getMinutes();
                const T0 = 360;
                const SPAN = 960;
                const pct = (m: number) => Math.min(100, Math.max(0, ((m - T0) / SPAN) * 100));
                const left = inM === null ? 0 : Math.min(98, pct(inM));
                const width = inM === null || outM === null ? 0 : Math.min(100 - left, Math.max(1.5, pct(outM) - pct(inM)));
                const localMin = (iso: string) => {
                  const d = new Date(iso);
                  return d.getHours() * 60 + d.getMinutes();
                };
                const gaps = (record.breaks || [])
                  .map((b) => ({ s: localMin(b.started_at), e: b.ended_at ? localMin(b.ended_at) : outM }))
                  .filter((g): g is { s: number; e: number } => g.e !== null && g.e > g.s);
                // The half of the shift that is on leave (shift 09:00 – 17:30, split at 13:15)
                const sh = resolveShift(shiftOf(record, shift));
                const leaveWindow = record.leave_half === 'FIRST_HALF' ? [sh.start, sh.split] : record.leave_half === 'SECOND_HALF' ? [sh.split, sh.end] : null;

                const logCell = (
                  <td className="py-2 pl-4 pr-5">
                    <div className="flex items-center justify-end gap-2">
                      {problem && <span className={`whitespace-nowrap text-xs ${problem === 'Request pending' ? 'text-amber-700' : 'text-rose-700'}`}>{problem}</span>}
                      <button
                        type="button"
                        data-att-log
                        onMouseEnter={(e) => openHover(record, e.currentTarget)}
                        onMouseLeave={closeHover}
                        onClick={(e) => {
                          e.stopPropagation();
                          openHover(record, e.currentTarget);
                        }}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full cursor-pointer"
                        aria-label={`Day details: ${problem ?? 'complete'}`}
                      >
                        {logOk(record) ? <CheckCircle2 className="h-5 w-5 fill-emerald-500 stroke-white" /> : <AlertCircle className="h-5 w-5 fill-rose-500 stroke-white" />}
                      </button>
                    </div>
                  </td>
                );
                const dateCell = (
                  <td className="py-2 pl-5 pr-4 text-[13px] text-slate-800">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-0.5 whitespace-nowrap font-medium">{formatDateColumn(record.date)}</span>
                      {tagsOf(record)}
                    </span>
                  </td>
                );

                // Nothing was punched: say what the day is instead of drawing an empty bar
                if (!hasPunch) {
                  const note = record.status === 'holiday' ? record.holiday_name : record.status === 'leave' ? record.leave_type : record.status === 'weekly_off' ? 'Full day weekly off' : null;
                  return (
                    <tr key={record.date} onClick={() => handleOpenInsight(record)} className={`h-[52px] cursor-pointer border-b border-[#EEF1F6] last:border-b-0 ${tint}`}>
                      {dateCell}
                      <td colSpan={4} className="px-4 py-2 text-[13px] text-slate-600">{note ?? 'No time entries logged'}</td>
                      {logCell}
                    </tr>
                  );
                }

                return (
                  <tr key={record.date} onClick={() => handleOpenInsight(record)} className={`h-[52px] cursor-pointer border-b border-[#EEF1F6] transition-colors last:border-b-0 ${tint}`}>
                    {dateCell}
                    <td className="py-2 px-4">
                      {(
                        <div className="flex items-center gap-3">
                          <div
                            className="relative h-6 w-full max-w-[340px] flex-1"
                            style={{
                              backgroundImage: 'repeating-linear-gradient(to right, #E2E8F0 0, #E2E8F0 1px, transparent 1px, transparent 10px)',
                              backgroundSize: '100% 36%',
                              backgroundRepeat: 'no-repeat',
                              backgroundPosition: 'center',
                            }}
                          >
                            {leaveWindow && (
                              <div
                                className="absolute top-1/2 h-2 -translate-y-1/2 rounded-full bg-violet-400"
                                style={{ left: `${pct(leaveWindow[0])}%`, width: `${pct(leaveWindow[1]) - pct(leaveWindow[0])}%` }}
                                title={record.leave_half === 'FIRST_HALF' ? 'First half on leave' : 'Second half on leave'}
                              />
                            )}
                            {width > 0 && (
                              <div
                                className="absolute top-1/2 h-2 -translate-y-1/2 overflow-hidden rounded-full bg-sky-400"
                                style={{ left: `${left}%`, width: `${width}%` }}
                                title={`${record.punch_in ?? ''} – ${record.punch_out ?? 'now'}`}
                              >
                                {gaps.map((g, i) => (
                                  <span
                                    key={i}
                                    className="absolute inset-y-0 bg-sky-100"
                                    style={{ left: `${((g.s - (inM as number)) / Math.max(1, (outM as number) - (inM as number))) * 100}%`, width: `${((g.e - g.s) / Math.max(1, (outM as number) - (inM as number))) * 100}%` }}
                                  />
                                ))}
                              </div>
                            )}
                            {inM !== null && width === 0 && (
                              <span className="absolute top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-sky-400" style={{ left: `${left}%` }} />
                            )}
                            {inM !== null && (
                              <span aria-hidden className="absolute -bottom-0.5 h-0 w-0 -translate-x-1/2 border-x-[3px] border-b-[4px] border-x-transparent border-b-slate-300" style={{ left: `${left}%` }} />
                            )}
                            {width > 0 && (
                              <span aria-hidden className="absolute -bottom-0.5 h-0 w-0 -translate-x-1/2 border-x-[3px] border-b-[4px] border-x-transparent border-b-slate-300" style={{ left: `${left + width}%` }} />
                            )}
                          </div>

                          {/* Punch location */}
                          {inM !== null &&
                            (record.latitude != null && record.longitude != null ? (
                              <button
                                type="button"
                                aria-label={record.location_check === 'outside' ? 'Show punch location, outside the office' : record.location_name ? `Show punch location, ${record.location_name}` : 'Show punch location'}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (record.latitude != null && record.longitude != null) window.open(googleMapsLink(record.latitude, record.longitude), '_blank', 'noopener,noreferrer');
                                }}
                                onMouseEnter={(e) => {
                                  const r = e.currentTarget.getBoundingClientRect();
                                  const k = uiScale();
                                  setMapFor({ record, x: Math.max(8, Math.min(window.innerWidth - 320 * k - 8, r.left - 150 * k)), y: r.top - 196 * k < 8 ? r.bottom + 6 : r.top - 196 * k });
                                }}
                                onMouseLeave={() => setMapFor(null)}
                                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition cursor-pointer ${record.location_check === 'outside' ? 'bg-rose-50 text-rose-600 hover:bg-rose-100' : record.location_check === 'inside' ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'bg-sky-50 text-sky-700 hover:bg-sky-100'}`}
                              >
                                <MapPin className="h-3.5 w-3.5" />
                              </button>
                            ) : (
                              <span
                                title="Location was not captured for this punch"
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-300"
                              >
                                <MapPin className="h-3.5 w-3.5" />
                              </span>
                            ))}
                        </div>
                      )}
                    </td>

                    <td className="py-2 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <span
                          aria-hidden
                          className="h-[18px] w-[18px] shrink-0 rounded-full ring-1 ring-sky-300"
                          style={{ background: `conic-gradient(#38BDF8 ${effectivePct * 3.6}deg, #FFFFFF 0deg)` }}
                        />
                        <span className="text-[13px] tabular-nums text-slate-800">{formatHrs(record.production_seconds)}</span>
                        {Boolean(record.punch_out) && overtimeMinutes(record, shift) > 0 && (
                          <span title="Worked beyond the hours of the day" className="text-xs font-medium text-orange-700">+{hm(overtimeMinutes(record, shift))}</span>
                        )}
                      </div>
                    </td>

                    <td className="py-2 px-4 whitespace-nowrap text-[13px] tabular-nums text-slate-700">{formatHrs(grossSec)}</td>

                    <td className="py-2 px-4 whitespace-nowrap text-[13px]">
                      {arrival.lateMinutes > 0 ? (
                        <span title={`Expected ${arrival.expected}, arrived ${arrival.text}`} className="inline-flex items-center gap-1.5 text-amber-700">
                          <Snail className="h-4 w-4" aria-hidden />
                          {describeMinutes(arrival.lateMinutes)} late
                        </span>
                      ) : (
                        <span
                          title={`Arrived ${arrival.text}${arrival.earlyMinutes ? `, ${describeMinutes(arrival.earlyMinutes)} early` : ''}`}
                          className="inline-flex items-center gap-1.5 text-slate-700"
                        >
                          <Smile className="h-4 w-4 text-emerald-600" aria-hidden />
                          {off ? arrival.text : 'On time'}
                        </span>
                      )}
                    </td>

                    {logCell}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {hover &&
        createPortal(
          <div
            data-att-pop
            style={{ left: hover.x, top: hover.y, width: u(272) }}
            onMouseEnter={keepHover}
            onMouseLeave={closeHover}
            className="fixed z-50 rounded-lg border border-[#E4E8EF] bg-white p-3.5 text-xs shadow-xl animate-in fade-in"
          >
            <p className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">{hover.record.shift?.shift_name || shift?.shift_name || 'General shift'}</p>
            <p className="mt-0.5 text-[13px] text-slate-800">{formatClock(resolveShift(shiftOf(hover.record, shift)).start)} – {formatClock(resolveShift(shiftOf(hover.record, shift)).end)}</p>
            {hover.record.requests?.map((q) => (
              <p key={q.request_id} className="mt-1 text-xs text-slate-600">{KIND_LABEL[q.kind]}{q.minutes ? `, ${sayMinutes(q.minutes)}` : ''}: {q.status}</p>
            ))}
            {hover.record.location_check === 'outside' && <p className="mt-1 text-xs text-rose-700">Clocked in outside the office</p>}
            {hover.record.source === 'biometric' && <p className="mt-1 text-xs text-slate-600">From the biometric device</p>}
            {hover.record.regularization_status === 'pending' ? (
              <p className="mt-2.5 text-[13px] font-medium text-amber-700">Regularization pending</p>
            ) : canRequest && (
            <button
              type="button"
              onClick={() => {
                setHover(null);
                setSelectedRecordForDrawer(hover.record);
                setInsightDrawerDate(hover.record.date);
                setInsightDrawerMode('regularize');
              }}
              className="mt-2.5 inline-flex items-center gap-1.5 text-[13px] text-[color:var(--ac-main,#5B4CF8)] hover:underline cursor-pointer"
            >
              <Pencil className="h-3 w-3" /> Regularise
            </button>
            )}
            {sessionsOf(hover.record).map((ss, i, all) => (
              <div key={i} className="mt-3">
                <p className="text-[13px] text-slate-700">{all.length > 1 ? `Session ${i + 1}` : hover.record.location_name || hover.record.check_in_location || (hover.record.check_in_mode && hover.record.check_in_mode !== 'Web' ? hover.record.check_in_mode : 'Web clock-in')}</p>
                <div className="mt-1 flex items-center justify-between gap-3 text-[13px] text-slate-800">
                  <span className="flex items-center gap-1.5"><span className="text-emerald-500">↙</span>{ss.in}</span>
                  <span className="flex items-center gap-1.5"><span className="text-rose-500">↗</span>{ss.out ?? '—'}</span>
                </div>
              </div>
            ))}
          </div>,
          document.body,
        )}

      {mapFor?.record.latitude != null && mapFor.record.longitude != null &&
        createPortal(
          <div style={{ left: mapFor.x, top: mapFor.y, width: u(320) }} className="pointer-events-none fixed z-50 overflow-hidden rounded-lg border border-[#E4E8EF] bg-white shadow-xl">
            <iframe
              title="Punch location"
              className="h-44 w-full"
              loading="lazy"
              src={googleMapEmbedUrl(mapFor.record.latitude, mapFor.record.longitude, mapFor.record.location_accuracy_m)}
            />
            {(() => {
              const acc = describeLocationAccuracy(mapFor.record.location_accuracy_m);
              return (
                <div className="border-t border-[#E4E8EF] px-3 py-2 text-[12px] leading-snug">
                  <p className="text-slate-700">
                    {mapAddress === undefined
                      ? 'Finding address…'
                      : mapAddress
                        ? `${acc?.coarse ? 'Near ' : ''}${mapAddress}`
                        : `${mapFor.record.latitude!.toFixed(5)}, ${mapFor.record.longitude!.toFixed(5)}`}
                  </p>
                  {acc && (
                    <p className={`mt-1 text-[11px] ${acc.coarse ? 'font-medium text-amber-700' : 'text-slate-500'}`}>
                      {acc.coarse ? `Approximate location ${acc.text}: a laptop gives a WiFi/IP guess, not GPS` : `Accurate to ${acc.text}`}
                    </p>
                  )}
                </div>
              );
            })()}
          </div>,
          document.body,
        )}

      {/* Phones: one card per day instead of a wide table */}
      <ul className="grid gap-2.5 px-4 pb-4 sm:grid-cols-2 lg:hidden">
        {filteredRecords.length === 0 ? (
          <li className="rounded-2xl border border-dashed border-[#D4DCE6] py-10 text-center text-sm text-slate-400">
            {emptyText}
          </li>
        ) : (
          pagedRecords.map((record) => {
            const arrival = getArrivalInfo(record);
            const pct = getEffectivePercentage(record);
            const grossSec = (record.production_seconds || 0) + (record.break_seconds || 0);
            const problem = problemOf(record);
            const off = record.status === 'weekly_off' || record.status === 'holiday';
            const tone = selectedDate === record.date
              ? 'border-sky-200 bg-sky-50'
              : record.status === 'leave' || record.leave_half
                ? 'border-violet-200 bg-violet-50'
                : off
                  ? 'border-[#EBE3D2] bg-[#FAF7F0]'
                  : 'border-[#E4E8EF] bg-white';
            return (
              <li key={record.date}>
                <button type="button" onClick={() => handleOpenInsight(record)} className={`h-full w-full rounded-xl border p-3.5 text-left cursor-pointer ${tone}`}>
                  <span className="flex items-start justify-between gap-2">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-0.5 text-sm font-semibold text-slate-900">{formatDateColumn(record.date)}</span>
                      {tagsOf(record)}
                    </span>
                    {logOk(record) ? <CheckCircle2 aria-label="Complete" className="h-5 w-5 shrink-0 fill-emerald-500 stroke-white" /> : <AlertCircle aria-hidden className="h-5 w-5 shrink-0 fill-rose-500 stroke-white" />}
                  </span>
                  {record.punch_in ? (
                    <>
                      <span aria-hidden className="mt-3 block h-1.5 overflow-hidden rounded-full bg-slate-200/70">
                        <span className="block h-full rounded-full bg-sky-500" style={{ width: `${pct}%` }} />
                      </span>
                      <span className="mt-3 grid grid-cols-3 gap-2 text-[13px] tabular-nums text-slate-900">
                        <span><span className="block text-[11px] text-slate-500">Effective</span>{formatHrs(record.production_seconds)}</span>
                        <span><span className="block text-[11px] text-slate-500">Gross</span>{formatHrs(grossSec)}</span>
                        <span>
                          <span className="block text-[11px] text-slate-500">Arrival</span>
                          {arrival.lateMinutes > 0 ? <span className="text-amber-700">{describeMinutes(arrival.lateMinutes)} late</span> : off ? arrival.text : 'On time'}
                        </span>
                      </span>
                    </>
                  ) : (
                    <span className="mt-2 block text-[13px] text-slate-600">{record.holiday_name ?? record.leave_type ?? (off ? 'Full day weekly off' : 'No time entries logged')}</span>
                  )}
                  {problem && <span className={`mt-2 block text-xs ${problem === 'Request pending' ? 'text-amber-700' : 'text-rose-700'}`}>{problem}</span>}
                </button>
              </li>
            );
          })
        )}
      </ul>

      {filteredRecords.length > 0 && (
        <div className="overflow-hidden">
          <Pagination
            page={page}
            pageSize={pageSize}
            total={filteredRecords.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            pageSizes={[10, 15, 31]}
          />
        </div>
      )}

      {/* Attendance Insight & Regularization Drawer (Image 2 & Image 3) */}
      {insightDrawerDate && (
        <AttendanceInsightDrawer
          isOpen={Boolean(insightDrawerDate)}
          date={insightDrawerDate}
          record={selectedRecordForDrawer}
          shift={shift}
          initialMode={insightDrawerMode}
          empId={viewingEmpId}
          canRequest={canRequest}
          onClose={() => {
            setInsightDrawerDate(null);
            setSelectedRecordForDrawer(null);
          }}
          onSuccessRegularization={(msg) => {
            loadPendingCount();
            onSuccessCorrection?.(msg);
          }}
        />
      )}

      <AddRegularizationModal
        isOpen={missingDayOpen}
        empId={viewingEmpId}
        employeeName={viewingName}
        initialDate={todayStr}
        onClose={() => setMissingDayOpen(false)}
        onSuccess={(msg) => {
          loadPendingCount();
          onSuccessCorrection?.(msg);
        }}
      />

      {/* My Regularizations Slide-Over Side Panel (Image 2) */}
      <MyRegularizationsDrawer
        isOpen={isMyRequestsDrawerOpen}
        onClose={() => setIsMyRequestsDrawerOpen(false)}
        onSuccessCorrection={(msg) => {
          loadPendingCount();
          onSuccessCorrection?.(msg);
        }}
      />
    </div>
  );
};
