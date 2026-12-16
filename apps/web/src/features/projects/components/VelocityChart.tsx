import React, { useMemo, useState } from 'react';
import type { VelocityReportResult } from '../types';
import { computeChartYScale } from '../utils/sprint-reports';

interface VelocityChartProps {
  data: VelocityReportResult;
}

export const VelocityChart: React.FC<VelocityChartProps> = ({ data }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const { sprints, average_velocity_points: avg } = data;

  const width = 760;
  const height = 280;
  const padL = 48;
  const padR = 20;
  const padT = 22;
  const padB = 46;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const { maxY, ticks } = useMemo(
    () =>
      computeChartYScale(
        sprints.flatMap((s) => [s.committed_points, s.completed_points, avg]),
      ),
    [sprints, avg],
  );

  if (sprints.length === 0) {
    return (
      <div className="rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] px-4 py-12 text-center text-[13px] text-[#5E6C84]">
        Complete at least one sprint to see team velocity across sprints.
      </div>
    );
  }

  const yFor = (val: number) => padT + plotH - (val / maxY) * plotH;
  const slotW = plotW / sprints.length;
  const barW = Math.min(28, Math.max(12, slotW * 0.28));
  const avgY = yFor(avg);
  const hovered = hoverIdx !== null ? sprints[hoverIdx] : null;

  return (
    <div className="rounded-[3px] border border-[#DFE1E6] bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-4 text-[12px] text-[#42526E]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-[2px] bg-[#C1C7D0]" />
            Committed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-[2px] bg-[#00875A]" />
            Completed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-[#0052CC]" />
            Average ({Number.isInteger(avg) ? avg : avg.toFixed(1)} SP)
          </span>
        </div>
        {hovered && (
          <div className="rounded-[3px] bg-[#F4F5F7] px-2.5 py-1 text-[12px] text-[#172B4D]">
            <span className="font-semibold">{hovered.sprint_name}</span>
            {' · '}Committed:{' '}
            <span className="font-semibold">{hovered.committed_points} SP</span> ({hovered.committed_count})
            {' · '}Completed:{' '}
            <span className="font-semibold text-[#006644]">{hovered.completed_points} SP</span> ({hovered.completed_count})
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full min-w-[520px] select-none"
          role="img"
          aria-label="Sprint velocity chart"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {ticks.map((t) => {
            const y = yFor(t);
            return (
              <g key={`vy-${t}`}>
                <line x1={padL} x2={padL + plotW} y1={y} y2={y} stroke="#EBECF0" strokeWidth={1} />
                <text x={padL - 8} y={y + 4} textAnchor="end" fontSize={11} fill="#5E6C84">
                  {t}
                </text>
              </g>
            );
          })}

          <line x1={padL} x2={padL} y1={padT} y2={padT + plotH} stroke="#DFE1E6" strokeWidth={1.2} />
          <line x1={padL} x2={padL + plotW} y1={padT + plotH} y2={padT + plotH} stroke="#DFE1E6" strokeWidth={1.2} />

          {sprints.map((s, i) => {
            const cx = padL + slotW * (i + 0.5);
            const committedH = (s.committed_points / maxY) * plotH;
            const completedH = (s.completed_points / maxY) * plotH;
            const isHover = hoverIdx === i;
            return (
              <g key={s.sprint_id} onMouseEnter={() => setHoverIdx(i)}>
                {isHover && (
                  <rect
                    x={padL + slotW * i + 4}
                    y={padT}
                    width={Math.max(20, slotW - 8)}
                    height={plotH}
                    fill="#F4F5F7"
                    rx={3}
                  />
                )}
                <rect
                  x={cx - barW - 2}
                  y={padT + plotH - committedH}
                  width={barW}
                  height={Math.max(1, committedH)}
                  fill="#C1C7D0"
                  rx={2}
                />
                <rect
                  x={cx + 2}
                  y={padT + plotH - completedH}
                  width={barW}
                  height={Math.max(1, completedH)}
                  fill="#00875A"
                  rx={2}
                />
                <text
                  x={cx}
                  y={padT + plotH + 18}
                  textAnchor="middle"
                  fontSize={11}
                  fill="#42526E"
                  fontWeight={isHover ? 600 : 400}
                >
                  {s.sprint_name.length > 14 ? `${s.sprint_name.slice(0, 12)}…` : s.sprint_name}
                </text>
              </g>
            );
          })}

          {avg > 0 && (
            <line
              x1={padL}
              x2={padL + plotW}
              y1={avgY}
              y2={avgY}
              stroke="#0052CC"
              strokeWidth={1.75}
              strokeDasharray="6 4"
            />
          )}
        </svg>
      </div>
    </div>
  );
};
