import React, { useEffect, useMemo } from 'react';
import { X } from 'lucide-react';
import { JiraAvatar } from '@/shared/ui/JiraAvatar';
import { boardInsights } from '../utils/board-insights';
import type { ProjectTaskItem } from '../types';

interface BoardInsightsProps {
  /** The issues on the board now, after its filters. */
  tasks: ProjectTaskItem[];
  columns: ReadonlyArray<{ stage: string; label: string }>;
  dots: Record<string, string>;
  onClose: () => void;
  onOpenReports?: () => void;
}

const Card: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="rounded-[3px] border border-[#DFE1E6] p-4">
    <h3 className="mb-3 text-[14px] font-semibold text-[#172B4D]">{title}</h3>
    {children}
  </section>
);

/** Jira's Insights panel: how far the work on the board is, what needs attention, and who carries how much. */
export const BoardInsights: React.FC<BoardInsightsProps> = ({ tasks, columns, dots, onClose, onOpenReports }) => {
  const data = useMemo(() => boardInsights(tasks, new Date()), [tasks]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);
  const busiest = Math.max(1, ...data.workload.map((w) => w.open));

  return (
    <aside aria-label="Insights" className="fixed bottom-0 right-0 top-14 z-20 !mt-0 flex w-[360px] max-w-full flex-col border-l border-[#DFE1E6] bg-white shadow-[-8px_0_16px_-8px_rgba(9,30,66,0.25)] animate-in slide-in-from-right duration-200">
      <header className="flex items-center justify-between px-5 pb-2 pt-4">
        <h2 className="text-[20px] font-medium text-[#172B4D]">Insights</h2>
        <button type="button" onClick={onClose} aria-label="Close insights" className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[3px] text-[#42526E] hover:bg-[#EBECF0]">
          <X className="h-5 w-5" />
        </button>
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-5">
        <p className="text-[13px] text-[#5E6C84]">For the {data.total} {data.total === 1 ? 'issue' : 'issues'} on the board now.</p>
        <Card title="Progress">
          <p className="text-[14px] text-[#42526E]"><b className="text-[24px] font-semibold text-[#172B4D]">{data.donePct}%</b> done</p>
          <div className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full bg-[#DFE1E6]" aria-hidden>
            {columns.map((c) => {
              const n = data.byStage[c.stage] ?? 0;
              return n > 0 ? <span key={c.stage} className={dots[c.stage]} style={{ width: `${(n / data.total) * 100}%` }} /> : null;
            })}
          </div>
          <ul className="mt-3 space-y-1.5">
            {columns.map((c) => (
              <li key={c.stage} className="flex items-center gap-2 text-[13px] text-[#42526E]">
                <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${dots[c.stage]}`} />
                <span className="flex-1">{c.label}</span>
                <b className="font-semibold text-[#172B4D]">{data.byStage[c.stage] ?? 0}</b>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Needs attention">
          <ul className="space-y-1.5 text-[13px] text-[#42526E]">
            {([['Overdue', data.overdue], ['Blocked', data.blocked], ['Unassigned', data.unassigned]] as const).map(([label, n]) => (
              <li key={label} className="flex items-center justify-between">
                {label}
                <b className={`font-semibold ${n > 0 ? 'text-[#BF2600]' : 'text-[#172B4D]'}`}>{n}</b>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Open work by person">
          {data.workload.length === 0 && <p className="text-[13px] text-[#5E6C84]">Nobody has open work here.</p>}
          <ul className="space-y-2.5">
            {data.workload.map((w) => (
              <li key={w.emp_id} className="flex items-center gap-2 text-[13px] text-[#172B4D]">
                <JiraAvatar name={w.name} id={w.emp_id} src={w.profile_picture} size={24} />
                <span className="w-28 truncate" title={w.name}>{w.name}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EBECF0]" aria-hidden>
                  <span className="block h-full rounded-full bg-[color:var(--ac-main,#0052CC)]" style={{ width: `${(w.open / busiest) * 100}%` }} />
                </span>
                <b className="w-5 text-right font-semibold">{w.open}</b>
              </li>
            ))}
          </ul>
        </Card>
        {onOpenReports && (
          <button type="button" onClick={onOpenReports} className="cursor-pointer text-[14px] font-medium text-[color:var(--ac-main,#0052CC)] hover:underline">
            View all reports
          </button>
        )}
      </div>
    </aside>
  );
};
