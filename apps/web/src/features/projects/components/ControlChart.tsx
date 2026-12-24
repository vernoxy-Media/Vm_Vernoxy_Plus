import React, { useMemo, useState } from 'react';
import { computeChartYScale } from '../utils/sprint-reports';
import { formatShortDay, type ControlChartReportResult } from '../utils/extra-reports';

interface ControlChartProps {
  data: ControlChartReportResult;
  onOpenTask: (taskId: number) => void;
}

export const ControlChart: React.FC<ControlChartProps> = ({ data, onOpenTask }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const { issues, median_days: median, average_days: avg } = data;

  const width = 760;
  const height = 290;
  const padL = 48;
  const padR = 20;
  const padT = 22;
  const padB = 42;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const { maxY, ticks } = useMemo(
    () =>
      computeChartYScale([
        ...issues.flatMap((i) => [i.cycle_days, i.rolling_avg_days]),
        median ?? 0,
      ]),
    [issues, median],
  );

  if (issues.length === 0) {
    return (
      <div className="rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] px-4 py-12 text-center text-[13px] text-[#5E6C84]">
        No completed issues with cycle time data in the selected date range.
      </div>
    );
  }

  const startMs = Date.parse(`${data.from}T00:00:00Z`);
  const endMs = Date.parse(`${data.to}T00:00:00Z`);
  const spanMs = Math.max(86_400_000, endMs - startMs);

  const xForDate = (isoDate: string) => {
    const ms = Date.parse(`${isoDate}T00:00:00Z`);
    const ratio = Math.max(0, Math.min(1, (ms - startMs) / spanMs));
    return padL + ratio * plotW;
  };
  const yFor = (val: number) => padT + plotH - (val / maxY) * plotH;

  const rollingPath = issues
    .map(
      (pt, i) =>
        `${i === 0 ? 'M' : 'L'} ${xForDate(pt.completed_date).toFixed(1)} ${yFor(pt.rolling_avg_days).toFixed(1)}`,
    )
    .join(' ');

  const hovered = hoverIdx !== null ? issues[hoverIdx] : null;

  return (
    <div className="rounded-[3px] border border-[#DFE1E6] bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-4 text-[12px] text-[#42526E]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#0052CC]" />
            Completed issue ({issues.length})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-[#FF8B00]" />
            Rolling average ({data.rolling_window}-issue)
          </span>
          {median !== null && (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-[#00875A]" />
              Median ({median}d)
            </span>
          )}
          {avg !== null && (
            <span className="text-[11px] text-[#7A869A]">Mean: {avg}d</span>
          )}
        </div>
        {hovered && (
          <div className="rounded-[3px] bg-[#F4F5F7] px-2.5 py-1 text-[12px] text-[#172B4D]">
            <span className="font-mono font-semibold text-[#0052CC]">{hovered.task_code}</span>{' '}
            <span className="font-medium">{hovered.title}</span>
            {' · '}
            <span className="font-semibold">{hovered.cycle_days}d</span> ({formatShortDay(hovered.completed_date)})
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full min-w-[540px] select-none"
          role="img"
          aria-label="Control Chart"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {ticks.map((t) => {
            const y = yFor(t);
            return (
              <g key={`ctrl-y-${t}`}>
                <line x1={padL} x2={padL + plotW} y1={y} y2={y} stroke="#EBECF0" strokeWidth={1} />
                <text x={padL - 8} y={y + 4} textAnchor="end" fontSize={11} fill="#5E6C84">
                  {t}d
                </text>
              </g>
            );
          })}

          <line x1={padL} x2={padL} y1={padT} y2={padT + plotH} stroke="#DFE1E6" strokeWidth={1.2} />
          <line x1={padL} x2={padL + plotW} y1={padT + plotH} y2={padT + plotH} stroke="#DFE1E6" strokeWidth={1.2} />

          {median !== null && (
            <line
              x1={padL}
              x2={padL + plotW}
              y1={yFor(median)}
              y2={yFor(median)}
              stroke="#00875A"
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
          )}

          <path d={rollingPath} fill="none" stroke="#FF8B00" strokeWidth={2} strokeLinejoin="round" />

          {issues.map((pt, i) => {
            const cx = xForDate(pt.completed_date);
            const cy = yFor(pt.cycle_days);
            const isActive = hoverIdx === i;
            return (
              <circle
                key={pt.task_id}
                cx={cx}
                cy={cy}
                r={isActive ? 6.5 : 4.5}
                fill={isActive ? '#0747A6' : '#0052CC'}
                stroke="#FFFFFF"
                strokeWidth={1.5}
                className="cursor-pointer"
                onMouseEnter={() => setHoverIdx(i)}
                onClick={() => onOpenTask(pt.task_id)}
              />
            );
          })}

          {[1, 2, 3].map((q) => {
            const t0 = Date.parse(data.from);
            const t1 = Date.parse(data.to);
            const iso = new Date(t0 + ((t1 - t0) * q) / 4).toISOString().slice(0, 10);
            return (
              <text key={q} x={xForDate(iso)} y={padT + plotH + 18} textAnchor="middle" fontSize={11} fill="#5E6C84">
                {formatShortDay(iso)}
              </text>
            );
          })}
          <text x={padL} y={padT + plotH + 18} textAnchor="start" fontSize={11} fill="#5E6C84">
            {formatShortDay(data.from)}
          </text>
          <text x={padL + plotW} y={padT + plotH + 18} textAnchor="end" fontSize={11} fill="#5E6C84">
            {formatShortDay(data.to)}
          </text>
        </svg>
      </div>
    </div>
  );
};
