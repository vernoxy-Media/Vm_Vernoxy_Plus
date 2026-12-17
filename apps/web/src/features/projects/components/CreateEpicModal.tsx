import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  JBanner,
  JField,
  J_BTN_PRIMARY,
  J_BTN_SUBTLE,
  J_INPUT,
  JiraModal,
} from '@/shared/ui/JiraModal';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import {
  createProjectEpic,
  updateProjectEpic,
  type EpicStatusCategory,
  type ProjectEpicItem,
} from '@/features/tasks/api/project-epics.api';
import { EPIC_COLORS, EPIC_STATUS_META } from '@/features/tasks/utils/epic';

export interface CreateEpicModalProps {
  isOpen: boolean;
  projectId: number;
  initialEpic?: ProjectEpicItem | null;
  members?: Array<{ emp_id: number; name: string }>;
  onClose: () => void;
  onSaved: (epic: ProjectEpicItem) => void;
}

export const CreateEpicModal: React.FC<CreateEpicModalProps> = ({
  isOpen,
  projectId,
  initialEpic,
  members = [],
  onClose,
  onSaved,
}) => {
  const isEdit = Boolean(initialEpic);
  const [name, setName] = useState('');
  const [summary, setSummary] = useState('');
  const [color, setColor] = useState<string>('#6554C0');
  const [statusCategory, setStatusCategory] = useState<EpicStatusCategory>('todo');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [ownerEmpId, setOwnerEmpId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName(initialEpic?.name ?? '');
    setSummary(initialEpic?.summary ?? '');
    setColor(initialEpic?.color ?? '#6554C0');
    setStatusCategory(initialEpic?.status_category ?? 'todo');
    setStartDate(initialEpic?.start_date ? initialEpic.start_date.slice(0, 10) : '');
    setDueDate(initialEpic?.due_date ? initialEpic.due_date.slice(0, 10) : '');
    setOwnerEmpId(initialEpic?.owner_emp_id ? String(initialEpic.owner_emp_id) : '');
    setError(null);
  }, [isOpen, initialEpic]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Epic name is required.');
      return;
    }
    if (startDate && dueDate && startDate > dueDate) {
      setError('Start date cannot be after due date.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: cleanName,
        summary: summary.trim() || null,
        color,
        status_category: statusCategory,
        start_date: startDate || null,
        due_date: dueDate || null,
        owner_emp_id: ownerEmpId ? Number(ownerEmpId) : null,
      };
      const saved = isEdit
        ? await updateProjectEpic(projectId, initialEpic!.epic_id, payload)
        : await createProjectEpic(projectId, payload);
      onSaved(saved);
      onClose();
    } catch (err: any) {
      setError(err?.detail || err?.message || 'Could not save epic.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <JiraModal
      title={isEdit ? `Edit Epic · ${initialEpic!.epic_key}` : 'Create Epic'}
      onClose={onClose}
      onSubmit={handleSubmit}
      footer={
        <>
          <button type="button" onClick={onClose} className={J_BTN_SUBTLE} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className={J_BTN_PRIMARY} disabled={saving}>
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {isEdit ? 'Save epic' : 'Create epic'}
          </button>
        </>
      }
    >
      {error && <JBanner tone="error">{error}</JBanner>}

      <JField label="Epic name" required htmlFor="epic-name">
        <input
          id="epic-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={150}
          placeholder="e.g. Authentication & SSO"
          className={J_INPUT}
          autoFocus
        />
      </JField>

      <JField label="Summary" optional htmlFor="epic-summary">
        <textarea
          id="epic-summary"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          rows={3}
          maxLength={5000}
          placeholder="Scope, goals, or milestone summary"
          className={J_INPUT}
        />
      </JField>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <JField label="Status">
          <SearchSelect
            aria-label="Epic status"
            value={statusCategory}
            onChange={(v) => setStatusCategory((v as EpicStatusCategory) || 'todo')}
            options={(Object.keys(EPIC_STATUS_META) as EpicStatusCategory[]).map((k) => ({
              value: k,
              label: EPIC_STATUS_META[k].label,
            }))}
            buttonClassName={J_INPUT}
          />
        </JField>

        <JField label="Owner" optional>
          <SearchSelect
            aria-label="Epic owner"
            value={ownerEmpId}
            onChange={setOwnerEmpId}
            options={members.map((m) => ({ value: String(m.emp_id), label: m.name }))}
            placeholder="Unassigned"
            clearable
            buttonClassName={J_INPUT}
          />
        </JField>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <JField label="Start date" optional htmlFor="epic-start">
          <input
            id="epic-start"
            type="date"
            value={startDate}
            max={dueDate || undefined}
            onChange={(e) => setStartDate(e.target.value)}
            className={J_INPUT}
          />
        </JField>

        <JField label="Due date" optional htmlFor="epic-due">
          <input
            id="epic-due"
            type="date"
            value={dueDate}
            min={startDate || undefined}
            onChange={(e) => setDueDate(e.target.value)}
            className={J_INPUT}
          />
        </JField>
      </div>

      <JField label="Color">
        <div className="flex flex-wrap items-center gap-2">
          {EPIC_COLORS.map((hex) => {
            const active = color.toUpperCase() === hex.toUpperCase();
            return (
              <button
                key={hex}
                type="button"
                aria-label={`Color ${hex}`}
                aria-pressed={active}
                onClick={() => setColor(hex)}
                style={{ backgroundColor: hex }}
                className={`h-7 w-7 cursor-pointer rounded-[3px] transition ${
                  active ? 'ring-2 ring-[#0052CC] ring-offset-2' : 'opacity-85 hover:opacity-100'
                }`}
              />
            );
          })}
        </div>
      </JField>
    </JiraModal>
  );
};
