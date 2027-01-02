import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bug, ChevronLeft, ChevronRight, Download, Info, Plus, Timer, TriangleAlert } from 'lucide-react';
import { useAuth } from '@/features/auth/context/AuthContext';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { JiraModal, JField, J_BTN_PRIMARY, J_BTN_SUBTLE } from '@/shared/ui/JiraModal';
import { formatJiraDuration } from '@/shared/utils/duration-format';
import { downloadSalesFile } from '@/features/sales/utils/download';
import { LogWorkModal } from '../components/LogWorkModal';
import { useTimeTrackingSettings } from '../api/time-tracking-settings.api';
import { fetchMyLoggableIssues, fetchTimesheet, timesheetUrl, type Timesheet, type TimesheetRow } from '../api/time-reports.api';
import { LoadingText } from '@/shared/ui/Loader';
import { useAddressState } from '@/shared/hooks/useAddressState';

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s: string) => new Date(`${s}T00:00:00`);
function mondayOf(d: Date): Date {
  const m = new Date(d);
  m.setHours(0, 0, 0, 0);
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}
const addDays = (s: string, n: number) => {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
const MONTH = new Intl.DateTimeFormat(undefined, { month: 'short' });
function weekLabel(start: string, end: string) {
  const a = parseYmd(start);
  const b = parseYmd(end);
  const left = a.getMonth() === b.getMonth() ? `${a.getDate()}` : `${a.getDate()} ${MONTH.format(a)}`;
  return `${left} – ${b.getDate()} ${MONTH.format(b)} ${b.getFullYear()}`;
}

const rowKey = (r: TimesheetRow) => (r.bug_id ? `bug-${r.bug_id}` : `task-${r.task_id}`);

/** Where a row's task or bug opens: inside its project. A task without a project is found by its key. */
const rowLink = (r: TimesheetRow) => {
  if (!r.project_id) return `/issues/${encodeURIComponent(r.task_code)}`;
  return r.bug_id ? `/projects/${r.project_id}?bug=${r.bug_id}` : `/projects/${r.project_id}?task=${r.task_id}`;
};

type LogTarget = { taskId: number; taskCode: string; day: string };

const VIEW_DEFAULTS = { week: '', employee: '' };

/** Tempo-style weekly timesheet: issues × days, Monday first. Click a cell to log work on that day. */
export const TimesheetPage: React.FC = () => {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { config: cfg } = useTimeTrackingSettings();
  const fmt = (m: number) => (m > 0 ? formatJiraDuration(m, cfg) : '');

  // The week and the person are in the address, so Back from a task returns to the same sheet
  const [view, setView] = useAddressState(VIEW_DEFAULTS);
  const thisWeek = ymd(mondayOf(new Date()));
  const asked = /^\d{4}-\d{2}-\d{2}$/.test(view.week) ? new Date(`${view.week}T00:00:00`) : null;
  const weekStart = asked && !Number.isNaN(asked.getTime()) ? ymd(mondayOf(asked)) : thisWeek;
  const employeeId = Number(view.employee) || null;
  const setWeekStart = (week: string) => setView({ week: week === thisWeek ? '' : week });
  const setEmployeeId = (id: number | null) => setView({ employee: id ? String(id) : '' });
  const [logTarget, setLogTarget] = useState<LogTarget | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const query = { week_start: weekStart, employee_id: employeeId };
  const { data: sheet, isLoading, isError, error: loadError } = useQuery<Timesheet, Error>({
    queryKey: ['timesheet', weekStart, employeeId],
    queryFn: () => fetchTimesheet(query),
    placeholderData: (prev) => prev,
  });

  const isOwn = !sheet || sheet.employee_id === user?.emp_id;
  const today = ymd(new Date());
  const workingDayMinutes = Math.round((sheet?.working_hours_per_day ?? 8) * 60);

  const people = useMemo(
    () => (sheet?.people ?? []).map((p) => ({ value: String(p.emp_id), label: p.emp_id === user?.emp_id ? `${p.name} (me)` : p.name })),
    [sheet?.people, user?.emp_id],
  );

  const openCell = (taskId: number, taskCode: string, day: string) => {
    if (!isOwn) return;
    setLogTarget({ taskId, taskCode, day });
  };

  const exportXlsx = async () => {
    setExporting(true);
    setError(null);
    try {
      await downloadSalesFile(timesheetUrl(query, true), { fallbackFilename: `timesheet-${weekStart}.xlsx` });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const days = sheet?.days ?? [];
  const longDays = days.filter((d) => d.is_unusually_long);

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 text-[#172B4D] sm:px-6">
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold leading-8">Timesheet</h1>
          <p className="text-[14px] text-[#5E6C84]">Time logged per task and bug for the week. Click a day to log work on a task.</p>
        </div>
        <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
          <button type="button" className={J_BTN_SUBTLE} onClick={exportXlsx} disabled={exporting || !sheet}>
            <Download className="h-4 w-4" />
            {exporting ? 'Exporting…' : 'Export'}
          </button>
          {isOwn && (
            <button type="button" className={J_BTN_PRIMARY} onClick={() => setPickerOpen(true)}>
              <Plus className="h-4 w-4" />
              Log time
            </button>
          )}
        </div>
      </div>

      {/* Toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center overflow-hidden rounded-[3px] border border-[#DFE1E6] bg-white">
          <button type="button" aria-label="Previous week" className="px-2 py-1.5 hover:bg-[#F4F5F7]" onClick={() => setWeekStart(addDays(weekStart, -7))}>
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[150px] whitespace-nowrap border-x border-[#DFE1E6] px-3 py-1.5 text-center text-[14px] font-medium" aria-live="polite">
            {sheet ? weekLabel(sheet.week_start, sheet.week_end) : weekLabel(weekStart, addDays(weekStart, 6))}
          </span>
          <button type="button" aria-label="Next week" className="px-2 py-1.5 hover:bg-[#F4F5F7]" onClick={() => setWeekStart(addDays(weekStart, 7))}>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <button
          type="button"
          className={J_BTN_SUBTLE}
          disabled={weekStart === ymd(mondayOf(new Date()))}
          onClick={() => setWeekStart(ymd(mondayOf(new Date())))}
        >
          This week
        </button>
        {people.length > 1 && (
          <div className="w-[240px]">
            <SearchSelect
              aria-label="Person"
              value={String(employeeId ?? user?.emp_id ?? '')}
              onChange={(v) => setEmployeeId(!v || Number(v) === user?.emp_id ? null : Number(v))}
              options={people}
              searchPlaceholder="Search people"
            />
          </div>
        )}
        <div className="ml-auto text-[14px] text-[#5E6C84]">
          Week total <span className="ml-1 font-semibold text-[#172B4D]">{formatJiraDuration(sheet?.total_minutes ?? 0, cfg)}</span>
        </div>
      </div>

      {sheet?.scoped_to_managed_projects && (
        <div className="mb-4 flex items-start gap-2 rounded-[3px] bg-[#DEEBFF] px-3 py-2 text-[14px] text-[#0747A6]">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          Only time on projects you manage is shown for {sheet.employee_name}.
        </div>
      )}
      {longDays.length > 0 && (
        <div role="status" className="mb-4 flex items-start gap-2 rounded-[3px] bg-[#FFFAE6] px-3 py-2 text-[14px] text-[#172B4D]">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#FF8B00]" />
          <span>
            More than 16 hours logged on {longDays.map((d) => `${d.weekday} ${parseYmd(d.date).getDate()} ${MONTH.format(parseYmd(d.date))}`).join(', ')}. Please check the work log of these days and
            correct it if a timer was left running.
          </span>
        </div>
      )}
      {(error || isError) && (
        <div className="mb-4 rounded-[3px] bg-[#FFEBE6] px-3 py-2 text-[14px] text-[#BF2600]">{error ?? loadError?.message}</div>
      )}

      {isLoading && !sheet ? (
        <div className="rounded-[3px] border border-[#DFE1E6] p-10 text-center text-[14px] text-[#5E6C84]"><LoadingText>Loading timesheet…</LoadingText></div>
      ) : sheet ? (
        <>
          {/* Desktop grid */}
          <div className="hidden overflow-x-auto rounded-[3px] border border-[#DFE1E6] bg-white md:block">
            <table className="w-full border-collapse text-[14px]">
              <thead>
                <tr className="border-b-2 border-[#DFE1E6] text-[12px] font-semibold text-[#5E6C84]">
                  <th className="sticky left-0 z-10 w-[34%] min-w-[280px] bg-white px-3 py-2 text-left">Issue</th>
                  {days.map((d) => (
                    <th
                      key={d.date}
                      title={d.holiday_name ?? undefined}
                      className={`w-[92px] px-2 py-2 text-center ${d.is_non_working ? 'bg-[#F4F5F7]' : ''} ${d.date === today ? 'text-[#0052CC]' : ''}`}
                    >
                      <div className="uppercase">{d.weekday}</div>
                      <div className={`text-[14px] ${d.date === today ? 'font-bold' : 'font-medium text-[#172B4D]'}`}>{parseYmd(d.date).getDate()}</div>
                      {d.holiday_name && <div className="truncate text-[11px] font-normal text-[#6554C0]">{d.holiday_name}</div>}
                    </th>
                  ))}
                  <th className="w-[96px] px-3 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {sheet.rows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-3 py-10 text-center text-[#5E6C84]">
                      <Timer className="mx-auto mb-2 h-6 w-6 text-[#A5ADBA]" />
                      No time logged this week{isOwn ? '. Use “Log time” to add work.' : '.'}
                    </td>
                  </tr>
                )}
                {sheet.rows.map((r) => (
                  <tr key={rowKey(r)} className="group border-b border-[#EBECF0] hover:bg-[#FAFBFC]">
                    <td className="sticky left-0 z-10 bg-white px-3 py-2 group-hover:bg-[#FAFBFC]">
                      <div className="flex items-baseline gap-2">
                        {r.bug_id && <Bug className="h-3.5 w-3.5 shrink-0 self-center text-[#E5493A]" aria-label="Bug" />}
                        <Link to={rowLink(r)} className="shrink-0 font-medium text-[#0052CC] hover:underline">
                          {r.task_code}
                        </Link>
                        <span className="truncate" title={r.title}>
                          {r.title}
                        </span>
                      </div>
                      {r.project_name && <div className="truncate text-[12px] text-[#5E6C84]">{r.project_name}</div>}
                    </td>
                    {r.minutes.map((m, i) => {
                      const d = days[i];
                      return (
                        <td key={d.date} className={`p-0 text-center ${d.is_non_working ? 'bg-[#F4F5F7]' : ''}`}>
                          {isOwn && r.task_id ? (
                            <button
                              type="button"
                              aria-label={`Log work on ${r.task_code} for ${d.weekday} ${d.date}`}
                              onClick={() => openCell(r.task_id!, r.task_code, d.date)}
                              className="group/cell h-11 w-full px-2 hover:bg-[#DEEBFF] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#4C9AFF]"
                            >
                              {m > 0 ? fmt(m) : <Plus className="mx-auto h-3.5 w-3.5 text-[#0052CC] opacity-0 group-hover/cell:opacity-100" />}
                            </button>
                          ) : (
                            <span className="block px-2 py-3" title={r.bug_id && m > 0 ? 'Time on a bug comes from its timer and work log' : undefined}>{fmt(m)}</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 text-right font-semibold">{fmt(r.total_minutes)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[#DFE1E6] text-[13px] font-semibold">
                  <td className="sticky left-0 z-10 bg-white px-3 py-2 text-[#5E6C84]">Total</td>
                  {days.map((d) => {
                    const short = !d.is_non_working && d.date < today && d.total_minutes < workingDayMinutes;
                    return (
                      <td key={d.date} className={`px-2 py-2 text-center ${d.is_non_working ? 'bg-[#F4F5F7]' : ''}`}>
                        <span
                          className={d.is_unusually_long ? 'rounded-[3px] bg-[#FFF0B3] px-1 text-[#974F0C]' : short ? 'text-[#DE350B]' : d.total_minutes >= workingDayMinutes ? 'text-[#006644]' : ''}
                          title={d.is_unusually_long ? 'More than 16 hours logged. Please check this day.' : short ? `Less than ${formatJiraDuration(workingDayMinutes, cfg)} logged` : undefined}
                        >
                          {fmt(d.total_minutes) || '–'}
                        </span>
                      </td>
                    );
                  })}
                  <td className="px-3 py-2 text-right">{formatJiraDuration(sheet.total_minutes, cfg)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Mobile: day by day */}
          <div className="space-y-3 md:hidden">
            {days.map((d, i) => {
              const rows = sheet.rows.filter((r) => r.minutes[i] > 0);
              return (
                <section key={d.date} className={`rounded-[3px] border border-[#DFE1E6] ${d.is_non_working ? 'bg-[#F4F5F7]' : 'bg-white'}`}>
                  <header className="flex items-center justify-between border-b border-[#EBECF0] px-3 py-2">
                    <div className={`text-[14px] font-semibold ${d.date === today ? 'text-[#0052CC]' : ''}`}>
                      {d.weekday} {parseYmd(d.date).getDate()} {MONTH.format(parseYmd(d.date))}
                      {d.holiday_name && <span className="ml-2 text-[12px] font-normal text-[#6554C0]">{d.holiday_name}</span>}
                    </div>
                    <div className={`text-[14px] font-semibold ${d.is_unusually_long ? 'rounded-[3px] bg-[#FFF0B3] px-1 text-[#974F0C]' : ''}`}>{fmt(d.total_minutes) || '–'}</div>
                  </header>
                  {rows.length === 0 ? (
                    <p className="px-3 py-2 text-[13px] text-[#5E6C84]">No time logged</p>
                  ) : (
                    <ul>
                      {rows.map((r) => (
                        <li key={rowKey(r)}>
                          <button
                            type="button"
                            disabled={!isOwn || !r.task_id}
                            onClick={() => r.task_id && openCell(r.task_id, r.task_code, d.date)}
                            className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-[14px] enabled:hover:bg-[#DEEBFF]"
                          >
                            <span className="min-w-0 truncate">
                              <span className="font-medium text-[#0052CC]">{r.task_code}</span> {r.title}
                            </span>
                            <span className="shrink-0 font-medium">{fmt(r.minutes[i])}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        </>
      ) : null}

      {pickerOpen && (
        <IssuePickerModal
          onClose={() => setPickerOpen(false)}
          onPick={(t) => {
            setPickerOpen(false);
            const fallbackDay = today >= weekStart && today <= addDays(weekStart, 6) ? today : weekStart;
            setLogTarget({ taskId: t.task_id, taskCode: t.task_code, day: fallbackDay });
          }}
        />
      )}

      {logTarget && (
        <LogWorkModal
          taskId={logTarget.taskId}
          taskCode={logTarget.taskCode}
          defaultStartedAt={(() => {
            const d = parseYmd(logTarget.day);
            d.setHours(9, 0, 0, 0);
            return d;
          })()}
          onClose={() => setLogTarget(null)}
          onSaved={() => {
            setLogTarget(null);
            void qc.invalidateQueries({ queryKey: ['timesheet'] });
          }}
        />
      )}
    </div>
  );
};

const IssuePickerModal: React.FC<{
  onClose: () => void;
  onPick: (t: { task_id: number; task_code: string }) => void;
}> = ({ onClose, onPick }) => {
  const { data = [], isLoading } = useQuery({ queryKey: ['timesheet', 'loggable-issues'], queryFn: fetchMyLoggableIssues });
  const [value, setValue] = useState('');
  const options = data.map((t) => ({ value: String(t.task_id), label: `${t.task_code} ${t.title}` }));
  const picked = data.find((t) => String(t.task_id) === value);
  return (
    <JiraModal
      title="Log time"
      size="sm"
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault();
        if (picked) onPick(picked);
      }}
      footer={
        <>
          <button type="button" className={J_BTN_SUBTLE} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={J_BTN_PRIMARY} disabled={!picked}>
            Next
          </button>
        </>
      }
    >
      <JField label="Issue" required hint={isLoading ? 'Loading your issues…' : 'Open issues assigned to you.'}>
        <SearchSelect aria-label="Issue" value={value} onChange={setValue} options={options} placeholder="Select an issue" searchPlaceholder="Search by key or summary" />
      </JField>
    </JiraModal>
  );
};
