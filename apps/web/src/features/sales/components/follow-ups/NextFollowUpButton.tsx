import React from 'react';
import { CalendarClock, ChevronDown } from 'lucide-react';

import { FOLLOW_UPS_SECTION_ID, followUpAnchorId, useCompanyFollowUps } from '../leads/LeadFollowUpsList';
import { formatDateTimeIST } from '../../utils/date';

const HIGHLIGHT = ['ring-2', 'ring-primary', 'ring-offset-2'];

/** Scrolls to an element of this page and briefly rings it, so the eye lands on it. */
function jumpTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.add(...HIGHLIGHT);
  window.setTimeout(() => el.classList.remove(...HIGHLIGHT), 2200);
}

/**
 * Company Details header: the next open follow-up (overdue ones first). Pressing it scrolls down to that
 * follow-up in the Follow-ups section, where it can be completed, rescheduled or reassigned.
 * With nothing open it simply leads to the Follow-ups section.
 */
export const NextFollowUpButton: React.FC<{ companyId: number }> = ({ companyId }) => {
  const { items, isLoading } = useCompanyFollowUps(companyId);
  if (isLoading || items.length === 0) return null;

  const next = items
    .filter((f) => f.status === 'Pending' || f.status === 'Overdue')
    .sort((a, b) => new Date(a.follow_up_on).getTime() - new Date(b.follow_up_on).getTime())[0];

  if (!next) {
    return (
      <button
        type="button"
        onClick={() => jumpTo(FOLLOW_UPS_SECTION_ID)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-xs font-medium text-gray-700 shadow-2xs transition-colors hover:bg-gray-50 min-h-[40px]"
      >
        <CalendarClock className="h-4 w-4 text-gray-500" />
        <span>Follow-ups ({items.length})</span>
        <ChevronDown className="h-4 w-4 text-gray-400" />
      </button>
    );
  }

  const overdue = next.status === 'Overdue';
  return (
    <button
      type="button"
      onClick={() => jumpTo(followUpAnchorId(next.follow_up_id))}
      title="Go to the next follow-up"
      className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-1 text-left shadow-2xs transition-colors min-h-[40px] ${
        overdue ? 'border-rose-200 bg-rose-50 hover:bg-rose-100' : 'border-violet-200 bg-violet-50 hover:bg-violet-100'
      }`}
    >
      <CalendarClock className={`h-4 w-4 shrink-0 ${overdue ? 'text-rose-600' : 'text-violet-600'}`} />
      <span className="leading-tight">
        <span className={`block text-[10px] font-semibold uppercase tracking-wide ${overdue ? 'text-rose-700' : 'text-violet-700'}`}>
          {overdue ? 'Overdue follow-up' : 'Next follow-up'}
        </span>
        <span className="block text-xs font-medium text-gray-900">
          {formatDateTimeIST(next.follow_up_on)} · {next.type}
          {next.contact ? ` · ${next.contact.name}` : ''}
        </span>
      </span>
      <ChevronDown className="h-4 w-4 shrink-0 text-gray-400" />
    </button>
  );
};
