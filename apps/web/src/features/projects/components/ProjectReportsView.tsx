import React, { useEffect, useMemo, useState } from 'react';
import { BarChart2, Clock, Info, Loader2, TrendingDown } from 'lucide-react';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { parseApiError } from '@/shared/utils/api-error';
import { fetchSprintReport, fetchVelocityReport } from '../api/projects.api';
import type {
  SprintItem,
  SprintReportMetric,
  SprintReportResult,
  VelocityReportResult,
} from '../types';
import { pickDefaultReportSprint } from '../utils/sprint-reports';
import { BurndownChart } from './BurndownChart';
import { SprintReportTable } from './SprintReportTable';
import { VelocityChart } from './VelocityChart';
import { ProjectTimeTrackingReport } from './ProjectTimeTrackingReport';

interface ProjectReportsViewProps {
  projectId: number;
  sprints: SprintItem[];
  onOpenTask: (taskId: number) => void;
}

export const ProjectReportsView: React.FC<ProjectReportsViewProps> = ({
  projectId,
  sprints,
  onOpenTask,
}) => {
  const [subReport, setSubReport] = useState<'sprint' | 'velocity' | 'time'>('sprint');
  const [selectedSprintId, setSelectedSprintId] = useState<string>(() => {
    const def = pickDefaultReportSprint(sprints);
    return def ? String(def.sprint_id) : '';
  });
  const [metric, setMetric] = useState<SprintReportMetric>('points');

  const [sprintReport, setSprintReport] = useState<SprintReportResult | null>(null);
  const [velocityReport, setVelocityReport] = useState<VelocityReportResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
  }, [projectId, subReport, selectedSprintId, metric]);

  const sprintOptions = useMemo(
    () =>
      sprints.map((s) => ({
        value: String(s.sprint_id),
        label: `${s.sprint_name} (${s.status === 'active' ? 'Active' : s.status === 'completed' ? 'Completed' : 'Planned'})`,
      })),
    [sprints],
  );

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
          <div className="w-full max-w-xs">
            <SearchSelect
              aria-label="Select sprint"
              value={selectedSprintId}
              onChange={(val) => setSelectedSprintId(String(val))}
              options={sprintOptions}
              placeholder="Select a sprint..."
            />
          </div>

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

      {error && (
        <div className="rounded-[3px] border border-[#FFBDAD] bg-[#FFEBE6] px-3 py-2 text-[13px] text-[#BF2600]">
          {error}
        </div>
      )}

      {subReport === 'time' ? (
        <ProjectTimeTrackingReport projectId={projectId} sprints={sprints} onOpenTask={onOpenTask} />
      ) : loading ? (
        <div className="flex items-center justify-center py-12 text-[#5E6C84]">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading report…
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
