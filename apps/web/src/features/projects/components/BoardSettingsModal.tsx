import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import {
  DEFAULT_BOARD_CARD_FIELDS,
  updateBoardSettings,
  type BoardCardField,
  type BoardQuickFilter,
  type BoardSettings,
  type BoardSwimlane,
} from '../api/board-settings.api';
import {
  J_BTN_PRIMARY,
  J_BTN_SUBTLE,
  J_INPUT,
  J_LABEL,
  JBanner,
  JiraModal,
} from '@/shared/ui/JiraModal';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { parseApiError } from '@/shared/utils/api-error';

interface BoardSettingsModalProps {
  projectId: number;
  settings: BoardSettings;
  columns: ReadonlyArray<{ stage: string; label: string }>;
  epics?: Array<{ epic_id: number; epic_key: string; name: string }>;
  members?: Array<{ employee_id: number; name: string }>;
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (next: BoardSettings) => void;
}

const SWIMLANE_OPTIONS: Array<{ value: BoardSwimlane; label: string; hint: string }> = [
  { value: 'none', label: 'None', hint: 'Standard flat columns' },
  { value: 'epic', label: 'Epics', hint: 'Group rows by epic ("No epic" at bottom)' },
  { value: 'assignee', label: 'Assignees', hint: 'Group rows by assignee ("Unassigned" at bottom)' },
  { value: 'priority', label: 'Priority', hint: 'Group rows from Highest to Low' },
];

const CARD_FIELD_OPTIONS: Array<{ value: BoardCardField; label: string }> = [
  { value: 'story_points', label: 'Story points' },
  { value: 'labels', label: 'Labels' },
  { value: 'epic', label: 'Epic' },
  { value: 'due_date', label: 'Due date' },
  { value: 'fix_version', label: 'Fix version' },
  { value: 'components', label: 'Components' },
  { value: 'priority', label: 'Priority' },
  { value: 'assignee', label: 'Assignee' },
];

export const BoardSettingsModal: React.FC<BoardSettingsModalProps> = ({
  projectId,
  settings,
  columns,
  epics = [],
  members = [],
  isOpen,
  onClose,
  onSaved,
}) => {
  const qc = useQueryClient();
  const [swimlane, setSwimlane] = useState<BoardSwimlane>(settings.swimlane);
  const [wipLimits, setWipLimits] = useState<Record<string, string>>({});
  const [cardFields, setCardFields] = useState<BoardCardField[]>(settings.card_fields);
  const [quickFilters, setQuickFilters] = useState<BoardQuickFilter[]>(settings.quick_filters);

  // New quick filter draft
  const [qfName, setQfName] = useState('');
  const [qfPriority, setQfPriority] = useState('');
  const [qfType, setQfType] = useState('');
  const [qfAssignee, setQfAssignee] = useState('');
  const [qfEpic, setQfEpic] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSwimlane(settings.swimlane || 'none');
    const wipStr: Record<string, string> = {};
    for (const col of columns) {
      const val = settings.wip_limits?.[col.stage];
      wipStr[col.stage] = val != null && val > 0 ? String(val) : '';
    }
    setWipLimits(wipStr);
    setCardFields(
      settings.card_fields?.length ? settings.card_fields : [...DEFAULT_BOARD_CARD_FIELDS],
    );
    setQuickFilters(settings.quick_filters ?? []);
    setQfName('');
    setQfPriority('');
    setQfType('');
    setQfAssignee('');
    setQfEpic('');
    setError(null);
  }, [isOpen, settings, columns]);

  if (!isOpen) return null;

  const toggleField = (field: BoardCardField) => {
    setCardFields((cur) =>
      cur.includes(field) ? cur.filter((f) => f !== field) : [...cur, field],
    );
  };

  const addQuickFilter = () => {
    const name = qfName.trim();
    if (!name) return;
    const criteria: Record<string, unknown> = {};
    if (qfPriority) criteria.priority = qfPriority;
    if (qfType) criteria.issue_type = qfType;
    if (qfAssignee) criteria.assignee_id = Number(qfAssignee);
    if (qfEpic) criteria.epic_id = Number(qfEpic);
    setQuickFilters((cur) => [
      ...cur,
      { id: `qf_${Date.now()}_${cur.length + 1}`, name, criteria },
    ]);
    setQfName('');
    setQfPriority('');
    setQfType('');
    setQfAssignee('');
    setQfEpic('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const parsedWip: Record<string, number | null> = {};
      for (const col of columns) {
        const raw = (wipLimits[col.stage] ?? '').trim();
        if (!raw) continue;
        const n = Number(raw);
        if (!Number.isInteger(n) || n < 1 || n > 999) {
          setError(`WIP limit for "${col.label}" must be a whole number between 1 and 999.`);
          setSaving(false);
          return;
        }
        parsedWip[col.stage] = n;
      }

      const saved = await updateBoardSettings(projectId, {
        swimlane,
        wip_limits: parsedWip,
        card_fields: cardFields,
        quick_filters: quickFilters,
      });

      await qc.invalidateQueries({ queryKey: ['project-board-settings', projectId] });
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setError(parseApiError(err, 'Could not save board settings.').message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <JiraModal
      onClose={onClose}
      title="Board settings"
      size="lg"
      onSubmit={handleSave}
      footer={
        <>
          <button type="button" onClick={onClose} className={J_BTN_SUBTLE}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            data-testid="board-settings-save-btn"
            className={J_BTN_PRIMARY}
          >
            {saving ? 'Saving…' : 'Save settings'}
          </button>
        </>
      }
    >
      <div className="space-y-6">
        {error && <JBanner tone="error">{error}</JBanner>}

        {/* Swimlanes */}
        <section data-testid="board-settings-swimlane">
          <label className={J_LABEL}>Swimlanes</label>
          <SearchSelect
            value={swimlane}
            onChange={(v) => setSwimlane((v as BoardSwimlane) || 'none')}
            options={SWIMLANE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          />
          <p className="mt-1 text-[12px] text-[#5E6C84]">
            {SWIMLANE_OPTIONS.find((o) => o.value === swimlane)?.hint}
          </p>
        </section>

        {/* Column WIP Limits */}
        <section>
          <label className={J_LABEL}>Column WIP limits</label>
          <p className="mb-2 text-[12px] text-[#5E6C84]">
            Column headers turn red when issue count exceeds the limit (warning only, never blocks moves).
          </p>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {columns.map((col) => (
              <div key={col.stage} className="rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] p-2">
                <label
                  htmlFor={`wip-${col.stage}`}
                  className="block truncate text-[11px] font-semibold uppercase tracking-wide text-[#5E6C84]"
                >
                  {col.label}
                </label>
                <input
                  id={`wip-${col.stage}`}
                  type="number"
                  min={1}
                  max={999}
                  placeholder="No limit"
                  value={wipLimits[col.stage] ?? ''}
                  onChange={(e) =>
                    setWipLimits((cur) => ({ ...cur, [col.stage]: e.target.value }))
                  }
                  data-testid={`wip-input-${col.stage}`}
                  className={`${J_INPUT} mt-1 h-8`}
                />
              </div>
            ))}
          </div>
        </section>

        {/* Card Fields */}
        <section>
          <label className={J_LABEL}>Card fields</label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {CARD_FIELD_OPTIONS.map((f) => {
              const checked = cardFields.includes(f.value);
              return (
                <label
                  key={f.value}
                  className="flex cursor-pointer items-center gap-2 rounded-[3px] border border-[#DFE1E6] bg-white px-2.5 py-2 text-[13px] text-[#172B4D] hover:bg-[#FAFBFC]"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleField(f.value)}
                    className="h-4 w-4 rounded border-[#DFE1E6] text-[#0052CC]"
                  />
                  <span>{f.label}</span>
                </label>
              );
            })}
          </div>
        </section>

        {/* Custom Quick Filters */}
        <section>
          <label className={J_LABEL}>Custom quick filters</label>
          {quickFilters.length > 0 && (
            <ul className="mb-3 space-y-1.5">
              {quickFilters.map((qf) => (
                <li
                  key={qf.id}
                  className="flex items-center justify-between gap-2 rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] px-3 py-1.5 text-[13px]"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-[#172B4D]">{qf.name}</span>
                    <span className="ml-2 text-[11px] text-[#5E6C84]">
                      {Object.entries(qf.criteria)
                        .map(([k, v]) => `${k}: ${String(v)}`)
                        .join(' · ') || 'All issues'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setQuickFilters((cur) => cur.filter((item) => item.id !== qf.id))
                    }
                    className="rounded p-1 text-[#5E6C84] hover:bg-[#FFEBE6] hover:text-[#BF2600]"
                    aria-label={`Remove ${qf.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] p-3 space-y-2.5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="text"
                value={qfName}
                onChange={(e) => setQfName(e.target.value)}
                maxLength={60}
                placeholder="Filter name (e.g. High Bugs)"
                data-testid="quick-filter-name-input"
                className={`${J_INPUT} h-8`}
              />
              <SearchSelect
                value={qfPriority}
                onChange={setQfPriority}
                placeholder="Any priority"
                options={[
                  { value: '', label: 'Any priority' },
                  { value: 'critical', label: 'Highest' },
                  { value: 'high', label: 'High' },
                  { value: 'medium', label: 'Medium' },
                  { value: 'low', label: 'Low' },
                ]}
              />
              <SearchSelect
                value={qfType}
                onChange={setQfType}
                placeholder="Any type"
                options={[
                  { value: '', label: 'Any type' },
                  { value: 'story', label: 'Story' },
                  { value: 'task', label: 'Task' },
                  { value: 'bug', label: 'Bug' },
                ]}
              />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <SearchSelect
                value={qfAssignee}
                onChange={setQfAssignee}
                placeholder="Any assignee"
                options={[
                  { value: '', label: 'Any assignee' },
                  ...members.map((m) => ({ value: String(m.employee_id), label: m.name })),
                ]}
              />
              <SearchSelect
                value={qfEpic}
                onChange={setQfEpic}
                placeholder="Any epic"
                options={[
                  { value: '', label: 'Any epic' },
                  ...epics.map((ep) => ({
                    value: String(ep.epic_id),
                    label: `${ep.epic_key} · ${ep.name}`,
                  })),
                ]}
              />
              <button
                type="button"
                onClick={addQuickFilter}
                disabled={!qfName.trim()}
                data-testid="add-quick-filter-btn"
                className={`${J_BTN_SUBTLE} h-8 justify-center`}
              >
                <Plus className="h-3.5 w-3.5" />
                Add quick filter
              </button>
            </div>
          </div>
        </section>
      </div>
    </JiraModal>
  );
};
