import React, { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { attendanceMonthQuery } from '../hooks/use-attendance';
import { useRequestPolicy } from '../hooks/use-work-requests';
import type { WorkMode } from '../api/attendance.api';
import type { RequestKind } from '../types/work-requests.types';
import type {
  TodayAttendanceData,
  AttendanceStatistics,
  MonthSummary,
  DayRecord,
  MyTeam,
  WeekShift,
  AttendanceDashboardResponse,
} from '../types/attendance.types';
import { AttendanceStatsSummaryCard, AttendanceBreakdownRow, PanelCard } from './AttendanceMetricsOverview';
import { plainBtn } from './attendance-ui';
import { AttendanceTimingsCard } from './AttendanceTimingsCard';
import { AttendanceActionsCard } from './AttendanceActionsCard';
import { RegularizationPolicyModal } from './RegularizationPolicyModal';
import { RecentAttendanceRecordsCard } from './RecentAttendanceRecordsCard';

export interface AttendanceDashboardCardsProps {
  today: TodayAttendanceData;
  statistics: AttendanceStatistics;
  monthSummary: MonthSummary;
  records: DayRecord[];
  isPending: boolean;
  weekShifts?: WeekShift[];
  nextShift?: AttendanceDashboardResponse['next_shift'];
  onPunchIn: (mode?: WorkMode) => Promise<void>;
  /** Opens the form for a request that needs an approval */
  onRequest: (kind: RequestKind) => void;
  /** Title and choices above the part below the cards */
  heading?: React.ReactNode;
  /** The calendar or the requests; the log when left out */
  children?: React.ReactNode;
  onChangeWorkMode: (mode: WorkMode) => Promise<void>;
  team?: MyTeam | null;
  onOpenTeam?: () => void;
  /** Only an administrator raises a request for the employee they are looking at */
  canRequest?: boolean;
  onPunchOut: () => Promise<void>;
  onResumeWork: () => Promise<void>;
  onStartBreak: (breakType?: string, reason?: string) => Promise<any>;
  onResumeBreak: () => Promise<void>;
  onSuccessCorrection: (msg: string) => void;
  selectedDate?: string;
  isSelectedToday?: boolean;
  onRequestCorrection?: (date: string) => void;
  onReturnToToday?: () => void;
  onSelectDate?: (date: string) => void;
  selectedMonth?: string;
  onSelectMonth?: (month: string) => void;
  dayLabel?: string;
  weekLabel?: string;
  monthLabel?: string;
  statusLabel?: string;
  onOpenMyRequests?: () => void;
  /** An administrator looking at somebody else: no clock-in / clock-out, requests are filed for them */
  viewing?: { emp_id: number; name: string; onExit: () => void } | null;
  shift?: {
    shift_name?: string;
    start_time?: string;
    end_time?: string;
    late_arrival_grace_minutes?: number;
    early_exit_grace_minutes?: number;
    full_day_hours?: number;
    half_day_hours?: number;
    break_minutes?: number;
  };
}

export const AttendanceDashboardCards: React.FC<AttendanceDashboardCardsProps> = ({
  today,
  statistics,
  monthSummary,
  records,
  shift,
  isPending,
  onPunchIn,
  onPunchOut,
  onResumeWork,
  onStartBreak,
  onResumeBreak,
  onSuccessCorrection,
  selectedDate,
  isSelectedToday = true,
  onRequestCorrection,
  onSelectDate,
  onOpenMyRequests,
  viewing,
  onChangeWorkMode,
  team,
  onOpenTeam,
  canRequest = true,
  weekShifts,
  nextShift,
  onRequest,
  heading,
  children,
}) => {
  const policy = useRequestPolicy(undefined, !viewing);
  const [policyOpen, setPolicyOpen] = useState(false);
  // Thirty days reach into the month before
  const monthBefore = useMemo(() => {
    const [y, m] = today.date.split('-').map(Number);
    return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  }, [today.date]);
  const before = useQuery(attendanceMonthQuery(monthBefore, viewing?.emp_id));
  const last60 = useMemo(() => [...(before.data?.records ?? []), ...records], [before.data, records]);
  // Live ticking offset so worked time & break time update smoothly in real time
  const [secondsOffset, setSecondsOffset] = useState(0);

  useEffect(() => {
    setSecondsOffset(0);
  }, [today.state, today.worked_seconds, today.break_seconds, today.server_now, isSelectedToday]);

  useEffect(() => {
    if (!isSelectedToday || (today.state !== 'working' && today.state !== 'on_break')) {
      return;
    }

    const interval = setInterval(() => {
      setSecondsOffset((prev) => prev + 1);
    }, 1000);

    return () => clearInterval(interval);
  }, [today.state, isSelectedToday, today.worked_seconds, today.break_seconds, today.server_now]);

  const liveWorkedSeconds = (isSelectedToday && today.state === 'working')
    ? (today.worked_seconds || 0) + secondsOffset
    : (today.worked_seconds || 0);

  const liveBreakSeconds = (isSelectedToday && today.state === 'on_break')
    ? (today.break_seconds || 0) + secondsOffset
    : (today.break_seconds || 0);

  const liveToday: TodayAttendanceData = {
    ...today,
    worked_seconds: liveWorkedSeconds,
    break_seconds: liveBreakSeconds,
  };

  const todayRecord = records.find((r) => r.date === today.date);

  return (
    <div className="w-full space-y-6">
      <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2 xl:grid-cols-3">
        <AttendanceStatsSummaryCard
          records={last60}
          shift={shift}
          name={viewing?.name}
          team={!viewing && team?.members.length ? team.period_stats ?? { last_30: team.stats } : null}
          onOpenTeam={onOpenTeam}
        />
        <AttendanceTimingsCard
          today={today.date}
          workedSeconds={liveWorkedSeconds}
          targetSeconds={today.target_seconds || 28800}
          shift={shift}
          week={weekShifts}
          next={nextShift}
          isOnBreak={liveToday.state === 'on_break'}
        />

        <div className="flex flex-col md:col-span-2 xl:col-span-1 [&>*]:flex-1">
        {viewing ? (
          <PanelCard label="Viewing">
            <p className="text-xl font-semibold tracking-tight text-slate-900">{viewing.name}</p>
            <p className="mb-4 mt-1 text-[13px] text-slate-600">Clock-in and clock-out are only for the employee themselves.</p>
            <button type="button" onClick={viewing.onExit} className={`${plainBtn} mt-auto self-start`}>Back to my attendance</button>
          </PanelCard>
        ) : (
        <AttendanceActionsCard
          today={liveToday}
          isPending={isPending}
          onPunchIn={onPunchIn}
          policy={policy.data}
          record={todayRecord}
          onRequest={onRequest}
          onChangeWorkMode={onChangeWorkMode}
          onOpenPolicy={() => setPolicyOpen(true)}
          onPunchOut={onPunchOut}
          onResumeWork={onResumeWork}
          onStartBreak={onStartBreak}
          onResumeBreak={onResumeBreak}
          onRegularize={onRequestCorrection ? () => onRequestCorrection(today.date) : undefined}
        />
        )}
        </div>
      </div>

      {heading}

      {children ?? (
        <>
          <RecentAttendanceRecordsCard
            records={records}
            shift={shift}
            selectedDate={selectedDate}
            onRequestCorrection={onRequestCorrection}
            onSelectDate={onSelectDate}
            onSuccessCorrection={onSuccessCorrection}
            onOpenMyRequests={onOpenMyRequests}
            viewingEmpId={viewing?.emp_id}
            viewingName={viewing?.name}
            canRequest={canRequest}
          />
          <AttendanceBreakdownRow monthSummary={monthSummary} records={records} statistics={statistics} shift={shift} />
        </>
      )}

      {policyOpen && <RegularizationPolicyModal shift={shift} onClose={() => setPolicyOpen(false)} />}
    </div>
  );
};
