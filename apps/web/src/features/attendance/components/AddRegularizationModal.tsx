import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { localToday } from '@/shared/utils/schedule.utils';
import { RegularizationForm } from './RegularizationForm';

interface AddRegularizationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
  initialDate?: string;
  /** The employee the request is for (administrators filing on somebody's behalf) */
  empId?: number | null;
  employeeName?: string;
}

/** The regularization form in a panel from the right; on a phone it fills the screen. */
export const AddRegularizationModal: React.FC<AddRegularizationModalProps> = ({ isOpen, onClose, onSuccess, initialDate, empId, employeeName }) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  const date = initialDate || localToday();

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Request regularization" className="fixed inset-0 z-[100]">
      <div onClick={onClose} className="absolute inset-0 bg-slate-900/40 animate-in fade-in duration-200" />
      <div className="absolute inset-y-0 right-0 flex w-full flex-col bg-white shadow-2xl animate-in slide-in-from-right duration-200 sm:max-w-[460px]">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">Request regularization</h2>
            <p className="mt-0.5 truncate text-xs text-slate-500">{employeeName ? `For ${employeeName}` : 'Correct a missing or wrong punch'}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
        <RegularizationForm
          key={`${empId ?? 'me'}-${date}`}
          initialDate={date}
          empId={empId}
          onCancel={onClose}
          onSuccess={(message) => {
            onSuccess(message);
            onClose();
          }}
        />
      </div>
    </div>,
    document.body,
  );
};
