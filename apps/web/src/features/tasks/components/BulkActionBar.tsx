import React from 'react';
import { Layers, Pencil, Trash2, X } from 'lucide-react';

interface BulkActionBarProps {
  selectedCount: number;
  maxLimit?: number;
  canDelete?: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onClear: () => void;
}

export const BulkActionBar: React.FC<BulkActionBarProps> = ({
  selectedCount,
  maxLimit = 200,
  canDelete = true,
  onEdit,
  onDelete,
  onClear,
}) => {
  if (selectedCount <= 0) return null;

  return (
    <div
      role="region"
      aria-label="Bulk selection actions"
      className="fixed bottom-4 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 flex-wrap items-center justify-between gap-2 rounded-lg border border-[#0747A6]/20 bg-[#172B4D] px-3.5 py-2.5 text-white shadow-[0_12px_28px_-4px_rgba(9,30,66,0.45)]"
    >
      <div className="flex items-center gap-2.5">
        <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-[color:var(--ac-main,#0052CC)] px-2.5 text-[12px] font-bold">
          <Layers className="h-3.5 w-3.5" />
          {selectedCount} selected
        </span>
        {selectedCount >= maxLimit && (
          <span className="text-[11px] text-[#FFAB00]">Max {maxLimit} per batch</span>
        )}
        <button
          type="button"
          onClick={onClear}
          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[3px] px-2 text-[12px] font-medium text-slate-300 hover:bg-white/10 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
          Clear
        </button>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onEdit}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[3px] bg-[color:var(--ac-main,#0052CC)] px-3 text-[13px] font-medium text-white transition hover:bg-[color:var(--ac-hover,#0065FF)]"
        >
          <Pencil className="h-3.5 w-3.5" />
          Bulk edit
        </button>
        {canDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[3px] bg-[#DE350B] px-3 text-[13px] font-medium text-white transition hover:bg-[#BF2600]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        )}
      </div>
    </div>
  );
};
