import React from 'react';
import type { ReturnPersonRow, ReturnsReport } from '@/features/tasks/api/time-reports.api';

const REASON = {
  qa_failed: { label: 'Failed QA', cls: 'bg-[#FFEBE6] text-[#BF2600]' },
  sent_back: { label: 'Sent back', cls: 'bg-[#FFF0B3] text-[#172B4D]' },
  reopened: { label: 'Reopened', cls: 'bg-[#EAE6FF] text-[#403294]' },
} as const;

const TH = 'px-3 py-2 text-left text-[12px] font-semibold text-[#5E6C84]';
const TD = 'px-3 py-2 align-top';
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const PeopleTable: React.FC<{ title: string; hint: string; rows: ReturnPersonRow[] }> = ({ title, hint, rows }) => (
  <section className="min-w-0 rounded-[3px] border border-[#DFE1E6]">
    <header className="border-b border-[#DFE1E6] px-3 py-2">
      <h4 className="text-[14px] font-semibold text-[#172B4D]">{title}</h4>
      <p className="text-[12px] text-[#5E6C84]">{hint}</p>
    </header>
    <table className="w-full text-[14px]">
      <thead className="border-b border-[#DFE1E6]">
        <tr>
          <th className={TH}>Person</th>
          <th className={`${TH} text-right`}>Tasks</th>
          <th className={`${TH} text-right`}>Bugs</th>
          <th className={`${TH} text-right`}>Total</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.employee_id} className="border-b border-[#EBECF0] last:border-0">
            <td className={`${TD} break-words`}>{r.name}</td>
            <td className={`${TD} text-right`}>{r.tasks || '–'}</td>
            <td className={`${TD} text-right`}>{r.bugs || '–'}</td>
            <td className={`${TD} text-right font-semibold`}>{r.total}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </section>
);

interface Props {
  returns: ReturnsReport | undefined;
  /** A sprint is chosen; bugs are not planned into sprints. */
  hasSprint: boolean;
  onOpenTask: (taskId: number) => void;
  onOpenBug?: (bugId: number) => void;
}

/** How often work came back to its developer: by developer, by the person who returned it, and every case. */
export const ProjectReturnsReport: React.FC<Props> = ({ returns, hasSprint, onOpenTask, onOpenBug }) => {
  if (!returns || returns.total === 0) {
    return <div className="py-8 text-center text-[14px] text-[#5E6C84]">No work was returned for these filters.</div>;
  }
  return (
    <div className="space-y-4">
      <p className="text-[13px] text-[#5E6C84]">
        Returned <b className="font-semibold text-[#172B4D]">{returns.total}</b> {returns.total === 1 ? 'time' : 'times'}: {returns.qa_failed} failed QA, {returns.sent_back} sent back by the approver,{' '}
        {returns.reopened} reopened. {hasSprint ? 'Bugs are not part of a sprint’s report.' : ''}
      </p>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <PeopleTable title="By developer" hint="Work with two developers counts for both." rows={returns.by_developer} />
        <PeopleTable title="By QA person or reviewer" hint="Who returned the work." rows={returns.by_returner} />
      </div>
      <div className="overflow-x-auto rounded-[3px] border border-[#DFE1E6]">
        <table className="w-full min-w-[760px] text-[14px]">
          <thead className="border-b-2 border-[#DFE1E6]">
            <tr>
              <th className={TH}>Date</th>
              <th className={TH}>Issue</th>
              <th className={TH}>What happened</th>
              <th className={TH}>Returned by</th>
              <th className={TH}>Developer</th>
            </tr>
          </thead>
          <tbody>
            {returns.items.map((i) => (
              <tr key={`${i.kind}-${i.id}-${i.at}`} className="border-b border-[#EBECF0] last:border-0 hover:bg-[#FAFBFC]">
                <td className={`${TD} whitespace-nowrap text-[13px] text-[#5E6C84]`}>{day(i.at)}</td>
                <td className={`${TD} max-w-[360px]`}>
                  <button
                    type="button"
                    disabled={i.kind === 'bug' && !onOpenBug}
                    onClick={() => (i.kind === 'bug' ? onOpenBug?.(i.id) : onOpenTask(i.id))}
                    title={i.title}
                    className="block max-w-full truncate text-left enabled:hover:underline"
                  >
                    <span className="font-medium text-[#0052CC]">{i.code}</span> {i.title}
                  </button>
                  {i.note && <p className="mt-0.5 line-clamp-2 break-words text-[13px] text-[#5E6C84]">{i.note}</p>}
                </td>
                <td className={TD}>
                  <span className={`whitespace-nowrap rounded-[3px] px-1.5 py-px text-[11px] font-bold uppercase ${REASON[i.reason].cls}`}>{REASON[i.reason].label}</span>
                </td>
                <td className={TD}>{i.returned_by?.name ?? '–'}</td>
                <td className={TD}>{i.developers.map((d) => d.name).join(', ') || '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
