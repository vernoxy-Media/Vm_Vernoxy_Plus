import React, { useState } from 'react';
import { Check, Clock, Pencil, X } from 'lucide-react';
import {
  computeTimeTrackingBarModel,
  formatMinutesJiraCompact,
  parseQuickDurationMinutes,
  type CategoryBreakdownMinutes,
} from './time-tracking-bar.utils';

export interface TimeTrackingBarProps {
  loggedMinutes: number;
  originalMinutes: number | null | undefined;
  remainingEstimateMinutes: number | null | undefined;
  qaEstimateMinutes?: number | null | undefined;
  categories?: Partial<CategoryBreakdownMinutes>;
  hasSubTasks?: boolean;
  /** False when "Include sub-tasks" is off: the figures are the parent's own. */
  subTasksIncluded?: boolean;
  canEditOriginalRemaining?: boolean;
  canEditQa?: boolean;
  isCompleted?: boolean;
  hoursPerDay?: number;
  daysPerWeek?: number;
  onBarClick?: () => void;
  onSaveEstimate?: (patch: {
    allocated_minutes?: number | null;
    remaining_estimate_minutes?: number | null;
    qa_estimate_minutes?: number | null;
  }) => Promise<void>;
}

type EditingField = 'original' | 'remaining' | 'qa' | null;

export const TimeTrackingBar: React.FC<TimeTrackingBarProps> = ({
  loggedMinutes,
  originalMinutes,
  remainingEstimateMinutes,
  qaEstimateMinutes,
  categories,
  hasSubTasks = false,
  subTasksIncluded = true,
  canEditOriginalRemaining = false,
  canEditQa = false,
  isCompleted = false,
  hoursPerDay = 8,
  daysPerWeek = 5,
  onBarClick,
  onSaveEstimate,
}) => {
  const [editing, setEditing] = useState<EditingField>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const model = computeTimeTrackingBarModel({
    loggedMinutes,
    originalMinutes,
    remainingEstimateMinutes,
    qaEstimateMinutes,
    categories,
    hoursPerDay,
    daysPerWeek,
  });

  const fmt = (m: number) => formatMinutesJiraCompact(m, hoursPerDay, daysPerWeek);

  const startEdit = (field: Exclude<EditingField, null>) => {
    setError(null);
    setEditing(field);
    if (field === 'original') {
      setDraft(model.originalMinutes != null ? fmt(model.originalMinutes) : '');
    } else if (field === 'remaining') {
      setDraft(
        model.explicitRemainingMinutes != null
          ? fmt(model.explicitRemainingMinutes)
          : model.originalMinutes != null
            ? fmt(model.remainingMinutes)
            : '',
      );
    } else {
      setDraft(model.qaEstimateMinutes != null ? fmt(model.qaEstimateMinutes) : '');
    }
  };

  const cancelEdit = () => {
    setEditing(null);
    setError(null);
    setDraft('');
  };

  const commitEdit = async (field: Exclude<EditingField, null>) => {
    if (!onSaveEstimate) {
      cancelEdit();
      return;
    }

    const parsed = parseQuickDurationMinutes(draft, {
      allowZero: field !== 'original',
      maxMinutes: field === 'remaining' ? 144000 : 14400,
      hoursPerDay,
      daysPerWeek,
    });
    if (!parsed.valid) {
      setError(parsed.error ?? 'Invalid duration');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (field === 'original') {
        await onSaveEstimate({ allocated_minutes: parsed.minutes });
      } else if (field === 'remaining') {
        await onSaveEstimate({ remaining_estimate_minutes: parsed.minutes });
      } else {
        await onSaveEstimate({ qa_estimate_minutes: parsed.minutes });
      }
      setEditing(null);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Could not update estimate';
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const renderEstimateRow = (opts: {
    field: Exclude<EditingField, null>;
    label: string;
    valueText: string;
    canEdit: boolean;
    readOnlyHint?: string;
  }) => {
    const isEditing = editing === opts.field;
    return (
      <div className="flex items-center justify-between gap-2 text-[13px]">
        <dt className="text-[#5E6C84]">{opts.label}</dt>
        <dd className="flex items-center gap-1.5 font-medium tabular-nums text-[#172B4D]">
          {isEditing ? (
            <form
              className="flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                void commitEdit(opts.field);
              }}
            >
              <input
                type="text"
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') cancelEdit();
                }}
                placeholder="e.g. 2h 30m"
                aria-label={`${opts.label} input`}
                disabled={saving}
                className="h-7 w-24 rounded-[3px] border border-[#4C9AFF] bg-white px-2 text-[12px] font-medium text-[#172B4D] outline-none"
              />
              <button
                type="submit"
                disabled={saving}
                aria-label={`Save ${opts.label}`}
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[3px] bg-[#0052CC] text-white hover:bg-[#0747A6] disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={cancelEdit}
                aria-label={`Cancel ${opts.label}`}
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[3px] bg-[#F4F5F7] text-[#42526E] hover:bg-[#EBECF0]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </form>
          ) : (
            <>
              <span>{opts.valueText}</span>
              {opts.readOnlyHint && (
                <span className="text-[11px] font-normal text-[#5E6C84]">{opts.readOnlyHint}</span>
              )}
              {opts.canEdit && onSaveEstimate && !isCompleted && (
                <button
                  type="button"
                  onClick={() => startEdit(opts.field)}
                  aria-label={`Edit ${opts.label}`}
                  className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-[3px] text-[#5E6C84] hover:bg-[#EBECF0] hover:text-[#172B4D]"
                >
                  <Pencil className="h-3 w-3" />
                </button>
              )}
            </>
          )}
        </dd>
      </div>
    );
  };

  return (
    <div className="space-y-3" data-testid="time-tracking-bar">
      <div className="flex items-center gap-2">
        <Clock className="h-4 w-4 shrink-0 text-[#5E6C84]" />
        <button
          type="button"
          onClick={onBarClick}
          disabled={!onBarClick}
          title={onBarClick ? 'Click to log work' : undefined}
          aria-label={onBarClick ? 'Time tracking progress bar, click to log work' : 'Time tracking progress bar'}
          className={`flex h-2.5 flex-1 overflow-hidden rounded-full bg-[#DFE1E6] ${
            onBarClick ? 'cursor-pointer hover:ring-2 hover:ring-[#4C9AFF]/40' : 'cursor-default'
          }`}
        >
          {model.loggedPct > 0 && (
            <span
              style={{ width: `${model.loggedPct}%` }}
              className={`h-full transition-all ${
                model.isOverEstimate ? 'bg-[#DE350B]' : 'bg-[color:var(--ac-main,#0052CC)]'
              }`}
            />
          )}
          {model.remainingPct > 0 && model.originalMinutes !== null && (
            <span
              style={{ width: `${model.remainingPct}%` }}
              className="h-full bg-[#C1C7D0] transition-all"
            />
          )}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[12px] font-medium text-[#42526E] tabular-nums">{model.summaryText}</span>
        {model.isOverEstimate && (
          <span
            className="inline-flex items-center rounded-[3px] bg-[#FFEBE6] px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.01em] text-[#BF2600]"
            data-testid="over-estimate-badge"
          >
            Over estimate (+{fmt(model.overByMinutes)})
          </span>
        )}
      </div>

      {error && (
        <p className="rounded-[3px] bg-[#FFEBE6] px-2 py-1 text-[12px] text-[#BF2600]" role="alert">
          {error}
        </p>
      )}

      <dl className="space-y-1.5 border-t border-[#DFE1E6] pt-2.5">
        {renderEstimateRow({
          field: 'original',
          label: 'Original estimate',
          valueText: model.originalMinutes != null ? fmt(model.originalMinutes) : 'None',
          canEdit: canEditOriginalRemaining && !hasSubTasks,
          readOnlyHint: hasSubTasks ? (subTasksIncluded ? '(sum of sub-tasks)' : '(set on sub-tasks)') : undefined,
        })}
        {renderEstimateRow({
          field: 'remaining',
          label: 'Remaining estimate',
          valueText:
            model.originalMinutes != null || model.explicitRemainingMinutes != null
              ? fmt(model.remainingMinutes)
              : '0m',
          canEdit: canEditOriginalRemaining,
        })}
        {renderEstimateRow({
          field: 'qa',
          label: 'QA estimate',
          valueText: model.qaEstimateMinutes != null ? fmt(model.qaEstimateMinutes) : 'None',
          canEdit: canEditQa,
        })}
      </dl>

      <dl className="space-y-1 border-t border-[#DFE1E6] pt-2.5 text-[12px]" aria-label="Time logged by category">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-[#5E6C84]">Development</dt>
          <dd className="font-medium tabular-nums text-[#172B4D]">{fmt(model.categories.development_minutes)}</dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-[#5E6C84]">QA</dt>
          <dd className="font-medium tabular-nums text-[#172B4D]">
            {fmt(model.categories.qa_minutes)}
            {model.qaEstimateMinutes != null && (
              <span className="ml-1 text-[11px] font-normal text-[#5E6C84]">
                / {fmt(model.qaEstimateMinutes)} est
              </span>
            )}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-[#5E6C84]">Rework / bug-fix</dt>
          <dd className="font-medium tabular-nums text-[#172B4D]">{fmt(model.categories.bug_fix_minutes)}</dd>
        </div>
      </dl>
    </div>
  );
};
