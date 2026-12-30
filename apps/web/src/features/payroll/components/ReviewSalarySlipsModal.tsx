import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, Send, ShieldCheck, X } from 'lucide-react';
import {
  useReleaseSalarySlipsMutation,
  useRunSalarySlipsQuery,
} from '../hooks/use-payroll';
import { Spinner } from '@/shared/ui/Loader';

interface ReviewSalarySlipsModalProps {
  isOpen: boolean;
  onClose: () => void;
  year: number;
  month: number;
  monthName: string;
  onPreviewSlip: (empId: number) => void;
}

export const ReviewSalarySlipsModal: React.FC<ReviewSalarySlipsModalProps> = ({
  isOpen,
  onClose,
  year,
  month,
  monthName,
  onPreviewSlip,
}) => {
  const { data: slips = [], isLoading } = useRunSalarySlipsQuery(year, month, isOpen);
  const releaseMutation = useReleaseSalarySlipsMutation();
  const [selectedEmpIds, setSelectedEmpIds] = useState<number[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const generatedSlips = slips.filter((s) => s.slip_status === 'GENERATED');

  useEffect(() => {
    if (isOpen && generatedSlips.length > 0) {
      setSelectedEmpIds(generatedSlips.map((s) => s.emp_id));
      setErrorMsg(null);
    }
  }, [isOpen, slips.length]);

  if (!isOpen) return null;

  const handlePublish = async () => {
    setErrorMsg(null);
    if (selectedEmpIds.length === 0) {
      setErrorMsg('Select at least one generated salary slip to publish.');
      return;
    }
    try {
      const res = await releaseMutation.mutateAsync({
        year,
        month,
        emp_ids: selectedEmpIds,
      });
      alert(res.message || `Published ${res.released_count ?? selectedEmpIds.length} salary slip(s).`);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to publish salary slips.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-5xl w-full max-h-[88vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Review &amp; Publish Salary Slips — {monthName}
              </h3>
              <p className="text-xs text-slate-500">
                Preview generated salary slips before making them visible to employees.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          {isLoading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Spinner className="w-5 h-5 text-blue-600" />
              <span>Loading generated slips...</span>
            </div>
          ) : slips.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500">
              No employees found in this payroll run.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-3 py-3 w-10 text-center">
                      <input
                        type="checkbox"
                        aria-label="Select all generated slips"
                        checked={
                          generatedSlips.length > 0 &&
                          generatedSlips.every((s) => selectedEmpIds.includes(s.emp_id))
                        }
                        onChange={(e) =>
                          setSelectedEmpIds(
                            e.target.checked ? generatedSlips.map((s) => s.emp_id) : [],
                          )
                        }
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                    </th>
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-4 py-3">Slip Number</th>
                    <th className="px-4 py-3">Template</th>
                    <th className="px-4 py-3 text-right">Net Pay</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {slips.map((s) => {
                    const isGenerated = s.slip_status === 'GENERATED';
                    const isReleased = s.slip_status === 'RELEASED';
                    return (
                      <tr key={s.emp_id} className="hover:bg-slate-50/60">
                        <td className="px-3 py-3 text-center">
                          <input
                            type="checkbox"
                            disabled={!isGenerated}
                            checked={selectedEmpIds.includes(s.emp_id)}
                            onChange={(e) =>
                              setSelectedEmpIds((prev) =>
                                e.target.checked
                                  ? [...prev, s.emp_id]
                                  : prev.filter((id) => id !== s.emp_id),
                              )
                            }
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-30"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{s.employee_name}</p>
                          <p className="text-[11px] text-slate-400">{s.employee_code}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-600">
                          {s.slip_number || '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {s.template_name || (s.slip_number ? 'Default Format' : '—')}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-900">
                          ₹{s.net_salary.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="px-4 py-3">
                          {isReleased ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                              <CheckCircle2 className="w-3 h-3" />
                              Released
                            </span>
                          ) : isGenerated ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-semibold">
                              Pending Review
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 font-semibold">
                              Not Generated
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {s.slip_number && (
                            <button
                              type="button"
                              onClick={() => onPreviewSlip(s.emp_id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-50"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Preview</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <span className="text-xs text-slate-600">
            {selectedEmpIds.length} of {generatedSlips.length} pending slip(s) selected to publish
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Close
            </button>
            <button
              type="button"
              disabled={releaseMutation.isPending || selectedEmpIds.length === 0}
              onClick={handlePublish}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {releaseMutation.isPending ? (
                <Spinner className="w-3.5 h-3.5" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>Publish Selected Slips</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
