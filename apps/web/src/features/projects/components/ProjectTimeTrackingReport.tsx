import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Download } from 'lucide-react';
import { FilterButton } from '@/shared/ui/FilterButton';
import { formatJiraDuration } from '@/shared/utils/duration-format';
import { downloadSalesFile } from '@/features/sales/utils/download';
import { useTimeTrackingSettings } from '@/features/tasks/api/time-tracking-settings.api';
import type { WorkLogCategory } from '@/features/tasks/api/task-work-logs.api';
import { WORK_LOG_CATEGORY_META } from '@/features/tasks/components/LogWorkModal';
import {
  fetchProjectTimeReport,
  projectTimeReportUrl,
  type TimeReportBugRow,
  type TimeReportGroupRow,
  type TimeReportIssueRow,
  type TimeReportQuery,
  type TimeSplit,
} from '@/features/tasks/api/time-reports.api';
import type { SprintItem } from '../types';
import { ProjectReturnsReport } from './ProjectReturnsReport';
import { Spinner } from '@/shared/ui/Loader';

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

type RangeKey = '' | 'this_week' | 'last_week' | 'this_month' | 'last_month' | 'last_30';
const RANGES: Array<{ value: RangeKey; label: string }> = [
  { value: 'this_week', label: 'This week' },
  { value: 'last_week', label: 'Last week' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'last_30', label: 'Last 30 days' },
];

function rangeDates(key: RangeKey): { from: string | null; to: string | null } {
  if (!key) return { from: null, to: null };
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const shift = (d: Date, n: number) => {
    const c = new Date(d);
    c.setDate(c.getDate() + n);
    return c;
  };
  switch (key) {
    case 'this_week':
      return { from: ymd(monday), to: ymd(shift(monday, 6)) };
    case 'last_week':
      return { from: ymd(shift(monday, -7)), to: ymd(shift(monday, -1)) };
    case 'this_month':
      return { from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), to: ymd(new Date(now.getFullYear(), now.getMonth() + 1, 0)) };
    case 'last_month':
      return { from: ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: ymd(new Date(now.getFullYear(), now.getMonth(), 0)) };
    case 'last_30':
      return { from: ymd(shift(now, -29)), to: ymd(now) };
  }
}

const CATEGORIES: WorkLogCategory[] = ['development', 'qa', 'bug_fix'];
const SPLIT_KEY: Record<WorkLogCategory, keyof TimeSplit> = {
  development: 'development_minutes',
  qa: 'qa_minutes',
  bug_fix: 'bug_fix_minutes',
};

interface Props {
  projectId: number;
  sprints: SprintItem[];
  onOpenTask: (taskId: number) => void;
  onOpenBug?: (bugId: number) => void;
}

/** Jira-style time tracking report: original estimate vs time spent, rolled up issue → epic → sprint → project. */
export const ProjectTimeTrackingReport: React.FC<Props> = ({ projectId, sprints, onOpenTask, onOpenBug }) => {
  const { config } = useTimeTrackingSettings();
  const fmt = (m: number | null | undefined) => formatJiraDuration(m ?? 0, config);

  const [range, setRange] = useState<RangeKey>('');
  const [employeeId, setEmployeeId] = useState('');
  const [category, setCategory] = useState<WorkLogCategory | ''>('');
  const [sprintId, setSprintId] = useState('');
  const [view, setView] = useState<'epics' | 'issues' | 'bugs' | 'people' | 'returns'>('epics');
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [people, setPeople] = useState<Array<{ value: string; label: string }>>([]);

  const q: TimeReportQuery = {
    ...rangeDates(range),
    employee_id: employeeId ? Number(employeeId) : null,
    category: category || null,
    sprint_id: sprintId ? Number(sprintId) : null,
  };

  const { data: report, isLoading, isFetching, error } = useQuery({
    queryKey: ['project-time-report', projectId, q],
    queryFn: () => fetchProjectTimeReport(projectId, q),
    placeholderData: (prev) => prev,
  });

  // Keep the person list from a load not filtered by person, so picking one doesn't shrink it.
  useEffect(() => {
    if (report && !employeeId) setPeople(report.by_person.map((p) => ({ value: String(p.employee_id), label: p.name })));
  }, [report, employeeId]);

  const sprintOptions = useMemo(() => sprints.map((s) => ({ value: String(s.sprint_id), label: s.sprint_name })), [sprints]);
  const filtered = !!(range || employeeId || category || sprintId);

  const exportXlsx = async () => {
    setExporting(true);
    setExportError(null);
    try {
      await downloadSalesFile(projectTimeReportUrl(projectId, q, true), { fallbackFilename: 'time-report.xlsx' });
    } catch (e) {
      setExportError((e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const t = report?.totals;

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <FilterButton label="Date" value={range} onChange={(v) => setRange(v as RangeKey)} options={RANGES} />
        <FilterButton label="Person" value={employeeId} onChange={setEmployeeId} options={people} searchPlaceholder="Search people" />
        <FilterButton
          label="Work type"
          value={category}
          onChange={(v) => setCategory(v as WorkLogCategory | '')}
          options={CATEGORIES.map((c) => ({ value: c, label: WORK_LOG_CATEGORY_META[c].label }))}
        />
        <FilterButton label="Sprint" value={sprintId} onChange={setSprintId} options={sprintOptions} searchPlaceholder="Search sprints" />
        {filtered && (
          <button
            type="button"
            className="h-8 px-2 text-[14px] font-medium text-[#0052CC] hover:underline"
            onClick={() => {
              setRange('');
              setEmployeeId('');
              setCategory('');
              setSprintId('');
            }}
          >
            Clear filters
          </button>
        )}
        {isFetching && <Spinner className="h-4 w-4 text-[#5E6C84]" aria-label="Updating" />}
        <button
          type="button"
          onClick={exportXlsx}
          disabled={exporting || !report}
          className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-[#F4F5F7] px-3 text-[14px] font-medium text-[#42526E] hover:bg-[#EBECF0] disabled:opacity-50"
        >
          <Download className="h-4 w-4" />
          {exporting ? 'Exporting…' : 'Export Excel'}
        </button>
      </div>

      {(error || exportError) && (
        <div className="rounded-[3px] border border-[#FFBDAD] bg-[#FFEBE6] px-3 py-2 text-[13px] text-[#BF2600]">
          {exportError ?? (error as Error).message}
        </div>
      )}

      {isLoading && !report ? (
        <div className="flex items-center justify-center py-12 text-[#5E6C84]">
          <Spinner className="mr-2 h-5 w-5" /> Loading report…
        </div>
      ) : report && t ? (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Original estimate" value={fmt(t.estimate_minutes)} />
            <Kpi label={filtered ? 'Time spent (filtered)' : 'Time spent'} value={fmt(t.logged_minutes)} tone="text-[#0052CC]" />
            <Kpi label="Remaining" value={fmt(t.remaining_minutes)} />
            <Kpi
              label="Over estimate"
              value={`${t.over_estimate_issues} of ${t.issues} issues`}
              tone={t.over_estimate_issues ? 'text-[#DE350B]' : 'text-[#006644]'}
            />
          </div>

          {/* Work type split */}
          <div className="rounded-[3px] border border-[#DFE1E6] p-3">
            <div className="mb-2 text-[12px] font-semibold uppercase text-[#5E6C84]">Time spent by work type</div>
            <SplitBar split={t} />
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
              {CATEGORIES.map((c) => (
                <span key={c} className="inline-flex items-center gap-1.5">
                  <span className={`h-2.5 w-2.5 rounded-sm ${WORK_LOG_CATEGORY_META[c].dot}`} />
                  {WORK_LOG_CATEGORY_META[c].label}
                  <span className="font-semibold">{fmt(t[SPLIT_KEY[c]])}</span>
                </span>
              ))}
            </div>
            <p className="mt-2 text-[12px] text-[#5E6C84]">
              {sprintId
                ? 'Bugs are not planned into sprints, so time on them is not part of a sprint’s report.'
                : t.bug_work_minutes > 0
                  ? `Includes ${fmt(t.bug_work_minutes)} on bugs: fixing counts as Rework / bug-fix, testing a fix counts as QA. Estimates are for issues only.`
                  : 'No time on bugs for these filters.'}
            </p>
          </div>

          {/* Top over estimate */}
          {report.top_over_estimate.length > 0 && (
            <div className="rounded-[3px] border border-[#FFBDAD] bg-[#FFFAF9] p-3">
              <div className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-[#BF2600]">
                <AlertTriangle className="h-4 w-4" /> Most over estimate
              </div>
              <ul className="divide-y divide-[#FFEBE6]">
                {report.top_over_estimate.map((i) => (
                  <li key={i.task_id} className="flex items-center justify-between gap-3 py-1.5 text-[14px]">
                    <button type="button" className="min-w-0 truncate text-left hover:underline" onClick={() => onOpenTask(i.task_id)}>
                      <span className="font-medium text-[#0052CC]">{i.task_code}</span> {i.title}
                    </button>
                    <span className="shrink-0 text-[13px] text-[#5E6C84]">
                      {fmt(i.total_logged_minutes)} / {fmt(i.estimate_minutes)}
                      <span className="ml-2 font-semibold text-[#DE350B]">+{fmt(i.over_by_minutes)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Views */}
          <div className="flex gap-4 overflow-x-auto border-b border-[#DFE1E6]" role="tablist">
            {([
              ['epics', 'By epic'],
              ['issues', 'Issues'],
              ['bugs', 'Bugs'],
              ['people', 'People'],
              ['returns', `Returned work${report.returns?.total ? ` (${report.returns.total})` : ''}`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                role="tab"
                aria-selected={view === key}
                type="button"
                onClick={() => setView(key)}
                className={`-mb-px shrink-0 border-b-2 px-1 pb-2 text-[14px] font-medium ${
                  view === key ? 'border-[#0052CC] text-[#0052CC]' : 'border-transparent text-[#42526E] hover:text-[#172B4D]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {view === 'epics' && <GroupTable rows={report.by_epic} groupLabel="Epic" fmt={fmt} />}
          {view === 'issues' && <IssueTable rows={report.issues} fmt={fmt} onOpenTask={onOpenTask} />}
          {view === 'bugs' && <BugTable rows={report.bugs} fmt={fmt} onOpenBug={onOpenBug} />}
          {view === 'returns' && <ProjectReturnsReport returns={report.returns} hasSprint={Boolean(sprintId)} onOpenTask={onOpenTask} onOpenBug={onOpenBug} />}
          {view === 'people' && (
            <div className="space-y-2">
              {report.by_person.length === 0 && <Empty />}
              {report.by_person.map((p) => {
                const max = Math.max(...report.by_person.map((x) => x.logged_minutes), 1);
                return (
                  <div key={p.employee_id} className="grid grid-cols-[160px_1fr_80px] items-center gap-3 text-[14px]">
                    <span className="truncate">{p.name}</span>
                    <div className="flex h-4 overflow-hidden rounded-[2px] bg-[#F4F5F7]" style={{ width: `${(p.logged_minutes / max) * 100}%` }}>
                      {CATEGORIES.map((c) => (
                        <div
                          key={c}
                          className={WORK_LOG_CATEGORY_META[c].dot}
                          style={{ flexGrow: p[SPLIT_KEY[c] as 'development_minutes'] }}
                          title={`${WORK_LOG_CATEGORY_META[c].label}: ${fmt(p[SPLIT_KEY[c] as 'development_minutes'])}`}
                        />
                      ))}
                    </div>
                    <span className="text-right font-semibold">{fmt(p.logged_minutes)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
};

const Kpi: React.FC<{ label: string; value: string; tone?: string }> = ({ label, value, tone = 'text-[#172B4D]' }) => (
  <div className="rounded-[3px] border border-[#DFE1E6] px-3 py-2.5">
    <p className="text-[12px] font-semibold text-[#5E6C84]">{label}</p>
    <p className={`mt-0.5 text-[18px] font-semibold ${tone}`}>{value}</p>
  </div>
);

const Empty = () => <div className="py-8 text-center text-[14px] text-[#5E6C84]">No time logged for these filters.</div>;

const SplitBar: React.FC<{ split: TimeSplit }> = ({ split }) => {
  const total = split.development_minutes + split.qa_minutes + split.bug_fix_minutes;
  if (!total) return <div className="h-2.5 rounded-full bg-[#EBECF0]" />;
  return (
    <div className="flex h-2.5 overflow-hidden rounded-full bg-[#EBECF0]">
      {CATEGORIES.map((c) => (
        <div key={c} className={WORK_LOG_CATEGORY_META[c].dot} style={{ width: `${(split[SPLIT_KEY[c]] / total) * 100}%` }} />
      ))}
    </div>
  );
};

/** Jira time-tracking bar: blue = spent, grey = remaining, orange = over the original estimate. */
const ProgressBar: React.FC<{ estimate: number; logged: number; remaining: number }> = ({ estimate, logged, remaining }) => {
  const scale = Math.max(estimate, logged + remaining, 1);
  const withinEstimate = estimate > 0 ? Math.min(logged, estimate) : logged;
  const over = estimate > 0 ? Math.max(0, logged - estimate) : 0;
  return (
    <div className="flex h-1.5 w-full min-w-[80px] overflow-hidden rounded-full bg-[#EBECF0]">
      <div className="bg-[#0052CC]" style={{ width: `${(withinEstimate / scale) * 100}%` }} />
      <div className="bg-[#FF991F]" style={{ width: `${(over / scale) * 100}%` }} />
    </div>
  );
};

const TH = 'px-3 py-2 text-left text-[12px] font-semibold text-[#5E6C84]';
const TD = 'whitespace-nowrap px-3 py-2';

const GroupTable: React.FC<{ rows: TimeReportGroupRow[]; groupLabel: string; fmt: (m: number) => string }> = ({ rows, groupLabel, fmt }) =>
  rows.length === 0 ? (
    <Empty />
  ) : (
    <div className="overflow-x-auto rounded-[3px] border border-[#DFE1E6]">
      <table className="w-full text-[14px]">
        <thead className="border-b-2 border-[#DFE1E6]">
          <tr>
            <th className={TH}>{groupLabel}</th>
            <th className={`${TH} text-right`}>Issues</th>
            <th className={`${TH} text-right`}>Estimate</th>
            <th className={`${TH} text-right`}>Spent</th>
            <th className={`${TH} text-right`}>Remaining</th>
            <th className={`${TH} w-[160px]`}>Progress</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id ?? 'none'} className="border-b border-[#EBECF0] last:border-0">
              <td className={TD}>
                {r.id === null ? (
                  <span className="text-[#5E6C84]">No epic</span>
                ) : (
                  <span
                    className="rounded-[3px] px-1.5 py-0.5 text-[12px] font-semibold uppercase"
                    style={{ background: r.color ? `${r.color}33` : '#EAE6FF', color: r.color ?? '#403294' }}
                  >
                    {r.name}
                  </span>
                )}
              </td>
              <td className={`${TD} text-right`}>{r.issues}</td>
              <td className={`${TD} text-right`}>{fmt(r.estimate_minutes)}</td>
              <td className={`${TD} text-right font-semibold`}>{fmt(r.logged_minutes)}</td>
              <td className={`${TD} text-right`}>{fmt(r.remaining_minutes)}</td>
              <td className={TD}>
                <ProgressBar estimate={r.estimate_minutes} logged={r.logged_minutes} remaining={r.remaining_minutes} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

const BugTable: React.FC<{ rows: TimeReportBugRow[]; fmt: (m: number) => string; onOpenBug?: (id: number) => void }> = ({ rows, fmt, onOpenBug }) =>
  rows.length === 0 ? (
    <Empty />
  ) : (
    <div className="overflow-x-auto rounded-[3px] border border-[#DFE1E6]">
      <table className="w-full text-[14px]">
        <thead className="border-b-2 border-[#DFE1E6]">
          <tr>
            <th className={TH}>Bug</th>
            <th className={`${TH} text-right`}>Fixing</th>
            <th className={`${TH} text-right`}>Of which rework</th>
            <th className={`${TH} text-right`}>QA</th>
            <th className={`${TH} text-right`}>Total</th>
            <th className={`${TH} text-right`}>Times returned</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.bug_id} className="border-b border-[#EBECF0] last:border-0 hover:bg-[#FAFBFC]">
              <td className={`${TD} max-w-[360px] whitespace-normal`}>
                <button type="button" disabled={!onOpenBug} className="block max-w-full truncate text-left enabled:hover:underline" onClick={() => onOpenBug?.(r.bug_id)} title={r.title}>
                  <span className="font-medium text-[#0052CC]">{r.bug_code}</span> {r.title}
                </button>
              </td>
              <td className={`${TD} text-right`}>{fmt(r.fix_minutes)}</td>
              <td className={`${TD} text-right`}>{fmt(r.rework_minutes)}</td>
              <td className={`${TD} text-right`}>{fmt(r.qa_minutes)}</td>
              <td className={`${TD} text-right font-semibold`}>{fmt(r.logged_minutes)}</td>
              <td className={`${TD} text-right`}>{r.rework_count || '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

const IssueTable: React.FC<{ rows: TimeReportIssueRow[]; fmt: (m: number) => string; onOpenTask: (id: number) => void }> = ({
  rows,
  fmt,
  onOpenTask,
}) =>
  rows.length === 0 ? (
    <Empty />
  ) : (
    <div className="overflow-x-auto rounded-[3px] border border-[#DFE1E6]">
      <table className="w-full text-[14px]">
        <thead className="border-b-2 border-[#DFE1E6]">
          <tr>
            <th className={TH}>Issue</th>
            <th className={TH}>Sprint</th>
            <th className={`${TH} text-right`}>Estimate</th>
            <th className={`${TH} text-right`}>Spent</th>
            <th className={`${TH} text-right`}>Remaining</th>
            <th className={`${TH} w-[140px]`}>Progress</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.task_id} className="border-b border-[#EBECF0] last:border-0 hover:bg-[#FAFBFC]">
              <td className={`${TD} max-w-[360px] whitespace-normal`}>
                <button type="button" className="block max-w-full truncate text-left hover:underline" onClick={() => onOpenTask(r.task_id)} title={r.title}>
                  <span className="font-medium text-[#0052CC]">{r.task_code}</span> {r.title}
                </button>
              </td>
              <td className={`${TD} text-[13px] text-[#5E6C84]`}>{r.sprint_name ?? 'Backlog'}</td>
              <td className={`${TD} text-right`}>{r.estimate_minutes ? fmt(r.estimate_minutes) : '–'}</td>
              <td className={`${TD} text-right font-semibold ${r.over_by_minutes > 0 ? 'text-[#DE350B]' : ''}`}>{fmt(r.logged_minutes)}</td>
              <td className={`${TD} text-right`}>{fmt(r.remaining_minutes)}</td>
              <td className={TD}>
                <ProgressBar estimate={r.estimate_minutes} logged={r.total_logged_minutes} remaining={r.remaining_minutes} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
