import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pause, Play, Repeat, Trash2 } from 'lucide-react';
import { parseApiError } from '@/shared/utils/api-error';
import {
  deleteTaskRecurrence,
  fetchProjectRecurrences,
  updateTaskRecurrenceStatus,
  type TaskRecurrenceItem,
} from '../api/task-recurrence.api';

export const ProjectRecurringWorkView: React.FC<{
  projectId: number;
  canManage: boolean;
  onOpenTask: (taskId: number) => void;
}> = ({ projectId, canManage, onOpenTask }) => {
  const queryClient = useQueryClient();
  const { data: items = [], isLoading } = useQuery({
    queryKey: ['project-recurrences', projectId],
    queryFn: () => fetchProjectRecurrences(projectId),
    enabled: projectId > 0,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['project-recurrences', projectId] });
  };

  const toggleStatus = async (item: TaskRecurrenceItem) => {
    const next = item.status === 'active' ? 'paused' : 'active';
    try {
      await updateTaskRecurrenceStatus(item.template_task_id, next);
      invalidate();
      window.dispatchEvent(
        new CustomEvent('vernoxy:toast', {
          detail: { message: next === 'paused' ? 'Recurring rule paused' : 'Recurring rule resumed', tone: 'info' },
        }),
      );
    } catch (err) {
      window.dispatchEvent(
        new CustomEvent('vernoxy:toast', {
          detail: { message: parseApiError(err, 'Failed to update rule').message, tone: 'error' },
        }),
      );
    }
  };

  const handleDelete = async (item: TaskRecurrenceItem) => {
    try {
      await deleteTaskRecurrence(item.template_task_id);
      invalidate();
      window.dispatchEvent(
        new CustomEvent('vernoxy:toast', {
          detail: { message: 'Recurring rule deleted', tone: 'info' },
        }),
      );
    } catch (err) {
      window.dispatchEvent(
        new CustomEvent('vernoxy:toast', {
          detail: { message: parseApiError(err, 'Failed to delete rule').message, tone: 'error' },
        }),
      );
    }
  };

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div>
        <h2 className="text-[18px] font-semibold text-[#172B4D]">Recurring work</h2>
        <p className="text-[13px] text-[#5E6C84]">
          Scheduled rules that automatically create new issues from a template.
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          <div className="h-10 animate-pulse rounded-[3px] bg-[#F4F5F7]" />
          <div className="h-10 animate-pulse rounded-[3px] bg-[#F4F5F7]" />
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[3px] border border-dashed border-[#DFE1E6] bg-[#FAFBFC] py-12 text-center">
          <Repeat className="mb-2 h-8 w-8 text-[#7A869A]" />
          <p className="text-[14px] font-medium text-[#172B4D]">No recurring rules</p>
          <p className="mt-1 text-[13px] text-[#5E6C84]">
            Open any issue and choose &ldquo;Repeat…&rdquo; from the More actions menu.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[3px] border border-[#DFE1E6] bg-white">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#DFE1E6] bg-[#FAFBFC] text-[11px] font-bold uppercase tracking-[0.04em] text-[#5E6C84]">
                <th className="px-3 py-2.5">Template issue</th>
                <th className="px-3 py-2.5">Schedule</th>
                <th className="px-3 py-2.5">Next date</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Owner</th>
                {canManage && <th className="px-3 py-2.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFE1E6]">
              {items.map((item) => (
                <tr key={item.recurrence_id} className="hover:bg-[#FAFBFC]">
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenTask(item.template_task_id)}
                      className="cursor-pointer text-left hover:underline"
                    >
                      <span className="font-mono text-[12px] font-semibold text-[#0052CC]">
                        {item.template_task_code}
                      </span>{' '}
                      <span className="text-[#172B4D]">{item.template_task_title}</span>
                    </button>
                  </td>
                  <td className="px-3 py-2.5 text-[#42526E]">
                    {item.summary_text || `${item.frequency} (every ${item.interval_count})`}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[12px] text-[#172B4D]">
                    {item.next_run_date || '—'}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`inline-block rounded-[3px] px-1.5 py-0.5 text-[11px] font-semibold uppercase ${
                        item.status === 'active'
                          ? 'bg-[#E3FCEF] text-[#006644]'
                          : item.status === 'paused'
                            ? 'bg-[#FFFAE6] text-[#974F0C]'
                            : 'bg-[#EBECF0] text-[#42526E]'
                      }`}
                    >
                      {item.status}
                    </span>
                    {item.pause_reason && (
                      <p className="mt-0.5 text-[11px] text-[#5E6C84]">{item.pause_reason}</p>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-[#42526E]">{item.owner_name || '—'}</td>
                  {canManage && (
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        {item.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => toggleStatus(item)}
                            title={item.status === 'active' ? 'Pause' : 'Resume'}
                            className="cursor-pointer rounded-[3px] p-1 text-[#42526E] hover:bg-[#EBECF0]"
                          >
                            {item.status === 'active' ? (
                              <Pause className="h-3.5 w-3.5" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          title="Delete rule"
                          className="cursor-pointer rounded-[3px] p-1 text-[#DE350B] hover:bg-[#FFEBE6]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
