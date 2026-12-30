import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import {
  listAutomationAuditLogs,
  type AutomationExecutionItem,
} from '../../api/automation.api';
import {
  JIRA_SELECT_BTN,
  STATUS_LOZENGE,
  formatRunDuration,
  formatRunTime,
  triggerTypeLabel,
} from '../../utils/automation';
import { RefreshIcon } from '@/shared/ui/Loader';

interface AutomationAuditLogViewProps {
  projectId: number;
  ruleId?: number;
  ruleName?: string;
  onBack?: () => void;
}

const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'SUCCESS', label: 'Success' },
  { value: 'NO_ACTIONS', label: 'No actions' },
  { value: 'SOME_ERRORS', label: 'Some errors' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'LOOP_STOPPED', label: 'Loop stopped' },
  { value: 'THROTTLED', label: 'Throttled' },
];

export const AutomationAuditLogView: React.FC<AutomationAuditLogViewProps> = ({
  projectId,
  ruleId,
  ruleName,
  onBack,
}) => {
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['automation-logs', projectId, ruleId ?? 'all', statusFilter, page],
    queryFn: () =>
      listAutomationAuditLogs(projectId, {
        ruleId,
        status: statusFilter || undefined,
        page,
        limit: 20,
      }),
  });

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="shrink-0 whitespace-nowrap rounded-[3px] border border-[#DFE1E6] bg-white px-2.5 py-1.5 text-[13px] font-medium text-[#42526E] hover:bg-[#F4F5F7]"
            >
              ← Back to rules
            </button>
          )}
          <h3 className="text-[16px] font-semibold text-[#172B4D]">
            {ruleName ? `Audit log: ${ruleName}` : 'Project automation audit log'}
          </h3>
        </div>

        <div className="flex items-center gap-2">
          <div className="w-44">
            <SearchSelect
              aria-label="Filter audit log by status"
              value={statusFilter}
              onChange={(v) => {
                setStatusFilter(v);
                setPage(1);
              }}
              options={STATUS_FILTER_OPTIONS}
              buttonClassName={JIRA_SELECT_BTN}
            />
          </div>
          <button
            type="button"
            onClick={() => void refetch()}
            aria-label="Refresh audit log"
            className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-[#DFE1E6] bg-white px-2.5 text-[13px] font-medium text-[#42526E] hover:bg-[#F4F5F7]"
          >
            <RefreshIcon spinning={isFetching} className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-[3px] border border-[#DFE1E6] bg-white">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-[#DFE1E6] bg-[#FAFBFC] text-[11px] font-bold uppercase tracking-[0.04em] text-[#5E6C84]">
              <th className="w-8 px-2 py-2.5" aria-label="Expand" />
              <th className="px-3 py-2.5">Status</th>
              {!ruleId && <th className="px-3 py-2.5">Rule</th>}
              <th className="px-3 py-2.5">Issue</th>
              <th className="hidden px-3 py-2.5 lg:table-cell">Trigger</th>
              <th className="hidden px-3 py-2.5 xl:table-cell">Initiator</th>
              <th className="hidden px-3 py-2.5 sm:table-cell">Started</th>
              <th className="hidden px-3 py-2.5 text-right md:table-cell">Duration</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DFE1E6]">
            {isLoading ? (
              <tr>
                <td colSpan={ruleId ? 7 : 8} className="px-4 py-8 text-center text-[#5E6C84]">
                  Loading audit log…
                </td>
              </tr>
            ) : !data || data.items.length === 0 ? (
              <tr>
                <td colSpan={ruleId ? 7 : 8} className="px-4 py-8 text-center text-[#5E6C84]">
                  No automation executions recorded yet.
                </td>
              </tr>
            ) : (
              data.items.map((item: AutomationExecutionItem) => {
                const expanded = expandedIds.has(item.execution_id);
                const badge = STATUS_LOZENGE[item.status] ?? {
                  label: item.status,
                  className: 'bg-[#DFE1E6] text-[#42526E]',
                };
                return (
                  <React.Fragment key={item.execution_id}>
                    <tr
                      className="cursor-pointer hover:bg-[#F4F5F7]"
                      onClick={() => toggleExpand(item.execution_id)}
                    >
                      <td className="px-2 py-2.5 text-[#5E6C84]">
                        {expanded ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-block rounded-[3px] px-1.5 py-0.5 text-[11px] font-bold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      {!ruleId && (
                        <td className="px-3 py-2.5 font-medium text-[#172B4D]">
                          {item.rule_name || `Rule #${item.rule_id}`}
                        </td>
                      )}
                      <td className="px-3 py-2.5 font-mono text-[12px] text-[#0052CC]">
                        {item.issue_key || '—'}
                      </td>
                      <td className="hidden px-3 py-2.5 text-[#42526E] lg:table-cell">{triggerTypeLabel(item.trigger_type)}</td>
                      <td className="hidden px-3 py-2.5 text-[#42526E] xl:table-cell">
                        {item.initiator_name || 'System'}
                      </td>
                      <td className="hidden px-3 py-2.5 text-[#5E6C84] sm:table-cell">
                        {formatRunTime(item.started_at)}
                      </td>
                      <td className="hidden px-3 py-2.5 text-right text-[#5E6C84] md:table-cell">
                        {formatRunDuration(item.duration_ms)}
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="bg-[#FAFBFC]">
                        <td colSpan={ruleId ? 7 : 8} className="px-3 py-3 sm:px-6">
                          <p className="mb-2 text-[12px] text-[#5E6C84] xl:hidden">
                            {triggerTypeLabel(item.trigger_type)} · {item.initiator_name || 'System'} ·{' '}
                            {formatRunTime(item.started_at)} · {formatRunDuration(item.duration_ms)}
                          </p>
                          {item.error_message && (
                            <p className="mb-2 rounded-[3px] border border-[#FFBDAD] bg-[#FFEBE6] px-2.5 py-1.5 text-[12px] text-[#BF2600]">
                              {item.error_message}
                            </p>
                          )}
                          {item.actions.length === 0 ? (
                            <p className="text-[12px] text-[#5E6C84]">
                              No actions were executed for this run.
                            </p>
                          ) : (
                            <ul className="space-y-1.5">
                              {item.actions.map((act) => (
                                <li
                                  key={act.action_exec_id}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-[3px] border border-[#DFE1E6] bg-white px-3 py-1.5 text-[12px]"
                                >
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`rounded-[3px] px-1.5 py-0.5 text-[10px] font-bold ${
                                        act.status === 'SUCCESS'
                                          ? 'bg-[#E3FCEF] text-[#006644]'
                                          : act.status === 'FAILED'
                                            ? 'bg-[#FFEBE6] text-[#BF2600]'
                                            : 'bg-[#DFE1E6] text-[#42526E]'
                                      }`}
                                    >
                                      {act.status}
                                    </span>
                                    <span className="font-semibold text-[#172B4D]">
                                      #{act.action_index + 1} {act.action_type}
                                    </span>
                                    {act.message && (
                                      <span className="text-[#42526E]">— {act.message}</span>
                                    )}
                                  </div>
                                  <span className="text-[#5E6C84]">{formatRunDuration(act.duration_ms)}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {data && data.total > data.limit && (
        <div className="flex items-center justify-between text-[13px] text-[#5E6C84]">
          <span>
            Page {data.page} of {totalPages} ({data.total} total)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-[3px] border border-[#DFE1E6] bg-white px-2.5 py-1 text-[#172B4D] disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-[3px] border border-[#DFE1E6] bg-white px-2.5 py-1 text-[#172B4D] disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
