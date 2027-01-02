import React, { useEffect, useMemo, useState } from 'react';
import { Activity, BarChart2, Clock, GitCommitHorizontal, Info, Layers, TrendingDown } from 'lucide-react';
import { customFetch } from '@vernoxy-pulse/api-client';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { parseApiError } from '@/shared/utils/api-error';
import { fetchSprintReport, fetchVelocityReport } from '../api/projects.api';
import {
  fetchCfdReport,
  fetchControlChartReport,
  fetchCreatedVsResolvedReport,
} from '../api/extra-reports.api';
import type {
  SprintItem,
  SprintReportMetric,
  SprintReportResult,
  VelocityReportResult,
} from '../types';
import {
  defaultReportRangeIst,
  type CfdReportResult,
  type ControlChartReportResult,
  type CreatedVsResolvedReportResult,
} from '../utils/extra-reports';
import { pickDefaultReportSprint } from '../utils/sprint-reports';
import { BurndownChart } from './BurndownChart';
import { SprintReportTable } from './SprintReportTable';
import { VelocityChart } from './VelocityChart';
import { CfdChart } from './CfdChart';
import { CreatedVsResolvedChart } from './CreatedVsResolvedChart';
import { ControlChart } from './ControlChart';
import { ProjectTimeTrackingReport } from './ProjectTimeTrackingReport';
import { SprintPicker } from './SprintPicker';
import { Spinner } from '@/shared/ui/Loader';

interface ProjectReportsViewProps {
  projectId: number;
  sprints: SprintItem[];
  onOpenTask: (taskId: number) => void;
  onOpenBug?: (bugId: number) => void;
}

export const ProjectReportsView: React.FC<ProjectReportsViewProps> = ({
  projectId,
  sprints,
  onOpenTask,
  onOpenBug,
}) => {
  const [subReport, setSubReport] = useState<'sprint' | 'velocity' | 'cfd' | 'created_resolved' | 'control' | 'time'>('sprint');
  const [selectedSprintId, setSelectedSprintId] = useState<string>(() => {
    const def = pickDefaultReportSprint(sprints);
    return def ? String(def.sprint_id) : '';
  });
  const [metric, setMetric] = useState<SprintReportMetric>('points');

  const initRange = useMemo(() => defaultReportRangeIst(30), []);
  const [dateFrom, setDateFrom] = useState(initRange.from);
  const [dateTo, setDateTo] = useState(initRange.to);
  const [filterSprintId, setFilterSprintId] = useState<string>('');
  const [filterEpicId, setFilterEpicId] = useState<string>('');
  const [cumulative, setCumulative] = useState(true);
  const [epics, setEpics] = useState<Array<{ epic_id: number; epic_key: string; name: string }>>([]);

  const [sprintReport, setSprintReport] = useState<SprintReportResult | null>(null);
  const [velocityReport, setVelocityReport] = useState<VelocityReportResult | null>(null);
  const [cfdReport, setCfdReport] = useState<CfdReportResult | null>(null);
  const [cvrReport, setCvrReport] = useState<CreatedVsResolvedReportResult | null>(null);
  const [controlReport, setControlReport] = useState<ControlChartReportResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    customFetch<any>(`/api/v1/projects/${projectId}/epics`)
      .then((res) => (res && typeof res === 'object' && 'data' in res ? (res as any).data : res))
      .then((rows) => setEpics(Array.isArray(rows) ? rows : []))
      .catch(() => setEpics([]));
  }, [projectId]);

  useEffect(() => {
    if (!selectedSprintId || !sprints.some((s) => String(s.sprint_id) === selectedSprintId)) {
      const def = pickDefaultReportSprint(sprints);
      setSelectedSprintId(def ? String(def.sprint_id) : '');
    }
  }, [sprints, selectedSprintId]);

  useEffect(() => {
    if (subReport === 'time') return;
    if (subReport === 'sprint') {
      if (!selectedSprintId) {
        setSprintReport(null);
        return;
      }
      let cancelled = false;
      setLoading(true);
      setError(null);
      fetchSprintReport(projectId, Number(selectedSprintId), metric)
        .then((res) => {
          if (!cancelled) setSprintReport(res);
        })
        .catch((err) => {
          if (!cancelled) setError(parseApiError(err, 'Failed to load sprint report').message);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }

    if (subReport === 'cfd' || subReport === 'created_resolved' || subReport === 'control') {
      let cancelled = false;
      setLoading(true);
      setError(null);
      const q = {
        from: dateFrom,
        to: dateTo,
        sprintId: filterSprintId ? Number(filterSprintId) : undefined,
        epicId: filterEpicId ? Number(filterEpicId) : undefined,
      };
      const req =
        subReport === 'cfd'
          ? fetchCfdReport(projectId, q).then((res) => { if (!cancelled) setCfdReport(res); })
          : subReport === 'created_resolved'
            ? fetchCreatedVsResolvedReport(projectId, q).then((res) => { if (!cancelled) setCvrReport(res); })
            : fetchControlChartReport(projectId, q).then((res) => { if (!cancelled) setControlReport(res); });
      req
        .catch((err) => {
          if (!cancelled) setError(parseApiError(err, 'Failed to load report').message);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchVelocityReport(projectId)
      .then((res) => {
        if (!cancelled) setVelocityReport(res);
      })
      .catch((err) => {
        if (!cancelled) setError(parseApiError(err, 'Failed to load velocity chart').message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, subReport, selectedSprintId, metric, dateFrom, dateTo, filterSprintId, filterEpicId]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DFE1E6] pb-3">
        <div>
          <h3 className="text-[18px] font-semibold text-[#172B4D]">Reports</h3>
          <p className="text-[12px] text-[#5E6C84]">
            Burndown, sprint completion, team velocity and time tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[3px] border border-[#DFE1E6] bg-[#F4F5F7] p-0.5">
            <button
              type="button"
              onClick={() => setSubReport('sprint')}
              className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[2px] px-2.5 text-[13px] font-medium transition ${
                subReport === 'sprint'
                  ? 'bg-white text-[color:var(--ac-main,#0052CC)] shadow-xs'
                  : 'text-[#42526E] hover:text-[#172B4D]'
              }`}
            >
              <TrendingDown className="h-3.5 w-3.5" />
              Burndown &amp; Sprint Report
            </button>
            <button
              type="button"
              onClick={() => setSubReport('velocity')}
              className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[2px] px-2.5 text-[13px] font-medium transition ${
                subReport === 'velocity'
                  ? 'bg-white text-[color:var(--ac-main,#0052CC)] shadow-xs'
                  : 'text-[#42526E] hover:text-[#172B4D]'
              }`}
            >
              <BarChart2 className="h-3.5 w-3.5" />
              Velocity Chart
            </button>
            <button
              type="button"
              onClick={() => setSubReport('cfd')}
              className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[2px] px-2.5 text-[13px] font-medium transition ${
                subReport === 'cfd'
                  ? 'bg-white text-[color:var(--ac-main,#0052CC)] shadow-xs'
                  : 'text-[#42526E] hover:text-[#172B4D]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Cumulative Flow
            </button>
            <button
              type="button"
              onClick={() => setSubReport('created_resolved')}
              className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[2px] px-2.5 text-[13px] font-medium transition ${
                subReport === 'created_resolved'
                  ? 'bg-white text-[color:var(--ac-main,#0052CC)] shadow-xs'
                  : 'text-[#42526E] hover:text-[#172B4D]'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              Created vs Resolved
            </button>
            <button
              type="button"
              onClick={() => setSubReport('control')}
              className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[2px] px-2.5 text-[13px] font-medium transition ${
                subReport === 'control'
                  ? 'bg-white text-[color:var(--ac-main,#0052CC)] shadow-xs'
                  : 'text-[#42526E] hover:text-[#172B4D]'
              }`}
            >
              <GitCommitHorizontal className="h-3.5 w-3.5" />
              Control Chart
            </button>
            <button
              type="button"
              onClick={() => setSubReport('time')}
              className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[2px] px-2.5 text-[13px] font-medium transition ${
                subReport === 'time'
                  ? 'bg-white text-[color:var(--ac-main,#0052CC)] shadow-xs'
                  : 'text-[#42526E] hover:text-[#172B4D]'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              Time Tracking
            </button>
          </div>
        </div>
      </div>

      {subReport === 'sprint' && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SprintPicker sprints={sprints} value={selectedSprintId} onChange={setSelectedSprintId} aria-label="Select sprint" />

          <div className="inline-flex rounded-[3px] border border-[#DFE1E6] bg-white p-0.5 text-[12px]">
            {([
              ['points', 'Story Points'],
              ['count', 'Issue Count'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setMetric(key)}
                className={`cursor-pointer rounded-[2px] px-2.5 py-1 font-medium transition ${
                  metric === key
                    ? 'bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-main,#0052CC)]'
                    : 'text-[#42526E] hover:bg-[#F4F5F7]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {(subReport === 'cfd' || subReport === 'created_resolved' || subReport === 'control') && (
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-[12px] text-[#42526E]">
            <span>From</span>
            <input
              type="date"
              aria-label="Report start date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-8 rounded-[3px] border border-[#DFE1E6] bg-white px-2 text-[12px] text-[#172B4D]"
            />
            <span>To</span>
            <input
              type="date"
              aria-label="Report end date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-8 rounded-[3px] border border-[#DFE1E6] bg-white px-2 text-[12px] text-[#172B4D]"
            />
          </div>
          <div className="w-44">
            <SearchSelect
              buttonClassName="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D] hover:bg-[#EBECF0]"
              aria-label="Filter by sprint"
              value={filterSprintId}
              onChange={setFilterSprintId}
              options={[
                { value: '', label: 'All sprints' },
                ...sprints.map((s) => ({ value: String(s.sprint_id), label: s.sprint_name })),
              ]}
              placeholder="All sprints"
            />
          </div>
          <div className="w-44">
            <SearchSelect
              buttonClassName="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D] hover:bg-[#EBECF0]"
              aria-label="Filter by epic"
              value={filterEpicId}
              onChange={setFilterEpicId}
              options={[
                { value: '', label: 'All epics' },
                ...epics.map((ep) => ({ value: String(ep.epic_id), label: `${ep.epic_key} ${ep.name}` })),
              ]}
              placeholder="All epics"
            />
          </div>
          {subReport === 'created_resolved' && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] border border-[#DFE1E6] bg-white px-2.5 py-1.5 text-[12px] text-[#172B4D]">
              <input
                type="checkbox"
                checked={cumulative}
                onChange={(e) => setCumulative(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#0052CC]"
              />
              Cumulative
            </label>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-[3px] border border-[#FFBDAD] bg-[#FFEBE6] px-3 py-2 text-[13px] text-[#BF2600]">
          {error}
        </div>
      )}

      {subReport === 'time' ? (
        <ProjectTimeTrackingReport projectId={projectId} sprints={sprints} onOpenTask={onOpenTask} onOpenBug={onOpenBug} />
      ) : loading ? (
        <div className="flex items-center justify-center py-12 text-[#5E6C84]">
          <Spinner className="mr-2 h-5 w-5" /> Loading report…
        </div>
      ) : subReport === 'sprint' ? (
        sprints.length === 0 ? (
          <div className="rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] px-4 py-12 text-center text-[13px] text-[#5E6C84]">
            Create and start a sprint to view burndown and sprint completion reports.
          </div>
        ) : sprintReport ? (
          <div className="space-y-4">
            {!sprintReport.has_historical_events && (
              <div className="flex items-start gap-2 rounded-[3px] border border-[#B3D4FF] bg-[#DEEBFF]/50 px-3 py-2.5 text-[13px] text-[#0747A6]">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {sprintReport.sprint.status === 'planned'
                    ? 'This sprint has not been started yet. Start the sprint to capture a baseline commitment and track daily burndown.'
                    : 'Historical daily scope events were not recorded for this legacy sprint. Showing current issue totals only.'}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-[3px] border border-[#DFE1E6] bg-white px-3 py-2.5">
                <p className="text-[11px] font-bold uppercase text-[#5E6C84]">Committed</p>
                <p className="mt-0.5 text-[18px] font-semibold text-[#172B4D]">
                  {sprintReport.summary.committed_points} SP
                </p>
                <p className="text-[12px] text-[#5E6C84]">{sprintReport.summary.committed_count} issues</p>
              </div>
              <div className="rounded-[3px] border border-[#DFE1E6] bg-white px-3 py-2.5">
                <p className="text-[11px] font-bold uppercase text-[#5E6C84]">Completed</p>
                <p className="mt-0.5 text-[18px] font-semibold text-[#006644]">
                  {sprintReport.summary.completed_points} SP
                </p>
                <p className="text-[12px] text-[#5E6C84]">
                  {sprintReport.summary.completed_count} issues ({sprintReport.summary.completion_pct}%)
                </p>
              </div>
              <div className="rounded-[3px] border border-[#DFE1E6] bg-white px-3 py-2.5">
                <p className="text-[11px] font-bold uppercase text-[#5E6C84]">Not Completed</p>
                <p className="mt-0.5 text-[18px] font-semibold text-[#0052CC]">
                  {sprintReport.summary.not_completed_points} SP
                </p>
                <p className="text-[12px] text-[#5E6C84]">{sprintReport.summary.not_completed_count} issues</p>
              </div>
              <div className="rounded-[3px] border border-[#DFE1E6] bg-white px-3 py-2.5">
                <p className="text-[11px] font-bold uppercase text-[#5E6C84]">Removed / Added</p>
                <p className="mt-0.5 text-[18px] font-semibold text-[#974F0C]">
                  -{sprintReport.summary.removed_points} / +{sprintReport.summary.added_points} SP
                </p>
                <p className="text-[12px] text-[#5E6C84]">
                  -{sprintReport.summary.removed_count} / +{sprintReport.summary.added_count} issues
                </p>
              </div>
            </div>

            {sprintReport.has_historical_events && (
              <BurndownChart points={sprintReport.burndown} metric={sprintReport.metric} />
            )}

            <SprintReportTable buckets={sprintReport.buckets} onOpenTask={onOpenTask} />
          </div>
        ) : null
      ) : subReport === 'cfd' ? (
        cfdReport ? <CfdChart data={cfdReport} /> : null
      ) : subReport === 'created_resolved' ? (
        cvrReport ? <CreatedVsResolvedChart data={cvrReport} cumulative={cumulative} /> : null
      ) : subReport === 'control' ? (
        controlReport ? <ControlChart data={controlReport} onOpenTask={onOpenTask} /> : null
      ) : velocityReport ? (
        <div className="space-y-3">
          {velocityReport.has_partial_history && (
            <div className="flex items-start gap-2 rounded-[3px] border border-[#B3D4FF] bg-[#DEEBFF]/50 px-3 py-2.5 text-[13px] text-[#0747A6]">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Some earlier sprints were completed before historical tracking and use current issue totals for comparison.
              </span>
            </div>
          )}
          <VelocityChart data={velocityReport} />
        </div>
      ) : null}
    </div>
  );
};
