import React, { useMemo, useState } from 'react';
import { computeChartYScale } from '../utils/sprint-reports';
import {
  CFD_BANDS,
  computeCfdStackedSeries,
  formatShortDay,
  type CfdReportResult,
} from '../utils/extra-reports';

interface CfdChartProps {
  data: CfdReportResult;
}

export const CfdChart: React.FC<CfdChartProps> = ({ data }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const { days } = data;

  const width = 760;
  const height = 300;
  const padL = 48;
  const padR = 20;
  const padT = 20;
  const padB = 42;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const series = useMemo(() => computeCfdStackedSeries(days), [days]);
  const { maxY, ticks } = useMemo(
    () => computeChartYScale(days.map((d) => d.total)),
    [days],
  );

  const hasAnyIssues = days.some((d) => d.total > 0);
  if (days.length === 0 || !hasAnyIssues) {
    return (
      <div className="rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] px-4 py-12 text-center text-[13px] text-[#5E6C84]">
        No issue history in the selected date range for this Cumulative Flow Diagram.
      </div>
    );
  }

  const xFor = (i: number) =>
    days.length <= 1 ? padL + plotW / 2 : padL + (i / (days.length - 1)) * plotW;
  const yFor = (val: number) => padT + plotH - (val / maxY) * plotH;
  const labelStride = Math.max(1, Math.ceil(days.length / 8));
  const hovered = hoverIdx !== null ? days[hoverIdx] : null;

  return (
    <div className="rounded-[3px] border border-[#DFE1E6] bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#42526E]">
          {[...CFD_BANDS].reverse().map((b) => (
            <span key={b.key} className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-[2px]" style={{ backgroundColor: b.color }} />
              {b.label}
            </span>
          ))}
        </div>
        {hovered && (
          <div className="rounded-[3px] bg-[#F4F5F7] px-2.5 py-1 text-[12px] text-[#172B4D]">
            <span className="font-semibold">{formatShortDay(hovered.date)}</span>
            {' · '}To Do: <span className="font-semibold">{hovered.assigned}</span>
            {' · '}In Progress: <span className="font-semibold">{hovered.in_progress}</span>
            {hovered.hold > 0 && <> · On Hold: <span className="font-semibold">{hovered.hold}</span></>}
            {hovered.in_qa > 0 && <> · In QA: <span className="font-semibold">{hovered.in_qa}</span></>}
            {hovered.requested > 0 && <> · In Review: <span className="font-semibold">{hovered.requested}</span></>}
            {' · '}Done: <span className="font-semibold text-[#006644]">{hovered.completed}</span>
            {' · '}Total: <span className="font-semibold">{hovered.total}</span>
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full min-w-[540px] select-none"
          role="img"
          aria-label="Cumulative Flow Diagram"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {ticks.map((t) => {
            const y = yFor(t);
            return (
              <g key={`cfd-y-${t}`}>
                <line x1={padL} x2={padL + plotW} y1={y} y2={y} stroke="#EBECF0" strokeWidth={1} />
                <text x={padL - 8} y={y + 4} textAnchor="end" fontSize={11} fill="#5E6C84">
                  {t}
                </text>
              </g>
            );
          })}

          {series.map((band) => {
            const topPts = band.upper.map((v, i) => `${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`);
            const botPts = [...band.lower]
              .reverse()
              .map((v, ri) => `${xFor(days.length - 1 - ri).toFixed(1)},${yFor(v).toFixed(1)}`);
            const d = `M ${topPts.join(' L ')} L ${botPts.join(' L ')} Z`;
            return <path key={band.key} d={d} fill={band.color} fillOpacity={0.78} />;
          })}

          <line x1={padL} x2={padL} y1={padT} y2={padT + plotH} stroke="#DFE1E6" strokeWidth={1.2} />
          <line x1={padL} x2={padL + plotW} y1={padT + plotH} y2={padT + plotH} stroke="#DFE1E6" strokeWidth={1.2} />

          {hoverIdx !== null && (
            <line
              x1={xFor(hoverIdx)}
              x2={xFor(hoverIdx)}
              y1={padT}
              y2={padT + plotH}
              stroke="#172B4D"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
          )}

          {days.map((d, i) => {
            const showLabel = i === 0 || i === days.length - 1 || (i % labelStride === 0 && days.length - 1 - i >= labelStride / 2);
            const x = xFor(i);
            const colW = days.length > 1 ? plotW / (days.length - 1) : plotW;
            return (
              <g key={`cfd-x-${d.date}`}>
                {showLabel && (
                  <text x={x} y={padT + plotH + 18} textAnchor="middle" fontSize={11} fill="#5E6C84">
                    {formatShortDay(d.date)}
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
