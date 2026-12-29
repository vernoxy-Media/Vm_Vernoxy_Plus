import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Copy,
  History,
  MoreHorizontal,
  Play,
  Plus,
  Trash2,
  Zap,
} from 'lucide-react';
import { fetchProjectLabels } from '@/features/tasks/api/task-labels.api';
import { fetchProjectCustomFields } from '../../api/custom-fields.api';
import {
  createAutomationRule,
  deleteAutomationRule,
  duplicateAutomationRule,
  listAutomationRules,
  runScheduledAutomationNow,
  toggleAutomationRule,
  updateAutomationRule,
  type AutomationRuleDefinition,
  type AutomationRuleItem,
} from '../../api/automation.api';
import {
  buildAutomationTemplates,
  formatTriggerLabel,
  STATUS_LOZENGE,
  formatRunTime,
} from '../../utils/automation';
import { AutomationAuditLogView } from './AutomationAuditLogView';
import { AutomationRuleBuilder } from './AutomationRuleBuilder';

interface ProjectAutomationViewProps {
  projectId: number;
  members: Array<{ emp_id: number; name: string }>;
  canManage: boolean;
}

function showToast(message: string, tone: 'success' | 'error' | 'info' = 'success') {
  window.dispatchEvent(new CustomEvent('vernoxy:toast', { detail: { message, tone } }));
}

export const ProjectAutomationView: React.FC<ProjectAutomationViewProps> = ({
  projectId,
  members,
  canManage,
}) => {
  const qc = useQueryClient();
  const [mode, setMode] = useState<'list' | 'builder' | 'logs'>('list');
  const [editingRule, setEditingRule] = useState<AutomationRuleItem | null>(null);
  const [templateInit, setTemplateInit] = useState<{
    name: string;
    definition: AutomationRuleDefinition;
  } | null>(null);
  const [logsRule, setLogsRule] = useState<AutomationRuleItem | null>(null);
  const [openMenuId, setOpenMenuId] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AutomationRuleItem | null>(null);

  const { data: rules = [], isLoading } = useQuery({
    queryKey: ['project-automations', projectId],
    queryFn: () => listAutomationRules(projectId),
    enabled: canManage,
  });

  const { data: labels = [] } = useQuery({
    queryKey: ['project-labels', projectId],
    queryFn: () => fetchProjectLabels(projectId),
    enabled: canManage,
  });
  const { data: customFields = [] } = useQuery({
    queryKey: ['project-custom-fields', projectId],
    queryFn: () => fetchProjectCustomFields(projectId),
    enabled: canManage,
  });

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['project-automations', projectId] });
    void qc.invalidateQueries({ queryKey: ['automation-logs', projectId] });
  };

  const saveMut = useMutation({
    mutationFn: async (payload: {
      name: string;
      description: string | null;
      is_enabled: boolean;
      allow_other_rules: boolean;
      notify_owner_on_error: boolean;
      definition: AutomationRuleDefinition;
    }) => {
      if (editingRule) {
        return updateAutomationRule(projectId, editingRule.rule_id, payload);
      }
      return createAutomationRule(projectId, payload);
    },
    onSuccess: () => {
      invalidate();
      setMode('list');
      setEditingRule(null);
      setTemplateInit(null);
      showToast(editingRule ? 'Automation rule updated.' : 'Automation rule created.');
    },
    onError: (err: any) => showToast(err?.message || 'Failed to save rule.', 'error'),
  });

  const toggleMut = useMutation({
    mutationFn: ({ ruleId, next }: { ruleId: number; next: boolean }) =>
      toggleAutomationRule(projectId, ruleId, next),
    onSuccess: () => {
      invalidate();
      showToast('Rule status updated.');
    },
    onError: (err: any) => showToast(err?.message || 'Failed to toggle rule.', 'error'),
  });

  const duplicateMut = useMutation({
    mutationFn: (ruleId: number) => duplicateAutomationRule(projectId, ruleId),
    onSuccess: () => {
      invalidate();
      setOpenMenuId(null);
      showToast('Rule duplicated.');
    },
    onError: (err: any) => showToast(err?.message || 'Failed to duplicate rule.', 'error'),
  });

  const deleteMut = useMutation({
    mutationFn: (ruleId: number) => deleteAutomationRule(projectId, ruleId),
    onSuccess: () => {
      invalidate();
      setConfirmDelete(null);
      showToast('Rule deleted.');
    },
    onError: (err: any) => showToast(err?.message || 'Failed to delete rule.', 'error'),
  });

  const runNowMut = useMutation({
    mutationFn: (ruleId: number) => runScheduledAutomationNow(projectId, ruleId),
    onSuccess: (res) => {
      invalidate();
      setOpenMenuId(null);
      showToast(`Scheduled rule ran (${res.length} execution${res.length === 1 ? '' : 's'}).`);
    },
    onError: (err: any) => showToast(err?.message || 'Failed to run rule.', 'error'),
  });

  if (!canManage) {
    return (
      <div className="rounded-[3px] border border-[#DFE1E6] bg-white p-6 text-[14px] text-[#5E6C84]">
        Only Project Managers and Admins can manage project automation rules.
      </div>
    );
  }

  if (mode === 'builder') {
    return (
      <AutomationRuleBuilder
        initialRule={editingRule}
        initialDefinition={templateInit?.definition}
        initialName={templateInit?.name}
        members={members}
        labels={labels.map((l) => ({ label_id: l.label_id, name: l.name }))}
        customFields={customFields.map((f) => ({
          field_id: f.field_id,
          name: f.name,
          field_type: f.field_type,
        }))}
        saving={saveMut.isPending}
        onSave={async (payload) => {
          await saveMut.mutateAsync(payload);
        }}
        onCancel={() => {
          setMode('list');
          setEditingRule(null);
          setTemplateInit(null);
        }}
      />
    );
  }

  if (mode === 'logs') {
    return (
      <AutomationAuditLogView
        projectId={projectId}
        ruleId={logsRule?.rule_id}
        ruleName={logsRule?.name}
        onBack={() => {
          setLogsRule(null);
          setMode('list');
        }}
      />
    );
  }

  const templates = buildAutomationTemplates(members[0]?.emp_id);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-semibold text-[#172B4D]">Automation</h2>
          <p className="text-[13px] text-[#5E6C84]">
            Automate repetitive project actions with triggers, conditions, and smart values.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setLogsRule(null);
              setMode('logs');
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-[#DFE1E6] bg-white px-3 text-[13px] font-medium text-[#42526E] hover:bg-[#F4F5F7]"
          >
            <History className="h-3.5 w-3.5" />
            <span>Audit log</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingRule(null);
              setTemplateInit(null);
              setMode('builder');
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-[#0052CC] px-3 text-[13px] font-semibold text-white hover:bg-[#0747A6]"
          >
            <Plus className="h-4 w-4" />
            <span>Create rule</span>
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="rounded-[3px] border border-[#DFE1E6] bg-white p-8 text-center text-[13px] text-[#5E6C84]">
          Loading automation rules…
        </div>
      ) : rules.length === 0 ? (
        <div className="space-y-4 rounded-[3px] border border-[#DFE1E6] bg-white p-6">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#DEEBFF] text-[#0052CC]">
              <Zap className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-[16px] font-semibold text-[#172B4D]">
              No automation rules yet
            </h3>
            <p className="mt-1 max-w-md text-[13px] text-[#5E6C84]">
              Start from a template below or build a custom rule from scratch.
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingRule(null);
                setTemplateInit(null);
                setMode('builder');
              }}
              className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-[#0052CC] px-3 text-[13px] font-semibold text-white hover:bg-[#0747A6]"
            >
              <Plus className="h-4 w-4" />
              <span>Create rule</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 pt-2 md:grid-cols-3">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="flex flex-col justify-between rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] p-3.5"
              >
                <div>
                  <p className="text-[13px] font-semibold text-[#172B4D]">{tpl.title}</p>
                  <p className="mt-1 text-[12px] text-[#5E6C84]">{tpl.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingRule(null);
                    setTemplateInit({ name: tpl.title.slice(0, 120), definition: tpl.definition });
                    setMode('builder');
                  }}
                  className="mt-3 self-start rounded-[3px] border border-[#DFE1E6] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#0052CC] hover:bg-[#DEEBFF]"
                >
                  Use template
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-[3px] border border-[#DFE1E6] bg-white">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#DFE1E6] bg-[#FAFBFC] text-[11px] font-bold uppercase tracking-[0.04em] text-[#5E6C84]">
                <th className="px-3 py-2.5">Name</th>
                <th className="hidden px-3 py-2.5 lg:table-cell">Trigger</th>
                <th className="hidden px-3 py-2.5 xl:table-cell">Owner</th>
                <th className="hidden px-3 py-2.5 sm:table-cell">Last run</th>
                <th className="px-3 py-2.5">Enabled</th>
                <th className="w-12 px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFE1E6]">
              {rules.map((rule) => {
                const statusBadge = rule.last_run_status
                  ? STATUS_LOZENGE[rule.last_run_status]
                  : null;
                return (
                  <tr key={rule.rule_id} className="hover:bg-[#F4F5F7]">
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRule(rule);
                            setTemplateInit(null);
                            setMode('builder');
                          }}
                          className="text-left font-semibold text-[#0052CC] hover:underline"
                        >
                          {rule.name}
                        </button>
                        {(rule.has_warning || rule.disabled_reason) && (
                          <span
                            title={
                              rule.warning_message ||
                              (rule.disabled_reason === 'throttled'
                                ? 'Disabled: exceeded 100 runs/hour'
                                : rule.disabled_reason || 'Rule has a warning')
                            }
                            className="inline-flex items-center gap-1 rounded-[3px] bg-[#FFFAE6] px-1.5 py-0.5 text-[11px] font-semibold text-[#FF8B00]"
                          >
                            <AlertTriangle className="h-3 w-3" />
                            <span>{rule.disabled_reason || 'Warning'}</span>
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[12px] text-[#5E6C84] lg:hidden">
                        {formatTriggerLabel(rule.definition)}
                      </div>
                    </td>
                    <td className="hidden px-3 py-2.5 text-[#42526E] lg:table-cell">
                      {formatTriggerLabel(rule.definition)}
                    </td>
                    <td className="hidden px-3 py-2.5 text-[#42526E] xl:table-cell">
                      {rule.owner_name || `#${rule.owner_emp_id}`}
                    </td>
                    <td className="hidden px-3 py-2.5 sm:table-cell">
                      {statusBadge ? (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span
                            className={`rounded-[3px] px-1.5 py-0.5 text-[11px] font-bold ${statusBadge.className}`}
                          >
                            {statusBadge.label}
                          </span>
                          {rule.last_run_at && (
                            <span className="text-[11px] text-[#5E6C84]">
                              {formatRunTime(rule.last_run_at)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[#5E6C84]">Never</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={rule.is_enabled}
                        aria-label={`Toggle ${rule.name}`}
                        onClick={() =>
                          toggleMut.mutate({ ruleId: rule.rule_id, next: !rule.is_enabled })
                        }
                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
                          rule.is_enabled ? 'bg-[#006644]' : 'bg-[#DFE1E6]'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                            rule.is_enabled ? 'translate-x-4' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </td>
                    <td className="relative px-3 py-2.5 text-right">
                      <button
                        type="button"
                        aria-label={`Actions for ${rule.name}`}
                        onClick={() =>
                          setOpenMenuId((cur) => (cur === rule.rule_id ? null : rule.rule_id))
                        }
                        className="rounded-[3px] p-1 text-[#42526E] hover:bg-[#DFE1E6]"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                      {openMenuId === rule.rule_id && (
                        <div className="absolute right-3 top-9 z-30 w-44 rounded-[3px] border border-[#DFE1E6] bg-white py-1 text-left shadow-lg">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setEditingRule(rule);
                              setTemplateInit(null);
                              setMode('builder');
                            }}
                            className="block w-full px-3 py-1.5 text-[13px] text-[#172B4D] hover:bg-[#F4F5F7]"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => duplicateMut.mutate(rule.rule_id)}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-[13px] text-[#172B4D] hover:bg-[#F4F5F7]"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            <span>Duplicate</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setLogsRule(rule);
                              setMode('logs');
                            }}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-[13px] text-[#172B4D] hover:bg-[#F4F5F7]"
                          >
                            <History className="h-3.5 w-3.5" />
                            <span>Audit log</span>
                          </button>
                          {rule.trigger_type === 'scheduled' && (
                            <button
                              type="button"
                              onClick={() => runNowMut.mutate(rule.rule_id)}
                              className="flex w-full items-center gap-2 px-3 py-1.5 text-[13px] text-[#0052CC] hover:bg-[#F4F5F7]"
                            >
                              <Play className="h-3.5 w-3.5" />
                              <span>Run now</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setConfirmDelete(rule);
                            }}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-[13px] text-[#BF2600] hover:bg-[#FFEBE6]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-[3px] bg-white p-5 shadow-xl">
            <h4 className="text-[16px] font-semibold text-[#172B4D]">Delete automation rule?</h4>
            <p className="mt-2 text-[13px] text-[#42526E]">
              Are you sure you want to delete <strong>{confirmDelete.name}</strong>? Existing audit
              logs will be preserved.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="rounded-[3px] border border-[#DFE1E6] bg-white px-3 py-1.5 text-[13px] text-[#42526E]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => deleteMut.mutate(confirmDelete.rule_id)}
                className="rounded-[3px] bg-[#BF2600] px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-[#DE350B]"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
