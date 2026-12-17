import React, { useMemo, useState } from 'react';
import type { BurndownPoint, SprintReportMetric } from '../types';
import { computeChartYScale, formatMetricValue } from '../utils/sprint-reports';

interface BurndownChartProps {
  points: BurndownPoint[];
  metric: SprintReportMetric;
}

export const BurndownChart: React.FC<BurndownChartProps> = ({ points, metric }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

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
        points.flatMap((p) => [
          p.ideal_remaining,
          p.actual_remaining ?? 0,
        ]),
      ),
    [points],
  );

  if (points.length === 0) {
    return (
      <div className="rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] px-4 py-10 text-center text-[13px] text-[#5E6C84]">
        No daily burndown points available for this sprint yet.
      </div>
    );
  }

  const xFor = (i: number) =>
    points.length <= 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
  const yFor = (val: number) => padT + plotH - (val / maxY) * plotH;

  const idealPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(p.ideal_remaining).toFixed(1)}`)
    .join(' ');

  const actualCoords = points
    .map((p, i) => (p.actual_remaining === null ? null : { i, x: xFor(i), y: yFor(p.actual_remaining), p }))
    .filter((x): x is { i: number; x: number; y: number; p: BurndownPoint } => x !== null);

  // Step-style SVG path like Jira's burndown chart
  const actualPath = actualCoords
    .map((c, idx) => {
      if (idx === 0) return `M ${c.x.toFixed(1)} ${c.y.toFixed(1)}`;
      const prev = actualCoords[idx - 1]!;
      return `L ${c.x.toFixed(1)} ${prev.y.toFixed(1)} L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`;
    })
    .join(' ');

  const colW = points.length > 1 ? plotW / (points.length - 1) : plotW;
  const labelStride = Math.max(1, Math.ceil(points.length / 8));
  const hovered = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div className="rounded-[3px] border border-[#DFE1E6] bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-4 text-[12px] text-[#42526E]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-[#97A0AF]" />
            Guideline (remaining work)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-[#DE350B]" />
            Actual remaining
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-[2px] border border-[#DFE1E6] bg-[#F4F5F7]" />
            Non-working days (weekends &amp; holidays)
          </span>
        </div>
        {hovered && (
          <div className="rounded-[3px] bg-[#F4F5F7] px-2.5 py-1 text-[12px] text-[#172B4D]">
            <span className="font-semibold">{hovered.label === 'Start' ? 'Sprint start' : hovered.date}</span>
            {hovered.is_non_working && hovered.non_working_reason && (
              <span className="ml-1.5 text-[#5E6C84]">({hovered.non_working_reason})</span>
            )}
            {' · '}
            Guideline: <span className="font-semibold">{formatMetricValue(hovered.ideal_remaining, metric)}</span>
            {hovered.actual_remaining !== null && (
              <>
                {' · '}Remaining:{' '}
                <span className="font-semibold text-[#DE350B]">
                  {formatMetricValue(hovered.actual_remaining, metric)}
                </span>
              </>
            )}
            {hovered.scope_change !== 0 && (
              <>
                {' · '}Scope:{' '}
                <span className="font-semibold text-[#0052CC]">
                  {hovered.scope_change > 0 ? '+' : ''}
                  {formatMetricValue(hovered.scope_change, metric)}
                </span>
              </>
            )}
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full min-w-[540px] select-none"
          role="img"
          aria-label="Sprint burndown chart"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Non-working day shading (weekends + company holidays) */}
          {points.map((p, i) => {
            if (!p.is_non_working || i === 0) return null;
            const left = Math.max(padL, xFor(i) - colW * 0.5);
            const right = Math.min(padL + plotW, xFor(i) + colW * 0.5);
            return (
              <rect
                key={`nw-${p.date}`}
                x={left}
                y={padT}
                width={Math.max(2, right - left)}
                height={plotH}
                fill="#F4F5F7"
              />
            );
          })}

          {/* Horizontal Y grid lines & ticks */}
          {ticks.map((t) => {
            const y = yFor(t);
            return (
              <g key={`y-${t}`}>
                <line x1={padL} x2={padL + plotW} y1={y} y2={y} stroke="#EBECF0" strokeWidth={1} />
                <text x={padL - 8} y={y + 4} textAnchor="end" fontSize={11} fill="#5E6C84">
                  {t}
                </text>
              </g>
            );
          })}

          {/* Axes */}
          <line x1={padL} x2={padL} y1={padT} y2={padT + plotH} stroke="#DFE1E6" strokeWidth={1.2} />
          <line x1={padL} x2={padL + plotW} y1={padT + plotH} y2={padT + plotH} stroke="#DFE1E6" strokeWidth={1.2} />

          {/* Ideal guideline */}
          <path d={idealPath} fill="none" stroke="#97A0AF" strokeWidth={2} strokeDasharray="5 4" />

          {/* Actual remaining */}
          {actualPath && (
            <path d={actualPath} fill="none" stroke="#DE350B" strokeWidth={2.5} strokeLinejoin="round" />
          )}

          {/* Hover vertical guideline + dots */}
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

          {actualCoords.map((c) => {
            const isActive = hoverIdx === c.i;
            const hasScopeMarker = c.p.scope_change !== 0;
            return (
              <circle
                key={`pt-${c.i}`}
                cx={c.x}
                cy={c.y}
                r={isActive ? 5 : hasScopeMarker ? 3.8 : 2.6}
                fill={hasScopeMarker ? '#0052CC' : '#DE350B'}
                stroke="#FFFFFF"
                strokeWidth={1.5}
              />
            );
          })}

          {/* X-axis date labels + hit zones */}
          {points.map((p, i) => {
            const showLabel = i === 0 || i === points.length - 1 || i % labelStride === 0;
            const x = xFor(i);
            return (
              <g key={`x-${i}-${p.date}`}>
                {showLabel && (
                  <text x={x} y={padT + plotH + 18} textAnchor="middle" fontSize={11} fill="#5E6C84">
                    {p.label}
                  </text>
                )}
                <rect
                  x={x - colW * 0.5}
                  y={padT}
                  width={Math.max(12, colW)}
                  height={plotH + padB}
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
