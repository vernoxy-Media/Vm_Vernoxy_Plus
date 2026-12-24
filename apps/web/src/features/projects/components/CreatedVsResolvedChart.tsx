import React, { useMemo, useState } from 'react';
import { computeChartYScale } from '../utils/sprint-reports';
import { formatShortDay, type CreatedVsResolvedReportResult } from '../utils/extra-reports';

interface CreatedVsResolvedChartProps {
  data: CreatedVsResolvedReportResult;
  cumulative: boolean;
}

export const CreatedVsResolvedChart: React.FC<CreatedVsResolvedChartProps> = ({
  data,
  cumulative,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const { points } = data;

  const width = 760;
  const height = 280;
  const padL = 48;
  const padR = 20;
  const padT = 20;
  const padB = 42;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const { maxY, ticks } = useMemo(
    () =>
      computeChartYScale(
        points.flatMap((p) =>
          cumulative
            ? [p.cumulative_created, p.cumulative_resolved]
            : [p.created, p.resolved],
        ),
      ),
    [points, cumulative],
  );

  if (points.length === 0 || (data.total_created === 0 && data.total_resolved === 0)) {
    return (
      <div className="rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] px-4 py-12 text-center text-[13px] text-[#5E6C84]">
        No created or resolved issues in the selected date range.
      </div>
    );
  }

  const xFor = (i: number) =>
    points.length <= 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
  const yFor = (val: number) => padT + plotH - (val / maxY) * plotH;

  const createdPath = points
    .map((p, i) => {
      const val = cumulative ? p.cumulative_created : p.created;
      return `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(val).toFixed(1)}`;
    })
    .join(' ');

  const resolvedPath = points
    .map((p, i) => {
      const val = cumulative ? p.cumulative_resolved : p.resolved;
      return `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(val).toFixed(1)}`;
    })
    .join(' ');

  const labelStride = Math.max(1, Math.ceil(points.length / 8));
  const hovered = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div className="rounded-[3px] border border-[#DFE1E6] bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-4 text-[12px] text-[#42526E]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-[#DE350B]" />
            Created ({data.total_created})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-[#00875A]" />
            Resolved ({data.total_resolved})
          </span>
          <span className="text-[11px] text-[#7A869A]">
            Grouped by {data.granularity === 'week' ? 'week' : 'day'} (IST)
          </span>
        </div>
        {hovered && (
          <div className="rounded-[3px] bg-[#F4F5F7] px-2.5 py-1 text-[12px] text-[#172B4D]">
            <span className="font-semibold">{formatShortDay(hovered.bucket)}</span>
            {' · '}Created:{' '}
            <span className="font-semibold text-[#DE350B]">
              {cumulative ? hovered.cumulative_created : hovered.created}
            </span>
            {' · '}Resolved:{' '}
            <span className="font-semibold text-[#006644]">
              {cumulative ? hovered.cumulative_resolved : hovered.resolved}
            </span>
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full min-w-[540px] select-none"
          role="img"
          aria-label="Created vs Resolved chart"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {ticks.map((t) => {
            const y = yFor(t);
            return (
              <g key={`cvr-y-${t}`}>
                <line x1={padL} x2={padL + plotW} y1={y} y2={y} stroke="#EBECF0" strokeWidth={1} />
                <text x={padL - 8} y={y + 4} textAnchor="end" fontSize={11} fill="#5E6C84">
                  {t}
                </text>
              </g>
            );
          })}

          <line x1={padL} x2={padL} y1={padT} y2={padT + plotH} stroke="#DFE1E6" strokeWidth={1.2} />
          <line x1={padL} x2={padL + plotW} y1={padT + plotH} y2={padT + plotH} stroke="#DFE1E6" strokeWidth={1.2} />

          <path d={createdPath} fill="none" stroke="#DE350B" strokeWidth={2.2} strokeLinejoin="round" />
          <path d={resolvedPath} fill="none" stroke="#00875A" strokeWidth={2.2} strokeLinejoin="round" />

          {hoverIdx !== null && (
            <line
              x1={xFor(hoverIdx)}
              x2={xFor(hoverIdx)}
              y1={padT}
              y2={padT + plotH}
              stroke="#4C9AFF"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
          )}

          {points.map((p, i) => {
            const showLabel = i === 0 || i === points.length - 1 || (i % labelStride === 0 && points.length - 1 - i >= labelStride / 2);
            const x = xFor(i);
            const colW = points.length > 1 ? plotW / (points.length - 1) : plotW;
            const cVal = cumulative ? p.cumulative_created : p.created;
            const rVal = cumulative ? p.cumulative_resolved : p.resolved;
            return (
              <g key={`cvr-x-${p.bucket}`}>
                {hoverIdx === i && (
                  <>
                    <circle cx={x} cy={yFor(cVal)} r={4} fill="#DE350B" stroke="#fff" strokeWidth={1.5} />
                    <circle cx={x} cy={yFor(rVal)} r={4} fill="#00875A" stroke="#fff" strokeWidth={1.5} />
                  </>
                )}
                {showLabel && (
                  <text x={x} y={padT + plotH + 18} textAnchor="middle" fontSize={11} fill="#5E6C84">
                    {formatShortDay(p.bucket)}
                  </text>
                )}
                <rect
                  x={x - colW / 2}
                  y={padT}
                  width={colW}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoverIdx(i)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
