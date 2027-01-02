import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Search, Check, Building2, X } from 'lucide-react';
import type {
  AssignableEmployee,
  CreateProjectPayload,
  ProjectCategory,
  ProjectItem,
  ProjectStatus,
  ProjectType,
} from '../types';
import { useLookupsQuery } from '@/features/organization/hooks/use-master-data';
import { J_BTN_PRIMARY, J_BTN_SUBTLE, J_INPUT, JBanner, JField, JiraModal } from '@/shared/ui/JiraModal';
import { JiraAvatar } from '@/shared/ui/JiraAvatar';
import { ClientPicker } from './ClientPicker';
import { TechMultiSelect, joinTech, parseTech } from './TechMultiSelect';
import { customFetch } from '@vernoxy-pulse/api-client';
import { cleanProjectKeyInput, projectKeyError, suggestProjectKey } from '../utils/project-key';
import { Spinner } from '@/shared/ui/Loader';

interface KeyCheck {
  key: string;
  available: boolean;
  error: string | null;
}

const DEFAULT_PROJECT_TYPES = [
  { code: 'client', label: 'Client Project (VM-CL)' },
  { code: 'internal', label: 'Internal Project (VM-IN)' },
  { code: 'product', label: 'Product Project (VM-PR)' },
  { code: 'maintenance', label: 'Maintenance Project (VM-MN)' },
];

interface CreateProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: CreateProjectPayload) => Promise<ProjectItem | void>;
  employees: AssignableEmployee[];
  initialData?: ProjectItem | null;
  mode?: 'create' | 'edit';
  /** False for the Project Manager: the lead stays with the Admin and the status has its own menu. */
  canChangeLead?: boolean;
}

export const CreateProjectModal: React.FC<CreateProjectModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  employees,
  initialData,
  mode = 'create',
  canChangeLead = true,
}) => {
  const { data: projectTypeLookups = [] } = useLookupsQuery('project_type');
  const { data: categoryLookups = [] } = useLookupsQuery('service_fit');

  const projectTypeOptions = projectTypeLookups.length > 0
    ? projectTypeLookups.map((l) => ({ code: l.code, label: l.label }))
    : DEFAULT_PROJECT_TYPES;

  // The category is a Service Fit from Master Data: the same list leads use
  const baseCategoryOptions = categoryLookups.map((l) => ({ code: l.code, label: l.label }));

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Form Fields
  const [projectName, setProjectName] = useState('');
  // Jira-style key: follows the name until the user types their own.
  const [projectKey, setProjectKey] = useState('');
  const [keyTouched, setKeyTouched] = useState(false);
  const [keyTaken, setKeyTaken] = useState<string | null>(null);
  const [sameName, setSameName] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [projectType, setProjectType] = useState<ProjectType>('client');
  const [pickedCategory, setCategory] = useState<ProjectCategory>('');
  // Until one is picked, the first Service Fit is selected. A project's own category stays selectable even when it was switched off.
  const category = pickedCategory || baseCategoryOptions[0]?.code || '';
  const categoryOptions = category && !baseCategoryOptions.some((o) => o.code === category)
    ? [{ code: category, label: category.replace(/_/g, ' ') }, ...baseCategoryOptions]
    : baseCategoryOptions;
  const [otherCategory, setOtherCategory] = useState('');
  const [projectStatus, setProjectStatus] = useState<ProjectStatus>('new');
  const [startDate, setStartDate] = useState('');
  const [deadline, setDeadline] = useState('');
  const [projectManagerId, setProjectManagerId] = useState<number | ''>('');
  const [clientName, setClientName] = useState('');
  const [techFrontend, setTechFrontend] = useState<string[]>([]);
  const [techBackend, setTechBackend] = useState<string[]>([]);
  const [techCloud, setTechCloud] = useState<string[]>([]);
  const [techDatabase, setTechDatabase] = useState<string[]>([]);
  const [selectedMemberIds, setSelectedMemberIds] = useState<number[]>([]);

  // Team Member Dropdown & Search
  const [memberSearch, setMemberSearch] = useState('');
  const [isMemberDropdownOpen, setIsMemberDropdownOpen] = useState(false);
  const memberDropdownRef = useRef<HTMLDivElement>(null);

  // Populate form fields based on mode & initialData
  useEffect(() => {
    if (isOpen) {
      if (initialData && mode === 'edit') {
        setProjectName(initialData.project_name || '');
        setDescription(initialData.description || '');
        setProjectType(initialData.project_type || 'client');
        setCategory(initialData.category || '');
        setOtherCategory(initialData.other_category || '');
        setProjectStatus(initialData.project_status || 'new');
        setStartDate(initialData.start_date ? initialData.start_date.slice(0, 10) : '');
        setDeadline(initialData.deadline ? initialData.deadline.slice(0, 10) : '');
        setProjectManagerId(initialData.project_manager_id || '');
        setClientName(initialData.client_name || '');
        setTechFrontend(parseTech(initialData.tech_frontend));
        setTechBackend(parseTech(initialData.tech_backend));
        setTechCloud(parseTech(initialData.tech_cloud));
        setTechDatabase(parseTech(initialData.tech_database));
        setSelectedMemberIds(initialData.members?.map((m) => m.employee_id) || []);
      } else {
        setProjectName('');
        setProjectKey('');
        setKeyTouched(false);
        setKeyTaken(null);
        setDescription('');
        setProjectType('client');
        setCategory('');
        setOtherCategory('');
        setProjectStatus('new');
        setStartDate('');
        setDeadline('');
        setProjectManagerId('');
        setClientName('');
        setTechFrontend([]);
        setTechBackend([]);
        setTechCloud([]);
        setTechDatabase([]);
        setSelectedMemberIds([]);
      }
      setMemberSearch('');
      setIsMemberDropdownOpen(false);
      setError(null);
      setErrors({});
    }
  }, [isOpen, initialData, mode]);

  // While the key follows the name, ask the server for the free variant (PWA2 when PWA is taken).
  // A key the user typed is checked too, so a taken key shows before Create is pressed.
  useEffect(() => {
    if (!isOpen || mode === 'edit') return;
    const typed = keyTouched ? projectKey : '';
    if (keyTouched ? projectKeyError(projectKey) : !projectName.trim()) {
      setKeyTaken(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const qs = new URLSearchParams(typed ? { key: typed } : { name: projectName.trim() });
      customFetch<KeyCheck>(`/api/v1/projects/key-check?${qs.toString()}`)
        .then((res) => {
          if (cancelled) return;
          if (!keyTouched) setProjectKey(res.key);
          setKeyTaken(res.available ? null : res.error);
        })
        .catch(() => {
          if (!cancelled) setKeyTaken(null);
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, mode, projectName, projectKey, keyTouched]);

  // Two projects may share a name, but the person is told before they make the second one
  const exceptId = mode === 'edit' ? initialData?.project_id : undefined;
  useEffect(() => {
    setSameName(null);
    const name = projectName.trim();
    if (!isOpen || !name) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const qs = new URLSearchParams({ name, ...(exceptId ? { except: String(exceptId) } : {}) });
      customFetch<{ used_by: string | null }>(`/api/v1/projects/name-check?${qs.toString()}`)
        .then((res) => {
          if (!cancelled) setSameName(res.used_by);
        })
        .catch(() => undefined);
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, projectName, exceptId]);

  const onNameChange = (value: string) => {
    setProjectName(value);
    if (!keyTouched) setProjectKey(suggestProjectKey(value));
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (memberDropdownRef.current && !memberDropdownRef.current.contains(event.target as Node)) {
        setIsMemberDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredEmployees = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter((emp) => {
      const nameMatch = emp.name?.toLowerCase().includes(q);
      const emailMatch = emp.email?.toLowerCase().includes(q);
      const roleMatch = emp.role_name?.toLowerCase().includes(q);
      const deptMatch = emp.department_name?.toLowerCase().includes(q);
      return nameMatch || emailMatch || roleMatch || deptMatch;
    });
  }, [employees, memberSearch]);

  const toggleMember = (empId: number) => {
    setSelectedMemberIds((prev) => (prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]));
  };

  const removeMember = (empId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedMemberIds((prev) => prev.filter((id) => id !== empId));
  };

  const handleClose = () => {
    setProjectName('');
    setProjectKey('');
    setKeyTouched(false);
    setKeyTaken(null);
    setDescription('');
    setProjectType('client');
    setCategory('');
    setOtherCategory('');
    setProjectStatus('new');
    setStartDate('');
    setDeadline('');
    setProjectManagerId('');
    setClientName('');
    setSelectedMemberIds([]);
    setMemberSearch('');
    setIsMemberDropdownOpen(false);
    setError(null);
    setErrors({});
    onClose();
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (!projectName.trim()) e.name = 'Project name is required.';
    if (mode !== 'edit') {
      const keyErr = projectKeyError(projectKey) ?? keyTaken;
      if (keyErr) e.key = keyErr;
    }
    if (!startDate) e.start = 'Start date is required.';
    if (!deadline) e.end = 'End date / deadline is required.';
    else if (startDate && new Date(startDate) > new Date(deadline)) e.end = 'The deadline cannot be before the start date.';
    if (!projectManagerId) e.manager = 'Please select a Project Manager.';
    if (!category) e.category = 'Please select a category.';
    if (category === 'other' && !otherCategory.trim()) e.other = 'Please specify the category.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!validate()) return;

    try {
      setIsSubmitting(true);

      const payload = {
        project_name: projectName.trim(),
        ...(mode !== 'edit' ? { project_key: projectKey } : {}),
        project_type: projectType,
        category,
        other_category: category === 'other' ? otherCategory.trim() : undefined,
        ...(canChangeLead ? { project_status: projectStatus, project_manager_id: Number(projectManagerId) } : {}),
        start_date: startDate,
        deadline,
        member_ids: selectedMemberIds,
        client_name: clientName.trim() || undefined,
        tech_frontend: joinTech(techFrontend),
        tech_backend: joinTech(techBackend),
        tech_cloud: joinTech(techCloud),
        tech_database: joinTech(techDatabase),
        description: description.trim() || undefined,
      } as CreateProjectPayload;

      await onSubmit(payload);
      handleClose();
    } catch (err: any) {
      console.error('Error creating project:', err);
      setError(err?.detail || err?.message || 'Failed to save the project. Please check the inputs.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const isEdit = mode === 'edit';
  const prefix = /\(([A-Z]{2}-[A-Z]{2})\)/.exec(projectTypeOptions.find((o) => o.code === projectType)?.label ?? '')?.[1];

  return (
    <JiraModal
      title={isEdit ? 'Edit project' : 'Create project'}
      size="lg"
      onClose={handleClose}
      onSubmit={handleSubmit}
      zIndex={60}
      footer={
        <>
          <button type="button" onClick={handleClose} disabled={isSubmitting} className={J_BTN_SUBTLE}>Cancel</button>
          <button type="submit" disabled={isSubmitting} className={J_BTN_PRIMARY}>
            {isSubmitting && <Spinner className="h-3.5 w-3.5" />}
            {isEdit ? 'Save' : 'Create'}
          </button>
        </>
      }
    >
      <p className="text-[12px] text-[#5E6C84]">Required fields are marked with an asterisk <span className="text-[#DE350B]">*</span></p>
      {error && <JBanner>{error}</JBanner>}

      <JField label="Project name" required htmlFor="project-name" error={errors.name}>
        <input id="project-name" autoFocus type="text" value={projectName} onChange={(e) => onNameChange(e.target.value)} placeholder="e.g. Website redesign" className={J_INPUT} />
        {sameName && !errors.name && (
          <p role="status" className="mt-1 text-[12px] text-[#974F0C]">
            Project {sameName} already has this name. You can still save, but a different name is easier to tell apart.
          </p>
        )}
      </JField>

      {isEdit ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <JField label="Key" htmlFor="project-key" hint="Issues of this project are keyed with it. It can't be changed.">
            <input id="project-key" value={initialData?.project_key ?? ''} disabled className={`${J_INPUT} font-medium tracking-wide`} />
          </JField>
          <JField label="Project number" htmlFor="project-no">
            <input id="project-no" value={initialData?.project_no ?? ''} disabled className={J_INPUT} />
          </JField>
        </div>
      ) : (
        <div className="sm:w-1/2 sm:pr-2">
          <JField
            label="Key"
            required
            htmlFor="project-key"
            error={errors.key || keyTaken || undefined}
            hint={projectKey ? `Issues will be keyed ${projectKey}-1, ${projectKey}-2, ...` : 'Generated from the project name. You can change it.'}
          >
            <input
              id="project-key"
              type="text"
              value={projectKey}
              maxLength={10}
              onChange={(e) => {
                setKeyTouched(true);
                setProjectKey(cleanProjectKeyInput(e.target.value));
                setErrors((prev) => ({ ...prev, key: '' }));
              }}
              placeholder="e.g. WEB"
              className={`${J_INPUT} font-medium tracking-wide`}
            />
          </JField>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <JField label="Project type" required htmlFor="project-type" hint={!isEdit && prefix ? `Project numbers start with ${prefix}` : undefined}>
          <select id="project-type" value={projectType} onChange={(e) => setProjectType(e.target.value as ProjectType)} className={J_INPUT}>
            {projectTypeOptions.map((opt) => (
              <option key={opt.code} value={opt.code}>{opt.label}</option>
            ))}
          </select>
        </JField>
        <JField label="Category" required htmlFor="project-category" error={errors.category}>
          <select id="project-category" value={category} onChange={(e) => setCategory(e.target.value as ProjectCategory)} className={J_INPUT}>
            {categoryOptions.map((opt) => (
              <option key={opt.code} value={opt.code}>{opt.label}</option>
            ))}
          </select>
        </JField>
      </div>

      {category === 'other' && (
        <JField label="Specify category" required htmlFor="project-other" error={errors.other}>
          <input id="project-other" type="text" value={otherCategory} onChange={(e) => setOtherCategory(e.target.value)} placeholder="Enter a custom category" className={J_INPUT} />
        </JField>
      )}

      {projectType === 'client' && (
        <JField label="Client" optional htmlFor="project-client" hint="Choose from the clients you have won, or type a new name.">
          <ClientPicker id="project-client" value={clientName} onChange={setClientName} />
        </JField>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <JField label="Project lead" required htmlFor="project-manager" error={errors.manager} hint={canChangeLead ? undefined : 'Only the Admin can hand the project over.'}>
          <select id="project-manager" disabled={!canChangeLead} value={projectManagerId} onChange={(e) => setProjectManagerId(e.target.value ? Number(e.target.value) : '')} className={J_INPUT}>
            <option value="">Select a project manager</option>
            {employees.map((emp) => (
              <option key={emp.emp_id} value={emp.emp_id}>
                {emp.name}{emp.role_name ? ` (${emp.role_name})` : ''}{emp.department_name ? ` · ${emp.department_name}` : ''}
              </option>
            ))}
          </select>
        </JField>
        <JField label={isEdit ? 'Status' : 'Initial status'} required htmlFor="project-status" hint={canChangeLead ? undefined : 'Change it from the status menu of the project.'}>
          <select id="project-status" disabled={!canChangeLead} value={projectStatus} onChange={(e) => setProjectStatus(e.target.value as ProjectStatus)} className={J_INPUT}>
            <option value="new">New</option>
            <option value="planning">Planning</option>
            <option value="in_progress">In Progress</option>
            <option value="on_hold">On Hold</option>
            {!['new', 'planning', 'in_progress', 'on_hold'].includes(projectStatus) && (
              <option value={projectStatus}>{projectStatus.charAt(0).toUpperCase() + projectStatus.slice(1)}</option>
            )}
          </select>
        </JField>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <JField label="Start date" required htmlFor="project-start" error={errors.start}>
          <input id="project-start" type="date" value={startDate} max={deadline || undefined} onChange={(e) => setStartDate(e.target.value)} className={J_INPUT} />
        </JField>
        <JField label="End date / deadline" required htmlFor="project-end" error={errors.end}>
          <input id="project-end" type="date" value={deadline} min={startDate || undefined} onChange={(e) => setDeadline(e.target.value)} className={J_INPUT} />
        </JField>
      </div>

      <JField label="Description" optional htmlFor="project-desc">
        <textarea id="project-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is this project about, and what should it deliver?" className={`${J_INPUT} resize-y`} />
      </JField>

      {/* Tech Stack: chosen from the lists the Admin keeps in Settings. All optional. */}
      <div className="border-t border-[#DFE1E6] pt-4">
        <h4 className="text-[12px] font-bold uppercase tracking-[0.04em] text-[#5E6C84]">Tech stack</h4>
        <p className="mt-0.5 text-[12px] text-[#5E6C84]">Pick all that apply. You can change this later from the project's Tech &amp; Deployment page.</p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TechMultiSelect lookupType="tech_frontend" label="Front-End" values={techFrontend} onChange={setTechFrontend} />
        <TechMultiSelect lookupType="tech_backend" label="Back-End" values={techBackend} onChange={setTechBackend} />
        <TechMultiSelect lookupType="tech_cloud" label="Cloud Platform" values={techCloud} onChange={setTechCloud} />
        <TechMultiSelect lookupType="tech_database" label="Database" values={techDatabase} onChange={setTechDatabase} />
      </div>

      {/* Team: chips for who is on the project, and a search to add more */}
      <div ref={memberDropdownRef}>
        <div className="mb-1 flex items-center justify-between">
          <label htmlFor="project-members" className="text-[12px] font-semibold text-[#5E6C84]">Team members</label>
          <span className="text-[12px] text-[#5E6C84]">{selectedMemberIds.length} selected</span>
        </div>

        {selectedMemberIds.length > 0 && (
          <ul className="mb-2 flex flex-wrap gap-1.5">
            {selectedMemberIds.map((id) => {
              const emp = employees.find((x) => x.emp_id === id);
              if (!emp) return null;
              return (
                <li key={id} className="inline-flex items-center gap-1.5 rounded-[3px] bg-[#DFE1E6] py-0.5 pl-1 pr-1 text-[13px] font-medium text-[#172B4D]">
                  <JiraAvatar name={emp.name} id={emp.emp_id} src={emp.profile_picture} size={18} />
                  <span>{emp.name}</span>
                  <button type="button" onClick={(e) => removeMember(id, e)} aria-label={`Remove ${emp.name}`} className="flex h-4 w-4 cursor-pointer items-center justify-center rounded-[3px] text-[#42526E] hover:bg-[rgba(9,30,66,0.12)]">
                    <X className="h-3 w-3" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5E6C84]" />
          <input
            id="project-members"
            type="text"
            value={memberSearch}
            onChange={(e) => { setMemberSearch(e.target.value); setIsMemberDropdownOpen(true); }}
            onFocus={() => setIsMemberDropdownOpen(true)}
            placeholder="Search employees by name, department or role"
            autoComplete="off"
            className={`${J_INPUT} pl-8`}
          />

          {isMemberDropdownOpen && (
            <div role="listbox" aria-multiselectable className="absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-[3px] bg-white py-1 shadow-[0_4px_8px_-2px_rgba(9,30,66,0.25),0_0_1px_rgba(9,30,66,0.31)]">
              {filteredEmployees.length === 0 ? (
                <p className="px-3 py-4 text-center text-[13px] text-[#5E6C84]">No active employees match “{memberSearch}”</p>
              ) : (
                filteredEmployees.map((emp) => {
                  const on = selectedMemberIds.includes(emp.emp_id);
                  return (
                    <button
                      key={emp.emp_id}
                      type="button"
                      role="option"
                      aria-selected={on}
                      onClick={() => toggleMember(emp.emp_id)}
                      className={`flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-[#F4F5F7] ${on ? 'bg-[rgb(var(--ac-50-rgb,222_235_255)/0.6)]' : ''}`}
                    >
                      <JiraAvatar name={emp.name} id={emp.emp_id} src={emp.profile_picture} size={28} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-[14px] text-[#172B4D]">
                          <span className="truncate">{emp.name}</span>
                          {emp.role_name && <span className="shrink-0 rounded-[3px] bg-[#DFE1E6] px-1 py-px text-[11px] font-semibold text-[#42526E]">{emp.role_name}</span>}
                        </span>
                        <span className="flex items-center gap-2 truncate text-[12px] text-[#5E6C84]">
                          {emp.department_name && <span className="inline-flex items-center gap-1"><Building2 className="h-3 w-3" />{emp.department_name}</span>}
                          <span className="truncate">{emp.email}</span>
                        </span>
                      </span>
                      <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border-2 ${on ? 'border-[color:var(--ac-main,#0052CC)] bg-[color:var(--ac-main,#0052CC)] text-white' : 'border-[#DFE1E6] bg-white'}`}>
                        {on && <Check className="h-3 w-3" strokeWidth={3.5} />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </JiraModal>
  );
};
