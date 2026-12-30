import React, { useState } from 'react';
import { Banknote, Eye, Printer, ShieldCheck } from 'lucide-react';
import { useMySalarySlipsQuery } from '../hooks/use-payroll';
import { SalarySlipModal } from '../components/SalarySlipModal';
import { Spinner } from '@/shared/ui/Loader';

export const MySalarySlipsPage: React.FC = () => {
  const { data: slips = [], isLoading, isError, refetch } = useMySalarySlipsQuery();
  const [selectedPeriod, setSelectedPeriod] = useState<{ year: number; month: number } | null>(null);

  return (
    <div className="space-y-6 pb-12 max-w-5xl mx-auto">
      <div className="flex items-center gap-3">
        <div className="p-2.5 rounded-2xl bg-blue-50 text-blue-600 border border-blue-100">
          <Banknote className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900">My Salary Slips</h1>
          <p className="text-xs text-slate-500">
            View and download your released monthly salary slips.
          </p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        {isLoading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Spinner className="w-5 h-5 text-blue-600" />
            <span>Loading salary slips...</span>
          </div>
        ) : isError ? (
          <div className="py-16 text-center space-y-3">
            <p className="text-sm text-rose-600 font-medium">Failed to load salary slips.</p>
            <button
              type="button"
              onClick={() => refetch()}
              className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700 hover:bg-slate-200"
            >
              Retry
            </button>
          </div>
        ) : slips.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-medium text-slate-600">No released salary slips yet</p>
            <p className="text-xs text-slate-400">
              Salary slips appear here once Admin generates and releases them.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Pay Period</th>
                  <th className="px-4 py-3">Slip Number</th>
                  <th className="px-4 py-3">Template</th>
                  <th className="px-4 py-3">Paid Days</th>
                  <th className="px-4 py-3 text-right">Net Salary</th>
                  <th className="px-4 py-3">Released Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {slips.map((s) => (
                  <tr key={s.payroll_slip_id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3.5 font-semibold text-slate-900">{s.pay_period}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-600">{s.slip_number}</td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {s.template_name || 'Standard Format'}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      {s.paid_days} / {s.total_working_days}
                    </td>
                    <td className="px-4 py-3.5 text-right font-semibold text-slate-900">
                      ₹{s.net_salary.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">
                      {s.released_at
                        ? new Date(s.released_at).toLocaleDateString('en-GB', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })
                        : '-'}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedPeriod({ year: s.payroll_year, month: s.payroll_month })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View /</span>
                        <Printer className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <SalarySlipModal
        isOpen={!!selectedPeriod}
        onClose={() => setSelectedPeriod(null)}
        year={selectedPeriod?.year || 0}
        month={selectedPeriod?.month || 0}
        isSelfService
      />
    </div>
  );
};
