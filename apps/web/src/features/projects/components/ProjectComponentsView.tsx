import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  createProjectComponent,
  type DefaultAssigneeRule,
  deleteProjectComponent,
  fetchProjectComponents,
  type ProjectComponentItem,
  updateProjectComponent,
} from '@/features/projects/api/components.api';
import { JiraAvatar } from '@/shared/ui/JiraAvatar';
import {
  J_BTN_DANGER,
  J_BTN_PRIMARY,
  J_BTN_SUBTLE,
  J_INPUT,
  J_LABEL,
  JBanner,
  JiraModal,
} from '@/shared/ui/JiraModal';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { RowActionsMenu } from '@/shared/ui/RowActionsMenu';
import { parseApiError } from '@/shared/utils/api-error';

interface ProjectComponentsViewProps {
  projectId: number;
  canManage: boolean;
  members: Array<{
    employee_id: number;
    name: string;
    profile_picture?: string | null;
  }>;
  onChanged?: () => void;
}

const DEFAULT_ASSIGNEE_OPTIONS: Array<{
  value: DefaultAssigneeRule;
  label: string;
  hint: string;
}> = [
  { value: 'none', label: 'Unassigned / Manual', hint: 'Do not pre-fill assignee' },
  { value: 'component_lead', label: 'Component lead', hint: 'Use this component lead when creating issues' },
  { value: 'project_lead', label: 'Project lead', hint: 'Use the project manager when creating issues' },
];

const DEFAULT_RULE_LABELS: Record<DefaultAssigneeRule, string> = {
  none: 'Manual',
  component_lead: 'Component lead',
  project_lead: 'Project lead',
};

export const ProjectComponentsView: React.FC<ProjectComponentsViewProps> = ({
  projectId,
  canManage,
  members,
  onChanged,
}) => {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectComponentItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectComponentItem | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [leadId, setLeadId] = useState<string>('');
  const [defaultAssignee, setDefaultAssignee] =
    useState<DefaultAssigneeRule>('none');
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  const { data: components = [], isLoading } = useQuery({
    queryKey: ['project-components', projectId],
    queryFn: () => fetchProjectComponents(projectId),
    enabled: Boolean(projectId),
    // Issue counts change whenever issues change: always load fresh numbers when the page opens.
    refetchOnMount: 'always',
  });

  const memberOptions = useMemo(() => {
    const uniq = Array.from(new Map(members.map((m) => [m.employee_id, m])).values());
    return [
      { value: '', label: 'Unassigned (No lead)' },
      ...uniq.map((m) => ({ value: String(m.employee_id), label: m.name })),
    ];
  }, [members]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return components;
    return components.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.description ?? '').toLowerCase().includes(q) ||
        (c.lead_name ?? '').toLowerCase().includes(q),
    );
  }, [components, search]);

  const invalidateAll = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['project-components', projectId] }),
      qc.invalidateQueries({ queryKey: ['issues-filter-options'] }),
      qc.invalidateQueries({ queryKey: ['issues-search'] }),
    ]);
    onChanged?.();
  };

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setLeadId('');
    setDefaultAssignee('none');
    setFormErr(null);
    setFormOpen(true);
  };

  const openEdit = (c: ProjectComponentItem) => {
    setEditing(c);
    setName(c.name);
    setDescription(c.description ?? '');
    setLeadId(c.lead_emp_id ? String(c.lead_emp_id) : '');
    setDefaultAssignee(c.default_assignee);
    setFormErr(null);
    setFormOpen(true);
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormErr('Component name is required.');
      return;
    }
    setSaving(true);
    setFormErr(null);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim() || null,
        lead_emp_id: leadId ? Number(leadId) : null,
        default_assignee: defaultAssignee,
      };
      if (editing) {
        await updateProjectComponent(projectId, editing.component_id, payload);
      } else {
        await createProjectComponent(projectId, payload);
      }
      setFormOpen(false);
      await invalidateAll();
    } catch (err) {
      setFormErr(parseApiError(err, 'Could not save component.').message);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteProjectComponent(projectId, deleteTarget.component_id);
      setDeleteTarget(null);
      await invalidateAll();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[20px] font-medium text-[#172B4D]">Components</h3>
          <p className="text-[13px] text-[#5E6C84]">
            Organize issues by product subsystem and automatically pre-fill issue assignees.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            data-testid="create-component-btn"
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[3px] bg-[color:var(--ac-main,#0052CC)] px-3 text-[13px] font-medium text-white transition hover:bg-[color:var(--ac-hover,#0065FF)]"
          >
            <Plus className="h-4 w-4" />
            <span>Create component</span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search components…"
          className="h-8 w-full max-w-xs rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] px-2.5 text-[13px] text-[#172B4D] focus:border-[color:var(--ac-400,#4C9AFF)] focus:bg-white focus:outline-none"
        />
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-[3px] bg-[#F4F5F7]" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-[3px] border border-dashed border-[#DFE1E6] bg-[#FAFBFC] px-6 py-10 text-center">
          <Layers className="mx-auto h-8 w-8 text-[#97A0AF]" />
          <p className="mt-2 text-[14px] font-medium text-[#172B4D]">
            {components.length === 0 ? 'No components yet' : 'No matching components'}
          </p>
          <p className="mt-1 text-[12px] text-[#5E6C84]">
            {canManage
              ? 'Create components like API, Frontend, or Auth to categorize issues and set default leads.'
              : 'No components match your filter.'}
          </p>
        </div>
      ) : (
        <>
        {/* Desktop / tablet: Jira components table */}
        <div className="hidden overflow-x-auto rounded-[3px] border border-[#DFE1E6] bg-white sm:block">
          <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#DFE1E6] bg-[#FAFBFC] text-[11px] font-semibold uppercase tracking-wide text-[#5E6C84]">
                <th className="px-3 py-2.5">Component</th>
                <th className="px-3 py-2.5">Component Lead</th>
                <th className="px-3 py-2.5">Default Assignee</th>
                <th className="px-3 py-2.5 text-right">Issues</th>
                <th className="px-3 py-2.5">Description</th>
                {canManage && <th className="w-10 px-2 py-2.5" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EBECF0]">
              {filtered.map((c) => (
                <tr key={c.component_id} className="hover:bg-[#FAFBFC]">
                  <td className="px-3 py-2.5 font-medium text-[#172B4D]">
                    <span className="inline-flex items-center gap-1.5">
                      <Layers className="h-3.5 w-3.5 text-[#5E6C84]" />
                      <span>{c.name}</span>
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    {c.lead_emp_id && c.lead_name ? (
                      <span className="inline-flex items-center gap-1.5 text-[#172B4D]">
                        <JiraAvatar name={c.lead_name} id={c.lead_emp_id} src={c.lead_avatar} size={20} />
                        <span>{c.lead_name}</span>
                      </span>
                    ) : (
                      <span className="text-[#7A869A]">Unassigned</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="inline-flex rounded-[3px] bg-[#F4F5F7] px-2 py-0.5 text-[11px] font-medium text-[#42526E]">
                      {DEFAULT_RULE_LABELS[c.default_assignee]}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right text-[13px] text-[#42526E]">
                    <Link
                      to={`/issues?project_id=${projectId}&component_id=${c.component_id}`}
                      className="inline-flex items-center rounded-[3px] px-1.5 py-0.5 text-[#0052CC] hover:bg-[#DEEBFF] hover:underline"
                      title={`View ${c.issue_count} issue(s) in ${c.name}`}
                      data-testid={`component-issue-count-${c.component_id}`}
                    >
                      {c.issue_count}
                    </Link>
                  </td>
                  <td className="max-w-[260px] truncate px-3 py-2.5 text-[#5E6C84]">
                    {c.description || '—'}
                  </td>
                  {canManage && (
                    <td className="px-2 py-2.5 text-right">
                      <RowActionsMenu
                        label={`Actions for ${c.name}`}
                        actions={[
                          {
                            label: 'Edit',
                            icon: Pencil,
                            onClick: () => openEdit(c),
                          },
                          {
                            label: 'Delete',
                            icon: Trash2,
                            danger: true,
                            onClick: () => setDeleteTarget(c),
                          },
                        ]}
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile: one card per component, every field visible without sideways scrolling */}
        <ul className="space-y-2 sm:hidden">
          {filtered.map((c) => (
            <li
              key={`m-${c.component_id}`}
              data-testid={`component-card-${c.component_id}`}
              className="rounded-[3px] border border-[#DFE1E6] bg-white p-3 text-[13px]"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-[#172B4D]">
                  <Layers className="h-3.5 w-3.5 shrink-0 text-[#5E6C84]" />
                  <span className="truncate">{c.name}</span>
                </span>
                {canManage && (
                  <RowActionsMenu
                    label={`Actions for ${c.name}`}
                    actions={[
                      {
                        label: 'Edit',
                        icon: Pencil,
                        onClick: () => openEdit(c),
                      },
                      {
                        label: 'Delete',
                        icon: Trash2,
                        danger: true,
                        onClick: () => setDeleteTarget(c),
                      },
                    ]}
                  />
                )}
              </div>
              {c.description && <p className="mt-1 text-[12px] text-[#5E6C84]">{c.description}</p>}
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[12px]">
                <dt className="text-[#5E6C84]">Lead</dt>
                <dd className="min-w-0">
                  {c.lead_emp_id && c.lead_name ? (
                    <span className="inline-flex min-w-0 items-center gap-1.5 text-[#172B4D]">
                      <JiraAvatar name={c.lead_name} id={c.lead_emp_id} src={c.lead_avatar} size={18} />
                      <span className="truncate">{c.lead_name}</span>
                    </span>
                  ) : (
                    <span className="text-[#7A869A]">Unassigned</span>
                  )}
                </dd>
                <dt className="text-[#5E6C84]">Default assignee</dt>
                <dd>
                  <span className="inline-flex rounded-[3px] bg-[#F4F5F7] px-2 py-0.5 text-[11px] font-medium text-[#42526E]">
                    {DEFAULT_RULE_LABELS[c.default_assignee]}
                  </span>
                </dd>
                <dt className="text-[#5E6C84]">Issues</dt>
                <dd>
                  <Link
                    to={`/issues?project_id=${projectId}&component_id=${c.component_id}`}
                    className="text-[#0052CC] hover:underline"
                  >
                    {c.issue_count} {c.issue_count === 1 ? 'issue' : 'issues'}
                  </Link>
                </dd>
              </dl>
            </li>
          ))}
        </ul>
        </>
      )}

      {formOpen && (
        <JiraModal
          onClose={() => setFormOpen(false)}
          title={editing ? 'Edit component' : 'Create component'}
          size="sm"
          onSubmit={submitForm}
          footer={
            <>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className={J_BTN_SUBTLE}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                data-testid="component-save-btn"
                className={J_BTN_PRIMARY}
              >
                {saving ? 'Saving…' : editing ? 'Save' : 'Create'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            {formErr && <JBanner tone="error">{formErr}</JBanner>}
            <div>
              <label className={J_LABEL}>Name *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
                required
                placeholder="e.g. Backend API"
                data-testid="component-name-input"
                className={J_INPUT}
              />
            </div>
            <div>
              <label className={J_LABEL}>Description</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="Optional component scope"
                className={J_INPUT}
              />
            </div>
            <div>
              <label className={J_LABEL}>Component Lead</label>
              <SearchSelect
                value={leadId}
                onChange={(v) => setLeadId(v)}
                options={memberOptions}
                placeholder="Select component lead…"
              />
            </div>
            <div>
              <label className={J_LABEL}>Default Assignee</label>
              <SearchSelect
                value={defaultAssignee}
                onChange={(v) =>
                  setDefaultAssignee((v as DefaultAssigneeRule) || 'none')
                }
                options={DEFAULT_ASSIGNEE_OPTIONS.map((o) => ({
                  value: o.value,
                  label: o.label,
                }))}
              />
              <p className="mt-1 text-[11px] text-[#5E6C84]">
                {DEFAULT_ASSIGNEE_OPTIONS.find((o) => o.value === defaultAssignee)?.hint}
              </p>
            </div>
          </div>
        </JiraModal>
      )}

      {deleteTarget && (
        <JiraModal
          onClose={() => setDeleteTarget(null)}
          title={`Delete component "${deleteTarget.name}"?`}
          size="sm"
          footer={
            <>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className={J_BTN_SUBTLE}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={saving}
                className={J_BTN_DANGER}
              >
                {saving ? 'Deleting…' : 'Delete'}
              </button>
            </>
          }
        >
          <p className="text-[13px] text-[#42526E]">
            This component will be removed from {deleteTarget.issue_count} issue(s). This action cannot be undone.
          </p>
        </JiraModal>
      )}
    </div>
  );
};
