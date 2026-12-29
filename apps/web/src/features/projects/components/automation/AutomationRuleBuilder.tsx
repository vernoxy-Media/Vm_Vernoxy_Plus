import React, { useState } from 'react';
import {
  CheckCircle2,
  GitBranch,
  Plus,
  Settings2,
  Trash2,
  Zap,
} from 'lucide-react';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import type {
  AutomationActionType,
  AutomationConditionType,
  AutomationRuleDefinition,
  AutomationRuleItem,
  AutomationTriggerType,
} from '../../api/automation.api';
import {
  ACTION_OPTIONS,
  CONDITION_OPTIONS,
  JIRA_SELECT_BTN,
  PRIORITY_OPTIONS,
  SMART_VALUE_TOKENS,
  STAGE_OPTIONS,
  TRIGGER_OPTIONS,
  validateRuleClient,
} from '../../utils/automation';

interface MemberOption {
  emp_id: number;
  name: string;
}

interface LabelOption {
  label_id: number;
  name: string;
}

interface CustomFieldOption {
  field_id: number;
  name: string;
  field_type: string;
}

interface AutomationRuleBuilderProps {
  initialRule?: AutomationRuleItem | null;
  initialDefinition?: AutomationRuleDefinition;
  initialName?: string;
  members: MemberOption[];
  labels: LabelOption[];
  customFields: CustomFieldOption[];
  saving: boolean;
  onSave: (payload: {
    name: string;
    description: string | null;
    is_enabled: boolean;
    allow_other_rules: boolean;
    notify_owner_on_error: boolean;
    definition: AutomationRuleDefinition;
  }) => Promise<void>;
  onCancel: () => void;
}

type SelectedNode =
  | { kind: 'trigger' }
  | { kind: 'condition'; index: number }
  | { kind: 'action'; index: number }
  | { kind: 'details' };

const DEFAULT_DEF: AutomationRuleDefinition = {
  trigger: { type: 'status_changed', config: { fromStage: '', toStage: '' } },
  conditions: [],
  actions: [{ type: 'add_comment', config: { body: '' } }],
};

export const AutomationRuleBuilder: React.FC<AutomationRuleBuilderProps> = ({
  initialRule,
  initialDefinition,
  initialName,
  members,
  labels,
  customFields,
  saving,
  onSave,
  onCancel,
}) => {
  const [name, setName] = useState(initialRule?.name ?? initialName ?? 'New automation rule');
  const [description, setDescription] = useState(initialRule?.description ?? '');
  const [isEnabled, setIsEnabled] = useState(initialRule?.is_enabled ?? true);
  const [allowOtherRules, setAllowOtherRules] = useState(initialRule?.allow_other_rules ?? false);
  const [notifyOwnerOnError, setNotifyOwnerOnError] = useState(
    initialRule?.notify_owner_on_error ?? true,
  );
  const [definition, setDefinition] = useState<AutomationRuleDefinition>(
    initialRule?.definition ?? initialDefinition ?? DEFAULT_DEF,
  );
  const [selected, setSelected] = useState<SelectedNode>({ kind: 'trigger' });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const memberOptions = members.map((m) => ({ value: String(m.emp_id), label: m.name }));
  const labelOptions = labels.map((l) => ({ value: String(l.label_id), label: l.name }));
  const fieldKeyOptions = [
    { value: 'assignee', label: 'Assignee' },
    { value: 'priority', label: 'Priority' },
    { value: 'labels', label: 'Labels' },
    { value: 'sprint', label: 'Sprint' },
    { value: 'due_date', label: 'Due date' },
    { value: 'story_points', label: 'Story points' },
    { value: 'issue_type', label: 'Issue type' },
    ...customFields.map((cf) => ({ value: `cf:${cf.field_id}`, label: `Custom: ${cf.name}` })),
  ];

  const handleSave = async (enableOverride?: boolean) => {
    const err = validateRuleClient(name, definition);
    if (err) {
      setErrorMsg(err);
      return;
    }
    setErrorMsg(null);
    await onSave({
      name: name.trim(),
      description: description.trim() || null,
      is_enabled: enableOverride !== undefined ? enableOverride : isEnabled,
      allow_other_rules: allowOtherRules,
      notify_owner_on_error: notifyOwnerOnError,
      definition,
    });
  };

  const addCondition = () => {
    const nextIdx = definition.conditions.length;
    setDefinition((d) => ({
      ...d,
      conditions: [...d.conditions, { type: 'priority_is', config: { value: 'high' } }],
    }));
    setSelected({ kind: 'condition', index: nextIdx });
  };

  const addAction = () => {
    const nextIdx = definition.actions.length;
    setDefinition((d) => ({
      ...d,
      actions: [...d.actions, { type: 'add_comment', config: { body: '' } }],
    }));
    setSelected({ kind: 'action', index: nextIdx });
  };

  const updateCondition = (idx: number, patch: Partial<{ type: AutomationConditionType; config: Record<string, any> }>) => {
    setDefinition((d) => ({
      ...d,
      conditions: d.conditions.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    }));
  };

  const removeCondition = (idx: number) => {
    setDefinition((d) => ({
      ...d,
      conditions: d.conditions.filter((_, i) => i !== idx),
    }));
    setSelected({ kind: 'trigger' });
  };

  const updateAction = (idx: number, patch: Partial<{ type: AutomationActionType; config: Record<string, any> }>) => {
    setDefinition((d) => ({
      ...d,
      actions: d.actions.map((a, i) => (i === idx ? { ...a, ...patch } : a)),
    }));
  };

  const removeAction = (idx: number) => {
    if (definition.actions.length <= 1) return;
    setDefinition((d) => ({
      ...d,
      actions: d.actions.filter((_, i) => i !== idx),
    }));
    setSelected({ kind: 'action', index: 0 });
  };

  return (
    <div className="space-y-4">
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[3px] border border-[#DFE1E6] bg-white px-4 py-3">
        <div className="flex min-w-0 basis-full items-center gap-3 sm:basis-auto sm:flex-1">
          <button
            type="button"
            onClick={onCancel}
            className="shrink-0 rounded-[3px] border border-[#DFE1E6] bg-white px-2.5 py-1.5 text-[13px] font-medium text-[#42526E] hover:bg-[#F4F5F7]"
          >
            ← Rules
          </button>
          <input
            type="text"
            aria-label="Rule name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={150}
            className="h-8 min-w-0 flex-1 rounded-[3px] border border-transparent bg-transparent px-2 text-[16px] font-semibold text-[#172B4D] hover:border-[#DFE1E6] focus:border-[#0052CC] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] text-[#42526E]">
            <input
              type="checkbox"
              checked={isEnabled}
              onChange={(e) => setIsEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#0052CC]"
            />
            <span>Enabled</span>
          </label>
          <button
            type="button"
            onClick={() => setSelected({ kind: 'details' })}
            className={`inline-flex h-8 items-center gap-1.5 rounded-[3px] border px-2.5 text-[13px] font-medium ${
              selected.kind === 'details'
                ? 'border-[#0052CC] bg-[#DEEBFF] text-[#0052CC]'
                : 'border-[#DFE1E6] bg-white text-[#42526E] hover:bg-[#F4F5F7]'
            }`}
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>Rule details</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="h-8 rounded-[3px] bg-[#0052CC] px-3 text-[13px] font-semibold text-white hover:bg-[#0747A6] disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save rule'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-[3px] border border-[#FFBDAD] bg-[#FFEBE6] px-3 py-2 text-[13px] text-[#BF2600]">
          {errorMsg}
        </div>
      )}

      {/* Responsive two-column builder: vertical flow on left, editor on right */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Rail: Flow */}
        <div className="rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] p-4 lg:col-span-5">
          <div className="relative space-y-3">
            {/* Trigger Card */}
            <button
              type="button"
              onClick={() => setSelected({ kind: 'trigger' })}
              className={`w-full rounded-[3px] border-2 p-3 text-left transition ${
                selected.kind === 'trigger'
                  ? 'border-[#0052CC] bg-[#DEEBFF]/40'
                  : 'border-[#DFE1E6] bg-white hover:border-[#B3BAC5]'
              }`}
            >
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.04em] text-[#0052CC]">
                <Zap className="h-3.5 w-3.5" />
                <span>When</span>
              </div>
              <p className="mt-1 text-[14px] font-semibold text-[#172B4D]">
                {TRIGGER_OPTIONS.find((t) => t.value === definition.trigger.type)?.label}
              </p>
            </button>

            {/* Conditions */}
            {definition.conditions.map((cond, idx) => (
              <div key={idx} className="relative pl-4">
                <div className="absolute -top-3 left-4 h-3 w-0.5 bg-[#DFE1E6]" />
                <button
                  type="button"
                  onClick={() => setSelected({ kind: 'condition', index: idx })}
                  className={`w-full rounded-[3px] border-2 p-3 text-left transition ${
                    selected.kind === 'condition' && selected.index === idx
                      ? 'border-[#0052CC] bg-[#DEEBFF]/40'
                      : 'border-[#DFE1E6] bg-white hover:border-[#B3BAC5]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.04em] text-[#FF8B00]">
                      <GitBranch className="h-3.5 w-3.5" />
                      <span>If</span>
                    </span>
                    <span
                      role="button"
                      tabIndex={0}
                      aria-label={`Remove condition ${idx + 1}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeCondition(idx);
                      }}
                      className="rounded p-1 text-[#5E6C84] hover:bg-[#FFEBE6] hover:text-[#BF2600]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <p className="mt-1 text-[14px] font-semibold text-[#172B4D]">
                    {CONDITION_OPTIONS.find((c) => c.value === cond.type)?.label}
                  </p>
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={addCondition}
              className="inline-flex items-center gap-1 rounded-[3px] border border-dashed border-[#B3BAC5] bg-white px-2.5 py-1.5 text-[12px] font-medium text-[#42526E] hover:border-[#0052CC] hover:text-[#0052CC]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add condition</span>
            </button>

            {/* Actions */}
            {definition.actions.map((act, idx) => (
              <div key={idx} className="relative pl-4">
                <div className="absolute -top-3 left-4 h-3 w-0.5 bg-[#DFE1E6]" />
                <button
                  type="button"
                  onClick={() => setSelected({ kind: 'action', index: idx })}
                  className={`w-full rounded-[3px] border-2 p-3 text-left transition ${
                    selected.kind === 'action' && selected.index === idx
                      ? 'border-[#0052CC] bg-[#DEEBFF]/40'
                      : 'border-[#DFE1E6] bg-white hover:border-[#B3BAC5]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.04em] text-[#006644]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Then</span>
                    </span>
                    {definition.actions.length > 1 && (
                      <span
                        role="button"
                        tabIndex={0}
                        aria-label={`Remove action ${idx + 1}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeAction(idx);
                        }}
                        className="rounded p-1 text-[#5E6C84] hover:bg-[#FFEBE6] hover:text-[#BF2600]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[14px] font-semibold text-[#172B4D]">
                    {ACTION_OPTIONS.find((a) => a.value === act.type)?.label}
                  </p>
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={addAction}
              className="inline-flex items-center gap-1 rounded-[3px] border border-dashed border-[#B3BAC5] bg-white px-2.5 py-1.5 text-[12px] font-medium text-[#42526E] hover:border-[#0052CC] hover:text-[#0052CC]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add action</span>
            </button>
          </div>
        </div>

        {/* Right Panel: Selected Component Editor */}
        <div className="rounded-[3px] border border-[#DFE1E6] bg-white p-4 lg:col-span-7">
          {selected.kind === 'trigger' && (
            <div className="space-y-4">
              <h4 className="text-[15px] font-semibold text-[#172B4D]">Trigger configuration</h4>
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                  Trigger event
                </label>
                <SearchSelect
                  aria-label="Trigger event"
                  value={definition.trigger.type}
                  onChange={(v) => {
                    const nextType = v as AutomationTriggerType;
                    const defaultCfg =
                      nextType === 'scheduled'
                        ? { frequency: 'weekly', daysOfWeek: [1], timeIst: '09:00', runWithoutIssues: false }
                        : nextType === 'field_changed'
                          ? { fieldKey: 'priority' }
                          : {};
                    setDefinition((d) => ({ ...d, trigger: { type: nextType, config: defaultCfg } }));
                  }}
                  options={TRIGGER_OPTIONS}
                  buttonClassName={JIRA_SELECT_BTN}
                />
              </div>

              {definition.trigger.type === 'status_changed' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                      From status (optional)
                    </label>
                    <SearchSelect
                      aria-label="From status"
                      clearable
                      value={definition.trigger.config.fromStage ?? ''}
                      onChange={(v) =>
                        setDefinition((d) => ({
                          ...d,
                          trigger: { ...d.trigger, config: { ...d.trigger.config, fromStage: v || undefined } },
                        }))
                      }
                      options={STAGE_OPTIONS}
                      placeholder="Any status"
                      buttonClassName={JIRA_SELECT_BTN}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                      To status (optional)
                    </label>
                    <SearchSelect
                      aria-label="To status"
                      clearable
                      value={definition.trigger.config.toStage ?? ''}
                      onChange={(v) =>
                        setDefinition((d) => ({
                          ...d,
                          trigger: { ...d.trigger, config: { ...d.trigger.config, toStage: v || undefined } },
                        }))
                      }
                      options={STAGE_OPTIONS}
                      placeholder="Any status"
                      buttonClassName={JIRA_SELECT_BTN}
                    />
                  </div>
                </div>
              )}

              {definition.trigger.type === 'field_changed' && (
                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                    Field to watch
                  </label>
                  <SearchSelect
                    aria-label="Field to watch"
                    value={definition.trigger.config.fieldKey ?? 'priority'}
                    onChange={(v) =>
                      setDefinition((d) => ({
                        ...d,
                        trigger: { ...d.trigger, config: { ...d.trigger.config, fieldKey: v } },
                      }))
                    }
                    options={fieldKeyOptions}
                    buttonClassName={JIRA_SELECT_BTN}
                  />
                </div>
              )}

              {definition.trigger.type === 'scheduled' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                        Frequency
                      </label>
                      <SearchSelect
                        aria-label="Schedule frequency"
                        value={definition.trigger.config.frequency ?? 'daily'}
                        onChange={(v) =>
                          setDefinition((d) => ({
                            ...d,
                            trigger: {
                              ...d.trigger,
                              config: {
                                ...d.trigger.config,
                                frequency: v,
                                daysOfWeek: v === 'weekly' ? (d.trigger.config.daysOfWeek ?? [1]) : undefined,
                              },
                            },
                          }))
                        }
                        options={[
                          { value: 'daily', label: 'Daily' },
                          { value: 'weekly', label: 'Weekly' },
                        ]}
                        buttonClassName={JIRA_SELECT_BTN}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                        Time (IST)
                      </label>
                      <input
                        type="time"
                        aria-label="Schedule time IST"
                        value={definition.trigger.config.timeIst ?? '09:00'}
                        onChange={(e) =>
                          setDefinition((d) => ({
                            ...d,
                            trigger: { ...d.trigger, config: { ...d.trigger.config, timeIst: e.target.value } },
                          }))
                        }
                        className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D]"
                      />
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-2 text-[13px] text-[#42526E]">
                    <input
                      type="checkbox"
                      checked={Boolean(definition.trigger.config.runWithoutIssues)}
                      onChange={(e) =>
                        setDefinition((d) => ({
                          ...d,
                          trigger: {
                            ...d.trigger,
                            config: { ...d.trigger.config, runWithoutIssues: e.target.checked },
                          },
                        }))
                      }
                      className="h-4 w-4 accent-[#0052CC]"
                    />
                    <span>Run without issues (only notification actions allowed)</span>
                  </label>
                </div>
              )}
            </div>
          )}

          {selected.kind === 'condition' && definition.conditions[selected.index] && (
            <div className="space-y-4">
              <h4 className="text-[15px] font-semibold text-[#172B4D]">
                Condition #{selected.index + 1}
              </h4>
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                  Condition type
                </label>
                <SearchSelect
                  aria-label="Condition type"
                  value={definition.conditions[selected.index].type}
                  onChange={(v) =>
                    updateCondition(selected.index, {
                      type: v as AutomationConditionType,
                      config: {},
                    })
                  }
                  options={CONDITION_OPTIONS}
                  buttonClassName={JIRA_SELECT_BTN}
                />
              </div>

              {(definition.conditions[selected.index].type === 'status_is' ||
                definition.conditions[selected.index].type === 'status_is_not') && (
                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                    Status
                  </label>
                  <SearchSelect
                    aria-label="Condition status"
                    value={definition.conditions[selected.index].config.value ?? ''}
                    onChange={(v) => updateCondition(selected.index, { config: { value: v } })}
                    options={STAGE_OPTIONS}
                    buttonClassName={JIRA_SELECT_BTN}
                  />
                </div>
              )}

              {(definition.conditions[selected.index].type === 'priority_is' ||
                definition.conditions[selected.index].type === 'priority_is_not') && (
                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                    Priority
                  </label>
                  <SearchSelect
                    aria-label="Condition priority"
                    value={definition.conditions[selected.index].config.value ?? 'high'}
                    onChange={(v) => updateCondition(selected.index, { config: { value: v } })}
                    options={PRIORITY_OPTIONS}
                    buttonClassName={JIRA_SELECT_BTN}
                  />
                </div>
              )}

              {(definition.conditions[selected.index].type === 'assignee_is' ||
                definition.conditions[selected.index].type === 'initiator_is' ||
                definition.conditions[selected.index].type === 'initiator_is_not') && (
                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                    User
                  </label>
                  <SearchSelect
                    aria-label="Condition user"
                    value={String(definition.conditions[selected.index].config.empId ?? '')}
                    onChange={(v) => updateCondition(selected.index, { config: { empId: Number(v) } })}
                    options={memberOptions}
                    buttonClassName={JIRA_SELECT_BTN}
                  />
                </div>
              )}

              {definition.conditions[selected.index].type === 'label_contains' && (
                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                    Label
                  </label>
                  <SearchSelect
                    aria-label="Condition label"
                    value={String(definition.conditions[selected.index].config.labelId ?? '')}
                    onChange={(v) => updateCondition(selected.index, { config: { labelId: Number(v) } })}
                    options={labelOptions}
                    buttonClassName={JIRA_SELECT_BTN}
                  />
                </div>
              )}
            </div>
          )}

          {selected.kind === 'action' && definition.actions[selected.index] && (
            <div className="space-y-4">
              <h4 className="text-[15px] font-semibold text-[#172B4D]">
                Action #{selected.index + 1}
              </h4>
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                  Action type
                </label>
                <SearchSelect
                  aria-label="Action type"
                  value={definition.actions[selected.index].type}
                  onChange={(v) =>
                    updateAction(selected.index, {
                      type: v as AutomationActionType,
                      config:
                        v === 'assign_issue'
                          ? { mode: 'reporter' }
                          : v === 'send_notification'
                            ? { channels: ['in_app'], recipientMode: 'assignee', message: '' }
                            : {},
                    })
                  }
                  options={ACTION_OPTIONS}
                  buttonClassName={JIRA_SELECT_BTN}
                />
              </div>

              {definition.actions[selected.index].type === 'transition_issue' && (
                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                    Target status
                  </label>
                  <SearchSelect
                    aria-label="Target status"
                    value={definition.actions[selected.index].config.targetStage ?? 'requested'}
                    onChange={(v) =>
                      updateAction(selected.index, {
                        config: { ...definition.actions[selected.index].config, targetStage: v },
                      })
                    }
                    options={STAGE_OPTIONS.filter((s) => s.value !== 'in_progress')}
                    buttonClassName={JIRA_SELECT_BTN}
                  />
                </div>
              )}

              {definition.actions[selected.index].type === 'assign_issue' && (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                      Assign to
                    </label>
                    <SearchSelect
                      aria-label="Assign mode"
                      value={definition.actions[selected.index].config.mode ?? 'reporter'}
                      onChange={(v) =>
                        updateAction(selected.index, {
                          config: { mode: v },
                        })
                      }
                      options={[
                        { value: 'specific', label: 'Specific user' },
                        { value: 'reporter', label: 'Issue reporter' },
                        { value: 'initiator', label: 'Trigger initiator' },
                      ]}
                      buttonClassName={JIRA_SELECT_BTN}
                    />
                  </div>
                  {definition.actions[selected.index].config.mode === 'specific' && (
                    <div>
                      <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                        User
                      </label>
                      <SearchSelect
                        aria-label="Assignee user"
                        value={String(definition.actions[selected.index].config.empId ?? '')}
                        onChange={(v) =>
                          updateAction(selected.index, {
                            config: { ...definition.actions[selected.index].config, empId: Number(v) },
                          })
                        }
                        options={memberOptions}
                        buttonClassName={JIRA_SELECT_BTN}
                      />
                    </div>
                  )}
                </div>
              )}

              {(definition.actions[selected.index].type === 'add_label' ||
                definition.actions[selected.index].type === 'remove_label') && (
                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                    Label
                  </label>
                  <SearchSelect
                    aria-label="Action label"
                    value={String(definition.actions[selected.index].config.labelId ?? '')}
                    onChange={(v) =>
                      updateAction(selected.index, { config: { labelId: Number(v) } })
                    }
                    options={labelOptions}
                    buttonClassName={JIRA_SELECT_BTN}
                  />
                </div>
              )}

              {definition.actions[selected.index].type === 'add_comment' && (
                <div className="space-y-2">
                  <label className="block text-[12px] font-semibold text-[#5E6C84]">
                    Comment body (posted as Automation)
                  </label>
                  <textarea
                    aria-label="Comment body"
                    rows={4}
                    value={definition.actions[selected.index].config.body ?? ''}
                    onChange={(e) =>
                      updateAction(selected.index, { config: { body: e.target.value } })
                    }
                    placeholder="e.g. {{issue.key}} moved to {{issue.status}} by {{initiator}}"
                    className="w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] p-2 text-[14px] text-[#172B4D] focus:border-[#0052CC] focus:bg-white focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-1">
                    {SMART_VALUE_TOKENS.map((tok) => (
                      <button
                        key={tok}
                        type="button"
                        onClick={() =>
                          updateAction(selected.index, {
                            config: {
                              body: `${definition.actions[selected.index].config.body ?? ''}${tok}`,
                            },
                          })
                        }
                        className="rounded-[3px] bg-[#F4F5F7] px-1.5 py-0.5 font-mono text-[11px] text-[#42526E] hover:bg-[#EBECF0]"
                      >
                        {tok}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {definition.actions[selected.index].type === 'send_notification' && (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                      Recipient
                    </label>
                    <SearchSelect
                      aria-label="Notification recipient"
                      value={definition.actions[selected.index].config.recipientMode ?? 'assignee'}
                      onChange={(v) =>
                        updateAction(selected.index, {
                          config: { ...definition.actions[selected.index].config, recipientMode: v },
                        })
                      }
                      options={[
                        { value: 'assignee', label: 'Assignee' },
                        { value: 'reporter', label: 'Reporter' },
                        { value: 'watchers', label: 'Watchers' },
                        { value: 'specific', label: 'Specific user' },
                      ]}
                      buttonClassName={JIRA_SELECT_BTN}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                      Message
                    </label>
                    <textarea
                      aria-label="Notification message"
                      rows={3}
                      value={definition.actions[selected.index].config.message ?? ''}
                      onChange={(e) =>
                        updateAction(selected.index, {
                          config: { ...definition.actions[selected.index].config, message: e.target.value },
                        })
                      }
                      className="w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] p-2 text-[14px] text-[#172B4D]"
                    />
                  </div>
                </div>
              )}

              {definition.actions[selected.index].type === 'create_subtask' && (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                      Sub-task title
                    </label>
                    <input
                      type="text"
                      aria-label="Sub-task title"
                      value={definition.actions[selected.index].config.title ?? ''}
                      onChange={(e) =>
                        updateAction(selected.index, {
                          config: { ...definition.actions[selected.index].config, title: e.target.value },
                        })
                      }
                      className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D]"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {selected.kind === 'details' && (
            <div className="space-y-4">
              <h4 className="text-[15px] font-semibold text-[#172B4D]">Rule details</h4>
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#5E6C84]">
                  Description
                </label>
                <textarea
                  aria-label="Rule description"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] p-2 text-[14px] text-[#172B4D]"
                />
              </div>
              <label className="flex items-start gap-2 text-[13px] text-[#42526E]">
                <input
                  type="checkbox"
                  checked={allowOtherRules}
                  onChange={(e) => setAllowOtherRules(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#0052CC]"
                />
                <span>Allow other rules to trigger from this rule&apos;s actions (max depth 3)</span>
              </label>
              <label className="flex items-start gap-2 text-[13px] text-[#42526E]">
                <input
                  type="checkbox"
                  checked={notifyOwnerOnError}
                  onChange={(e) => setNotifyOwnerOnError(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#0052CC]"
                />
                <span>Notify rule owner when this rule fails</span>
              </label>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
