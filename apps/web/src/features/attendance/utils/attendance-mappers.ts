import { localToday } from '@/shared/utils/schedule.utils';
import type { AttendanceDashboardResponse, DayDetailResponse, TodayAttendanceData } from '../types/attendance.types';

export function mapApiTodayBlock(t: any): TodayAttendanceData {
  if (!t) {
    const todayStr = localToday();
    return {
      date: todayStr,
      company_timezone: 'Asia/Kolkata',
      state: 'not_started',
      special_status: null,
      punched_in_at: null,
      punched_out_at: null,
      worked_seconds: 0,
      break_seconds: 0,
      target_seconds: 28800,
      active_break_start: null,
      server_now: new Date().toISOString(),
      timeline: [],
    };
  }

  const specialStatus =
    t.state === 'on_leave'
      ? 'on_leave'
      : t.state === 'holiday'
      ? 'holiday'
      : t.state === 'weekly_off'
      ? 'weekly_off'
      : null;

  const timeline = (t.events || []).map((e: any, idx: number) => {
    const d = new Date(e.at);
    const timeStr = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    let label = `Punch In at ${timeStr}`;
    if (e.type === 'punch_out') label = `Punch Out at ${timeStr}`;
    else if (e.type === 'break_start') {
      const typeStr = e.break_type || 'Break';
      const reasonStr = e.reason ? ` (${e.reason})` : '';
      label = `${typeStr} started at ${timeStr}${reasonStr}`;
    }
    else if (e.type === 'break_end') {
      const typeStr = e.break_type ? ` from ${e.break_type}` : '';
      label = `Resumed working${typeStr} at ${timeStr}`;
    }
    return {
      id: `${e.type}-${idx}`,
      type: e.type,
      timestamp: e.at,
      display_time: timeStr,
      label,
      break_type: e.break_type || null,
      reason: e.reason || null,
    };
  });

  return {
    date: t.work_date,
    company_timezone: t.timezone || 'Asia/Kolkata',
    state: t.state || 'not_started',
    special_status: specialStatus,
    punched_in_at: t.check_in_at || null,
    punched_out_at: t.check_out_at || null,
    worked_seconds: (t.worked_minutes_so_far ?? 0) * 60,
    break_seconds: (t.break_minutes_so_far ?? 0) * 60,
    target_seconds: (t.target_minutes ?? 480) * 60,
    active_break_start: t.current_break_started_at || null,
    active_break_type: t.current_break_type || null,
    active_break_reason: t.current_break_reason || null,
    server_now: t.server_now || new Date().toISOString(),
    timeline,
    leave_info: t.leave || null,
    pending_leave_note: t.pending_leave_note || null,
  };
}

/** The API answer as the screens use it */
export function mapApiDashboardToUiModel(apiData: any): AttendanceDashboardResponse {
  const data = (apiData as any)?.data ?? apiData;
  const today = mapApiTodayBlock(data.today);

  const stats = data.stats || {};
  const monthBlock = data.month || {};
  const summary = monthBlock.summary || {};
  const rawDays = monthBlock.days || [];

  const statistics = {
    today: {
      worked_hours: Math.round(((stats.today?.worked ?? 0) / 60) * 10) / 10,
      target_hours: Math.round(((stats.today?.target ?? 480) / 60) * 10) / 10,
    },
    this_week: {
      worked_hours: Math.round(((stats.week?.worked ?? 0) / 60) * 10) / 10,
      target_hours: Math.round(((stats.week?.target ?? 2400) / 60) * 10) / 10,
    },
    this_month: {
      worked_hours: Math.round(((stats.month?.worked ?? 0) / 60) * 10) / 10,
      target_hours: Math.round(((stats.month?.target ?? 0) / 60) * 10) / 10,
    },
    remaining: {
      worked_hours: Math.round(((stats.remaining_minutes ?? 0) / 60) * 10) / 10,
      target_hours: Math.round(((stats.month?.target ?? 0) / 60) * 10) / 10,
    },
    overtime_hours: 0,
  };

  const monthSummary = {
    scheduled_days: summary.scheduled_working_days ?? 0,
    days_so_far: summary.working_days_so_far ?? summary.scheduled_working_days ?? 0,
    present_days: summary.days_present ?? 0,
    total_working_seconds: (summary.total_production_minutes ?? 0) * 60,
    total_break_seconds: (summary.total_break_minutes ?? 0) * 60,
    leave_days: summary.leave_days ?? 0,
    weekly_offs: summary.weekly_offs ?? 0,
    holidays: summary.holidays ?? 0,
    absent_days: summary.days_absent ?? 0,
    remaining_days: Math.max(0, (summary.scheduled_working_days ?? 0) - (summary.days_present ?? 0)),
  };

  const records = rawDays.map((d: any) => {
    const dateObj = new Date(d.date);
    const dayOfWeek = dateObj.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
    const punchIn = d.check_in_at
      ? new Date(d.check_in_at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
      : null;
    const punchOut = d.check_out_at
      ? new Date(d.check_out_at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
      : null;

    return {
      date: d.date,
      day_of_week: dayOfWeek,
      punch_in: punchIn,
      punch_out: punchOut,
      production_seconds: (d.production_minutes ?? 0) * 60,
      break_seconds: (d.break_minutes ?? 0) * 60,
      status: d.state,
      status_label: (d.state || 'not_started').replace('_', ' ').toUpperCase(),
      holiday_name: d.holiday_name || null,
      leave_type: d.leave?.type_name || null,
      // Leave Management reports FULL_DAY / FIRST_HALF / SECOND_HALF; only a half is drawn as a half
      leave_half: d.leave?.half === 'FIRST_HALF' || d.leave?.half === 'SECOND_HALF' ? d.leave.half : null,
      breaks: d.breaks || [],
      latitude: (d.punch_location?.in ?? d.punch_location?.out)?.latitude ?? null,
      longitude: (d.punch_location?.in ?? d.punch_location?.out)?.longitude ?? null,
      location_accuracy_m: (d.punch_location?.in ?? d.punch_location?.out)?.accuracyM ?? null,
      leave_part: (d.leave?.part as 'full' | 'half' | undefined) || null,
      check_in_mode: d.flags?.check_in_mode ?? null,
      is_regularized: Boolean(d.flags?.is_regularized),
      regularization_status: d.flags?.regularization_status ?? null,
      shift: d.flags?.shift ?? null,
      excused_late: d.flags?.excused_late ?? 0,
      excused_early: d.flags?.excused_early ?? 0,
      requests: d.flags?.requests ?? [],
      penalty_days: d.flags?.penalty_days ?? null,
      source: d.flags?.source ?? null,
      location_check: d.flags?.location_check ?? null,
      location_name: d.flags?.location_name ?? null,
      can_request_correction: d.date <= today.date,
      is_today: d.date === today.date,
    };
  });

  const shift = data.shift || {
    shift_name: 'General Shift',
    start_time: '09:30',
    end_time: '18:30',
    late_arrival_grace_minutes: 15,
    early_exit_grace_minutes: 15,
  };

  return {
    today,
    statistics,
    month_summary: monthSummary,
    records,
    shift,
    week_shifts: data.week_shifts,
    next_shift: data.next_shift ?? null,
  };
}

/** One day. The API sends the punches as events, not as two fields. */
export function mapApiDayDetail(apiData: any): DayDetailResponse {
  const detail = apiData?.data ?? apiData;
  const events: any[] = detail.events || [];
  const first: string | null = events.find((e) => e.type === 'punch_in')?.at ?? null;
  const last: string | null = events.filter((e) => e.type === 'punch_out').pop()?.at ?? null;
  return {
    date: detail.date,
    status: detail.status,
    status_label: (detail.status || 'absent').replace('_', ' ').toUpperCase(),
    punched_in_at: first,
    punched_out_at: last,
    production_seconds: (detail.production_minutes ?? 0) * 60,
    break_seconds: (detail.break_minutes ?? 0) * 60,
    timeline: events.map((e: any, idx: number) => {
      const d = new Date(e.at);
      const timeStr = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      let label = `${e.type.replace('_', ' ')} at ${timeStr}`;
      if (e.type === 'break_start') {
        const typeStr = e.break_type || 'Break';
        const reasonStr = e.reason ? ` (${e.reason})` : '';
        label = `${typeStr} started at ${timeStr}${reasonStr}`;
      } else if (e.type === 'break_end') {
        const typeStr = e.break_type ? ` from ${e.break_type}` : '';
        label = `Resumed working${typeStr} at ${timeStr}`;
      }
      return {
        id: `${e.type}-${idx}`,
        type: e.type,
        timestamp: e.at,
        display_time: timeStr,
        label,
        break_type: e.break_type || null,
        reason: e.reason || null,
      };
    }),
    breaks: (detail.breaks || []).map((b: any) => ({
      start: b.started_at,
      end: b.ended_at || null,
      duration_seconds: (b.minutes ?? 0) * 60,
    })),
    can_request_correction: true,
  };
}
