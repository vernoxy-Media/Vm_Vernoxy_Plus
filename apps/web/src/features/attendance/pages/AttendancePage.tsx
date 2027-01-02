import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Settings, ClipboardCheck, RefreshCw, Download, CheckCircle2, X } from 'lucide-react';
import { getAccessToken } from '@vernoxy-pulse/api-client';
import { AlertCircle } from 'lucide-react';
import { useAuth } from '@/features/auth/context/AuthContext';
import { useAttendanceDashboard, useMyTeam, usePunchActions } from '../hooks/use-attendance';
import { fetchRegularizationDetail, type WorkMode } from '../api/attendance.api';
import { MyTeamPanel } from '../components/MyTeamPanel';
import { AttendanceSectionNav, type AttendanceSection } from '../components/AttendanceSectionNav';
import { RosterPanel } from '../components/RosterPanel';
import { PenaltiesPanel } from '../components/PenaltiesPanel';
import { WorkRequestsPanel } from '../components/WorkRequestsPanel';
import { WorkRequestForm } from '../components/WorkRequestForm';
import { WorkRequestDetail } from '../components/WorkRequestDetail';
import { Choices } from '../components/attendance-ui';
import { workRequestsApi } from '../api/work-requests.api';
import type { RequestKind } from '../types/work-requests.types';
import { viewOfKind, type RequestView } from '../utils/work-requests';
import { parseApiError } from '@/shared/utils/api-error';
import { RegularizationDetailModal } from '../components/RegularizationDetailModal';
import type { AttendanceRegularization } from '../types/attendance.types';
import { EmployeeSwitcher, type SwitcherEmployee } from '../components/EmployeeSwitcher';
import { AttendanceSkeleton } from '../components/AttendanceSkeleton';
import { AttendanceDashboardCards } from '../components/AttendanceDashboardCards';
import { AddRegularizationModal } from '../components/AddRegularizationModal';
import { MyRegularizationsPanel } from '../components/MyRegularizationsPanel';
import { ApprovalsPanel } from '../components/ApprovalsPanel';
import { MyAttendanceCalendarSection } from '../components/MyAttendanceCalendarSection';
import { AttendanceAnalyticsDashboardTab } from '../components/analytics/AttendanceAnalyticsDashboardTab';

import { istToday } from '@/shared/utils/ist';
const MONTH_OPTIONS = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

export const AttendancePage: React.FC = () => {
  const { user } = useAuth();
  // Only administrators manage other people's attendance; everyone else works on their own.
  const canManageAttendance = Boolean(user?.access?.can_manage_organization);

  const todayDateStr = useMemo(() => istToday(), []);
  const currentMonthStr = useMemo(() => todayDateStr.slice(0, 7), [todayDateStr]);

  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab');
  type AttendanceTabKey = 'timesheet' | 'analytics' | 'calendar' | 'regularization' | 'approvals' | 'team' | 'roster' | 'penalties';
  const validTabs: AttendanceTabKey[] = [
    'timesheet',
    'analytics',
    'calendar',
    'regularization',
    'approvals',
    'team',
    'roster',
    'penalties',
  ];
  const VIEWS: RequestView[] = ['regularization', 'place', 'partial', 'overtime'];
  // "dashboard" is the old name of the analytics tab and still opens it
  const wantedNow: AttendanceTabKey = urlTab === 'dashboard' ? 'analytics' : validTabs.includes(urlTab as AttendanceTabKey) ? (urlTab as AttendanceTabKey) : 'timesheet';
  /** Which requests are listed: regularizations, or one of the kinds that are asked for beforehand */
  const urlView = searchParams.get('view') as RequestView | null;

  const [selectedDate, setSelectedDate] = useState<string>(todayDateStr);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthStr);
  const [announcement, setAnnouncement] = useState<string>('');
  const [infoToast, setInfoToast] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const { data: team, isLoading: teamLoading } = useMyTeam();
  const hasTeam = Boolean(team?.members.length);
  // A manager approves too, and so does the person a request was left with after the team changed
  const canApprove = canManageAttendance || hasTeam || Boolean(team?.pending_approvals);
  // The server refuses all of these too; here they only keep a page from opening empty
  const adminOnly = wantedNow === 'analytics' || wantedNow === 'penalties';
  const allowed = adminOnly
    ? canManageAttendance
    : canManageAttendance && wantedNow !== 'team'
      ? true
      : teamLoading || (wantedNow === 'team' || wantedNow === 'roster' ? hasTeam : wantedNow === 'approvals' ? canApprove : true);
  const attendanceTab: AttendanceTabKey = allowed ? wantedNow : 'timesheet';
  const handleTabChange = (newTab: AttendanceTabKey, view?: RequestView) => {
    setInfoToast(null);
    setSearchParams(newTab === 'timesheet' ? {} : { tab: newTab, ...(view && (view !== 'regularization' || newTab === 'approvals') ? { view } : {}) });
  };
  const requestView: RequestView = urlView && VIEWS.includes(urlView) ? urlView : 'regularization';
  // Approvals open on the list that has something waiting. It goes into the address, so deciding the last one does not switch lists.
  const openOnPlace = attendanceTab === 'approvals' && !urlView && !searchParams.get('request') && !searchParams.get('wr') && team?.pending_regularizations === 0 && (team.pending_requests ?? 0) > 0;
  useEffect(() => {
    if (openOnPlace) setSearchParams({ tab: 'approvals', view: 'place' }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openOnPlace]);
  const section: AttendanceSection = attendanceTab === 'timesheet' || attendanceTab === 'calendar' || attendanceTab === 'regularization' ? 'me' : attendanceTab;
  const [requestForm, setRequestForm] = useState<RequestKind | null>(null);
  const [linkedWork, setLinkedWork] = useState<number | null>(null);
  const [correctionModalDate, setCorrectionModalDate] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportMonth, setExportMonth] = useState<string>(todayDateStr.slice(5, 7));
  const [exportYear, setExportYear] = useState<string>(todayDateStr.slice(0, 4));

  const yearOptions = useMemo(() => {
    const curYear = new Date().getFullYear();
    return [curYear + 1, curYear, curYear - 1, curYear - 2].map(String);
  }, []);

  // Administrators can look at any employee and a manager at their own team; the server checks it again
  const [viewEmp, setViewEmp] = useState<SwitcherEmployee | null>(null);
  const viewing = canManageAttendance || hasTeam ? viewEmp : null;
  const [linked, setLinked] = useState<AttendanceRegularization | null>(null);
  const [listVersion, setListVersion] = useState(0);

  // A notification link (?request=12) opens that request: on Approvals when it is somebody else's
  const requestParam = searchParams.get('request');
  useEffect(() => {
    if (!requestParam) return;
    let off = false;
    const go = (tab: AttendanceTabKey) => setSearchParams({ tab }, { replace: true });
    fetchRegularizationDetail(Number(requestParam))
      .then((r) => {
        if (off) return;
        go(r.empId === user?.emp_id ? 'regularization' : 'approvals');
        setLinked(r);
      })
      .catch(() => {
        if (off) return;
        go('regularization');
        setInfoToast('That request is no longer available to you.');
      });
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestParam]);

  // The same for ?wr=12, a work-from-home, on-duty, partial-day or overtime request
  const workParam = searchParams.get('wr');
  useEffect(() => {
    if (!workParam) return;
    let off = false;
    workRequestsApi
      .one(Number(workParam))
      .then((r) => {
        if (off) return;
        const mine = r.emp_id === user?.emp_id;
        setSearchParams({ tab: mine ? 'regularization' : 'approvals', view: viewOfKind(r.kind) }, { replace: true });
        setLinkedWork(r.request_id);
      })
      .catch(() => {
        if (off) return;
        setSearchParams({ tab: 'regularization' }, { replace: true });
        setInfoToast('That request is no longer available to you.');
      });
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workParam]);

  const { data, isLoading, error, refetch } = useAttendanceDashboard(selectedMonth, viewing?.emp_id);

  // On a phone the tabs scroll sideways: keep the chosen one in sight
  useEffect(() => {
    document.querySelector('[aria-label="Attendance sections"] [aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [section, teamLoading, Boolean(data)]);

  // The calendar and the requests sit below the cards: a link to them must not end at the clock
  const logsRef = useRef<HTMLDivElement>(null);
  const below = attendanceTab === 'calendar' || attendanceTab === 'regularization';
  useEffect(() => {
    if (below && data) logsRef.current?.scrollIntoView({ block: 'start' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [below, Boolean(data)]);

  const {
    punchInMutation,
    workModeMutation,
    punchOutMutation,
    resumeWorkMutation,
    startBreakMutation,
    resumeBreakMutation,
    isPending,
  } = usePunchActions({
    month: selectedMonth,
    onConflict: (msg) => {
      setInfoToast(msg);
      setAnnouncement(msg);
    },
    onAnnounce: (msg) => {
      setAnnouncement(msg);
    },
  });

  useEffect(() => {
    if (!infoToast) return;
    const t = window.setTimeout(() => setInfoToast(null), 8000);
    return () => window.clearTimeout(t);
  }, [infoToast]);

  const handleSelectDate = (newDate: string) => {
    setSelectedDate(newDate);
    const newMonth = newDate.slice(0, 7);
    if (newMonth !== selectedMonth) {
      setSelectedMonth(newMonth);
    }
  };

  const runAction = async (action: () => Promise<any>, fallbackError: string) => {
    setActionError(null);
    setInfoToast(null);
    try {
      await action();
    } catch (err: any) {
      // The day was changed somewhere else: the screen has caught up already. Every other refusal has a reason to show.
      if (err?.status !== 409 || !err?.today) setActionError(parseApiError(err, fallbackError).message);
    }
  };

  const handlePunchIn = (mode?: WorkMode) => runAction(() => punchInMutation.mutateAsync(mode), 'Failed to punch in');
  const handleWorkMode = (mode: WorkMode) => runAction(() => workModeMutation.mutateAsync(mode), 'Failed to change the place of work');
  const handlePunchOut = () => runAction(() => punchOutMutation.mutateAsync(), 'Failed to punch out');
  const handleResumeWork = () => runAction(() => resumeWorkMutation.mutateAsync(), 'Failed to resume work');
  const handleStartBreak = (breakType?: string, reason?: string) =>
    runAction(() => startBreakMutation.mutateAsync({ breakType, reason }), 'Failed to start break');
  const handleResumeBreak = () => runAction(() => resumeBreakMutation.mutateAsync(), 'Failed to resume break');

  const handleExportCsv = async (targetMonthStr?: string) => {
    const targetPeriod = targetMonthStr || `${exportYear}-${exportMonth}`;
    try {
      setIsExporting(true);
      const token = getAccessToken();
      const headers: Record<string, string> = {
        'X-Requested-With': 'pulse-web',
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      const response = await fetch(
        `/api/v1/attendance/report/csv?month=${targetPeriod}`,
        {
          method: 'GET',
          headers,
          credentials: 'include',
        }
      );
      if (!response.ok) {
        let errText = 'Failed to export attendance report';
        try {
          const errJson = await response.json();
          errText = errJson.message || errJson.detail || errText;
        } catch {
          // ignore
        }
        throw new Error(errText);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `attendance-report-${targetPeriod}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setIsExportModalOpen(false);
    } catch (err: any) {
      alert(err?.detail || err?.message || 'Failed to export attendance report');
    } finally {
      setIsExporting(false);
    }
  };

  if (isLoading && !data) return <AttendanceSkeleton />;

  if (error && !data) {
    return (
      <div className="py-24 text-center">
        <div className="max-w-md mx-auto p-8 rounded-2xl bg-white border border-slate-200 shadow-xs">
          <h2 className="text-lg font-bold text-slate-900">Unable to load attendance dashboard</h2>
          <p className="text-xs text-slate-500 mt-1">{(error as any)?.message || 'Network error'}</p>
        </div>
      </div>
    );
  }

  const { today, statistics, month_summary, records } = data!;





  return (
    <div id="attendance-page" className="space-y-6">
      <div className="sr-only" aria-live="assertive" aria-atomic="true">
        {announcement}
      </div>

      {/* Top Header matching reference image */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-1">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-indigo-50/80 border border-indigo-100 text-[color:var(--ac-main,#5B4CF8)] flex items-center justify-center shrink-0 shadow-2xs">
            <ClipboardCheck className="w-5 h-5 stroke-[1.75]" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold leading-tight tracking-tight text-slate-900 sm:text-3xl">Attendance</h1>
          </div>
        </div>

        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2.5">
          {canManageAttendance && user && (
            <EmployeeSwitcher
              value={viewing}
              me={{ emp_id: user.emp_id, name: user.name ?? 'Me' }}
              onChange={(e) => setViewEmp(e)}
            />
          )}

          {canManageAttendance && (
          <button
            type="button"
            onClick={() => setIsExportModalOpen(true)}
            disabled={isExporting}
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#E2E8F0] hover:border-slate-300 hover:bg-slate-50 text-[#1E293B] rounded-[14px] text-xs font-semibold shadow-2xs btn-hover-lift transition cursor-pointer disabled:opacity-50"
            title="Export Monthly Attendance Report (CSV)"
          >
            <Download className="w-3.5 h-3.5 text-slate-500 stroke-[1.75]" />
            <span>{isExporting ? 'Exporting...' : 'Export'}</span>
          </button>
          )}

          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#E2E8F0] hover:border-slate-300 hover:bg-slate-50 text-[#1E293B] rounded-[14px] text-xs font-semibold shadow-2xs btn-hover-lift transition cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-500 stroke-[1.75]" />
            <span>Refresh</span>
          </button>

          {canManageAttendance && (
            <Link
              to="/admin/attendance-settings"
              className="inline-flex items-center justify-center w-10 h-10 bg-white border border-[#E2E8F0] hover:border-slate-300 hover:bg-slate-50 text-slate-700 rounded-[14px] text-xs font-semibold shadow-2xs btn-hover-lift transition cursor-pointer"
              title="Attendance Settings"
            >
              <Settings className="w-4 h-4 text-slate-600 stroke-[1.75]" />
            </Link>
          )}
        </div>
      </div>

      <AttendanceSectionNav active={section} isAdmin={canManageAttendance} hasTeam={hasTeam} canApprove={canApprove} waiting={team?.pending_approvals} />

      {(actionError || infoToast) && (
        <div role={actionError ? 'alert' : 'status'} className={`flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-[13px] font-medium ${actionError ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'}`}>
          {actionError ? <AlertCircle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
          <span className="min-w-0 flex-1">{actionError || infoToast}</span>
          <button type="button" aria-label="Dismiss" onClick={() => { setActionError(null); setInfoToast(null); }} className="rounded p-1.5 hover:bg-black/5 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {attendanceTab === 'analytics' && canManageAttendance && (
        <AttendanceAnalyticsDashboardTab />
      )}

      {section === 'me' && (
        <AttendanceDashboardCards
          weekShifts={data?.week_shifts}
          nextShift={data?.next_shift}
          onRequest={setRequestForm}
          today={today}
          statistics={statistics}
          monthSummary={month_summary}
          records={records}
          shift={data?.shift}
          isPending={isPending}
          onPunchIn={handlePunchIn}
          onChangeWorkMode={handleWorkMode}
          team={team}
          onOpenTeam={() => handleTabChange('team')}
          canRequest={!viewing || canManageAttendance}
          onPunchOut={handlePunchOut}
          onResumeWork={handleResumeWork}
          onStartBreak={handleStartBreak}
          onResumeBreak={handleResumeBreak}
          onSuccessCorrection={(msg) => setInfoToast(msg)}
          selectedDate={selectedDate}
          isSelectedToday={true}
          onRequestCorrection={(date) => setCorrectionModalDate(date)}
          onReturnToToday={() => handleSelectDate(todayDateStr)}
          onSelectDate={handleSelectDate}
          selectedMonth={selectedMonth}
          onSelectMonth={(m) => setSelectedMonth(m)}
          dayLabel="Today"
          weekLabel="This Week"
          monthLabel="This Month"
          statusLabel="Live Shift"
          onOpenMyRequests={() => handleTabChange('regularization')}
          viewing={viewing ? { emp_id: viewing.emp_id, name: viewing.name, onExit: () => setViewEmp(null) } : null}
          heading={
            <div ref={logsRef} className="scroll-mt-20 space-y-3">
              <h3 className="text-[15px] font-semibold text-slate-800">Logs &amp; Requests</h3>
              <Choices
                label="Logs and requests"
                value={attendanceTab as 'timesheet' | 'calendar' | 'regularization'}
                onChange={(t) => handleTabChange(t)}
                options={[
                  { id: 'timesheet', label: 'Attendance Log' },
                  ...(viewing ? [] : [{ id: 'calendar' as const, label: 'Calendar' }]),
                  { id: 'regularization', label: 'Attendance Requests' },
                ]}
              />
            </div>
          }
        >
          {attendanceTab === 'calendar' && !viewing ? (
            <MyAttendanceCalendarSection />
          ) : attendanceTab === 'regularization' ? (
            <div className="space-y-4">
              <Choices
                label="Kind of request"
                value={requestView}
                onChange={(v) => handleTabChange('regularization', v)}
                options={[
                  { id: 'regularization', label: 'Regularization' },
                  { id: 'place', label: 'WFH & On Duty' },
                  { id: 'partial', label: 'Partial Day' },
                  { id: 'overtime', label: 'Overtime' },
                ]}
              />
              {requestView === 'regularization' ? (
                <MyRegularizationsPanel key={listVersion} viewing={viewing} />
              ) : (
                <WorkRequestsPanel key={requestView} mode="mine" view={requestView} employee={viewing} canAdd={!viewing || canManageAttendance} />
              )}
            </div>
          ) : null}
        </AttendanceDashboardCards>
      )}

      {attendanceTab === 'team' && hasTeam && (
        <MyTeamPanel
          onOpen={(m) => {
            setViewEmp({ emp_id: m.emp_id, name: m.name });
            handleTabChange('timesheet');
          }}
          onOpenApprovals={() => handleTabChange('approvals', team?.pending_regularizations === 0 ? 'place' : undefined)}
        />
      )}

      {attendanceTab === 'approvals' && canApprove && (
        <div className="space-y-4">
          <Choices
            label="Kind of approval"
            value={requestView === 'regularization' ? 'regularization' : 'place'}
            onChange={(v) => handleTabChange('approvals', v)}
            options={[
              { id: 'regularization', label: 'Regularization', count: team?.pending_regularizations },
              { id: 'place', label: 'WFH, On Duty & others', count: team?.pending_requests },
            ]}
          />
          {requestView === 'regularization' ? (
            <ApprovalsPanel key={listVersion} viewing={canManageAttendance ? viewing : null} isAdmin={canManageAttendance} />
          ) : (
            <WorkRequestsPanel mode="approve" employee={canManageAttendance ? viewing : null} />
          )}
        </div>
      )}

      {attendanceTab === 'roster' && <RosterPanel isAdmin={canManageAttendance} />}
      {attendanceTab === 'penalties' && canManageAttendance && <PenaltiesPanel />}

      {/* Export Monthly Attendance Modal */}
      {isExportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 text-[color:var(--ac-main,#5B4CF8)] flex items-center justify-center">
                  <Download className="w-4 h-4 stroke-[2]" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800">Export Attendance Report</h3>
                  <p className="text-xs text-slate-500">Download monthly register in CSV format</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsExportModalOpen(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Select Month
                </label>
                <select
                  value={exportMonth}
                  onChange={(e) => setExportMonth(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 bg-white"
                >
                  {MONTH_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label} ({m.value})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Select Year
                </label>
                <select
                  value={exportYear}
                  onChange={(e) => setExportYear(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 bg-white"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-[11px] text-slate-500 leading-relaxed">
                Will export all employee punch records, shift status, and effective hours for{' '}
                <strong className="text-slate-700">
                  {MONTH_OPTIONS.find((m) => m.value === exportMonth)?.label} {exportYear}
                </strong>.
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 px-6 py-3.5 bg-slate-50/80 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsExportModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleExportCsv()}
                disabled={isExporting}
                className="px-4 py-2 rounded-xl bg-[color:var(--ac-main,#5B4CF8)] hover:bg-indigo-600 text-white text-xs font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isExporting ? 'Exporting...' : 'Download CSV'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Regularization Modal when triggered from Timesheet card or records table */}
      {correctionModalDate && (
        <AddRegularizationModal
          isOpen={true}
          initialDate={correctionModalDate}
          empId={viewing?.emp_id}
          employeeName={viewing?.name}
          onClose={() => setCorrectionModalDate(null)}
          onSuccess={(message) => {
            setInfoToast(message);
            setCorrectionModalDate(null);
          }}
        />
      )}

      {requestForm && <WorkRequestForm kind={requestForm} onClose={() => setRequestForm(null)} onDone={setInfoToast} />}
      {linkedWork !== null && <WorkRequestDetail id={linkedWork} onClose={() => setLinkedWork(null)} onDone={setInfoToast} />}

      <RegularizationDetailModal
        isOpen={Boolean(linked)}
        regularization={linked}
        onClose={() => setLinked(null)}
        onSuccess={(message) => {
          setInfoToast(message);
          setListVersion((v) => v + 1);
        }}
      />
    </div>
  );
};

export default AttendancePage;
