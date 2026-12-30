import React, { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ClipboardCheck } from 'lucide-react';
import { parseApiError } from '@/shared/utils/api-error';
import { saveRegularizationPolicy } from '../../api/attendance.api';
import { useRegularizationPolicy } from '../../hooks/use-attendance';
import type { ApprovalFlow, RegularizationPolicy } from '../../types/attendance.types';
import { LoadingText, Spinner } from '@/shared/ui/Loader';

const FLOWS: Array<{ id: ApprovalFlow; title: string; hint: string }> = [
  { id: 'manager_hr', title: 'Reporting manager, then HR', hint: 'Both approve. The attendance changes after HR.' },
  { id: 'manager', title: 'Reporting manager only', hint: 'The attendance changes as soon as the manager approves.' },
  { id: 'hr', title: 'HR only', hint: 'Requests go straight to the administrators.' },
];

const number = 'h-11 w-24 rounded-lg border border-slate-300 px-3 text-[13px] font-semibold text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';

/** How many corrections an employee may ask for, how far back, and who approves them */
export const RegularizationPolicyCard: React.FC = () => {
  const { data, isLoading, isError } = useRegularizationPolicy();
  const client = useQueryClient();
  const [form, setForm] = useState<RegularizationPolicy | null>(null);
  useEffect(() => {
    if (data) setForm((f) => f ?? data.policy);
  }, [data]);

  const save = useMutation({
    mutationFn: saveRegularizationPolicy,
    onSuccess: (p) => {
      setForm(p);
      void client.invalidateQueries({ queryKey: ['attendance_regularization_policy'] });
    },
  });

  const set = <K extends keyof RegularizationPolicy>(k: K, v: RegularizationPolicy[K]) => {
    save.reset();
    setForm((f) => (f ? { ...f, [k]: v } : f));
  };
  const badNumber = !form || !Number.isInteger(form.monthly_limit) || form.monthly_limit < 0 || form.monthly_limit > 31 || !Number.isInteger(form.past_days_limit) || form.past_days_limit < 0 || form.past_days_limit > 365;

  return (
    <section className="max-w-3xl rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.10)] sm:p-6">
      <div className="flex items-start gap-2.5 border-b border-slate-100 pb-4">
        <ClipboardCheck className="mt-0.5 h-5 w-5 text-blue-600" />
        <div>
          <h3 className="text-[17px] font-bold tracking-tight text-slate-900">Regularization policy</h3>
          <p className="text-xs text-slate-500">The limits are for employees. An administrator can always correct a day for somebody, unless its payroll is locked.</p>
        </div>
      </div>

      {isError ? (
        <p className="py-10 text-center text-[13px] text-rose-600">The policy could not be loaded. Please refresh the page.</p>
      ) : isLoading || !form ? (
        <p className="py-10 text-center text-[13px] text-slate-500"><LoadingText>Loading the policy…</LoadingText></p>
      ) : (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!badNumber) save.mutate(form);
          }}
          className="space-y-6 pt-5"
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="pol-month" className="mb-1.5 block text-[13px] font-semibold text-slate-700">Requests a month</label>
              <input id="pol-month" type="number" min={0} max={31} value={Number.isNaN(form.monthly_limit) ? '' : form.monthly_limit} onChange={(e) => set('monthly_limit', e.target.valueAsNumber)} className={number} />
              <p className="mt-1.5 text-xs text-slate-500">For each employee, 0 to 31. 0 means no limit.</p>
            </div>
            <div>
              <label htmlFor="pol-days" className="mb-1.5 block text-[13px] font-semibold text-slate-700">Days back</label>
              <input id="pol-days" type="number" min={0} max={365} value={Number.isNaN(form.past_days_limit) ? '' : form.past_days_limit} onChange={(e) => set('past_days_limit', e.target.valueAsNumber)} className={number} />
              <p className="mt-1.5 text-xs text-slate-500">How old a day may be, 0 to 365. 0 means no limit.</p>
            </div>
          </div>

          <fieldset>
            <legend className="mb-2 text-[13px] font-semibold text-slate-700">Who approves</legend>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {FLOWS.map((f) => (
                <label key={f.id} className="flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-slate-50">
                  <input type="radio" name="approval-flow" checked={form.approval_flow === f.id} onChange={() => set('approval_flow', f.id)} className="mt-0.5 h-4 w-4 accent-blue-600" />
                  <span>
                    <span className="block text-[13px] font-medium text-slate-900">{f.title}</span>
                    <span className="block text-xs text-slate-500">{f.hint}</span>
                  </span>
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-slate-500">An employee without a reporting manager always goes to HR. Requests already sent keep their approvers.</p>
          </fieldset>

          <div className="space-y-3">
            {([['note_required', 'The employee must write a note'], ['attachment_required', 'The employee must attach a proof']] as const).map(([k, text]) => (
              <label key={k} className="flex cursor-pointer items-center gap-3 text-[13px] font-medium text-slate-800">
                <input type="checkbox" checked={form[k]} onChange={(e) => set(k, e.target.checked)} className="h-4 w-4 accent-blue-600" />
                {text}
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
            <button type="submit" disabled={badNumber || save.isPending} className="inline-flex h-11 items-center gap-2 rounded-xl bg-blue-600 px-5 text-[13px] font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer">
              {save.isPending && <Spinner className="h-4 w-4" />}
              Save policy
            </button>
            <span role="status" className={`text-[13px] ${save.isError || badNumber ? 'text-rose-600' : 'text-emerald-700'}`}>
              {badNumber ? 'Enter whole numbers in the ranges shown.' : save.isError ? parseApiError(save.error, 'The policy could not be saved.').message : save.isSuccess ? 'Policy saved.' : ''}
            </span>
          </div>
        </form>
      )}
    </section>
  );
};
