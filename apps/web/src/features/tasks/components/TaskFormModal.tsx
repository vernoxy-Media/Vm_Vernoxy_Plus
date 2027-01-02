import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2, GitBranch, AlertCircle, CheckCircle2 } from 'lucide-react';
import { J_BTN_PRIMARY, J_BTN_SUBTLE, J_INPUT, J_LABEL, JBanner, JiraModal } from '@/shared/ui/JiraModal';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import type { CreateTaskDto, TaskDetailDto, TaskPriority } from '../types';
import { DurationField, formatMinutesToHuman } from './DurationField';
import { MultiEmployeeSelect, AssignableEmployee } from '@/shared/ui/MultiEmployeeSelect';
import { useAuth } from '@/features/auth/context/AuthContext';
import { useLookupsQuery } from '@/features/organization/hooks/use-master-data';
import { fetchProjectSprints } from '@/features/projects/api/projects.api';
import { findDefaultTaskIssueTypeId } from '../utils/issue-type';
import { fetchProjectEpics } from '../api/project-epics.api';
import { fetchProjectVersions } from '@/features/projects/api/versions.api';
import { ComponentPicker } from '@/features/projects/components/ComponentPicker';
import { fetchAccessibleProjects } from '../api/task-reopen-quick.api';
import { projectApproverNote } from '../utils/task-quick-reopen';
import { fetchProjectCustomFields } from '@/features/projects/api/custom-fields.api';
import { CreateIssueCustomFieldInput } from '@/features/projects/components/CustomFieldInputs';
import {
  STORY_POINTS_MAX,
  STORY_POINTS_MIN,
  STORY_POINT_SUGGESTIONS,
  parseStoryPointsInput,
} from '../utils/story-points';
import { Spinner } from '@/shared/ui/Loader';

/**
 * Create / Edit Task (Task BFD 2.3, 2.4, 3.5; Project BFD 2.7).
 *  - mode 'admin'   : Admin "Add Task" (Personal Task).
 *  - mode 'quick'   : employee's own task — Assigned To is not shown.
 *  - mode 'project' : Project Task — adds Sprint; Assigned To lists project employees only.
 */
export interface TaskFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateTaskDto) => Promise<void>;
  employees?: AssignableEmployee[];
  taskTypeOptions: { id: number; label: string }[];
  initialData?: TaskDetailDto | null;
  title: string;
  mode?: 'admin' | 'quick' | 'project';
  projectId?: number | null;
  projectManagerId?: number | null;
  defaultEpicId?: number | null;
  sprintOptions?: Array<{ id: number; label: string }>;
  defaultSprintId?: number | null;
  /** Deadline of the project, shown beside the due date so nobody plans past it. */
  projectDeadline?: string | null;
  /** Project Manager in Task management: Project is mandatory and Assigned To lists that project's team only. */
  projectOptions?: Array<{ id: number; label: string; memberIds: number[] }>;
  /** Optional pre-filled summary (e.g. from Backlog Quick Create when required custom fields exist). */
  initialTitle?: string;
}

interface SubTaskDraft {
  key: string;
  title: string;
  description: string;
  allocatedMinutes: number | null;
  storyPoints: string;
  startDate: string;
  dueDate: string;
  assigneeIds: number[];
  priority: TaskPriority;
  taskTypeId?: number;
  otherTaskType: string;
}

const LABEL = J_LABEL;
const INPUT = J_INPUT;
const Req = () => <span className="ml-0.5 text-[#DE350B]" aria-hidden>*</span>;
/** "Project ends 30 Nov 2026", or a warning when the chosen due date falls after it. */
const DueHint: React.FC<{ due: string; projectDeadline?: string | null }> = ({ due, projectDeadline }) => {
  const end = projectDeadline ? projectDeadline.slice(0, 10) : '';
  if (!end) return null;
  const shown = new Date(`${end}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return due && due > end ? (
    <p className="mt-1 text-[12px] font-medium text-[#974F0C]">After the project deadline ({shown})</p>
  ) : (
    <p className="mt-1 text-[12px] text-[#5E6C84]">Project ends {shown}</p>
  );
};

const Err: React.FC<{ text?: string }> = ({ text }) => (text ? <p role="alert" className="mt-1 text-[12px] text-[#BF2600]">{text}</p> : null);

export const TaskFormModal: React.FC<TaskFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  employees: allEmployees = [],
  taskTypeOptions,
  initialData,
  title,
  mode = 'admin',
  projectId: propProjectId,
  projectManagerId,
  defaultEpicId,
  sprintOptions = [],
  defaultSprintId,
  projectDeadline,
  projectOptions,
  initialTitle,
}) => {
  const { data: priorityLookups = [] } = useLookupsQuery('task_priority');
  const { data: typeLookups = [] } = useLookupsQuery('task_type');
  const { data: issueTypeLookups = [] } = useLookupsQuery('issue_type');
  const typeOptions = useMemo(
    () =>
      typeLookups.length
        ? typeLookups.map((l) => ({ id: l.id, label: l.label, code: l.code }))
        : taskTypeOptions.map((t) => ({ ...t, code: t.label.trim().toLowerCase().startsWith('other') ? 'other' : '' })),
    [typeLookups, taskTypeOptions],
  );
  const isOther = (id?: number) => typeOptions.find((t) => t.id === id)?.code === 'other';

  const isEdit = Boolean(initialData);
  const isQuick = mode === 'quick';
  const { user: currentUser } = useAuth();

  const [taskTitle, setTaskTitle] = useState('');
  const [description, setDescription] = useState('');
  const [allocatedMinutes, setAllocatedMinutes] = useState<number | null>(null);
  const [storyPoints, setStoryPoints] = useState('');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [sprintId, setSprintId] = useState<number | undefined>(undefined);
  const [projectId, setProjectId] = useState<number | undefined>(undefined);
  const [assigneeIds, setAssigneeIds] = useState<number[]>([]);
  const [hasSubTasks, setHasSubTasks] = useState(false);
  const [leadId, setLeadId] = useState<number | undefined>(undefined);
  const [qaId, setQaId] = useState<number | undefined>(undefined);
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [taskTypeId, setTaskTypeId] = useState<number | undefined>(undefined);
  const [issueTypeId, setIssueTypeId] = useState<number | undefined>(undefined);
  const [epicId, setEpicId] = useState<number | null | undefined>(undefined);
  const [fixVersionId, setFixVersionId] = useState<number | null | undefined>(undefined);
  const [componentIds, setComponentIds] = useState<number[]>([]);
  const [otherTaskType, setOtherTaskType] = useState('');
  const [subTasks, setSubTasks] = useState<SubTaskDraft[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createAnother, setCreateAnother] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const [customFieldDrafts, setCustomFieldDrafts] = useState<Record<string, string | number | number[] | null>>({});
  const [showMoreFields, setShowMoreFields] = useState(false);

  const resetFields = (d: any, keepSprint?: number, keepProject?: number) => {
    // With only one project there is nothing to choose, so it is picked already
    setProjectId(d?.project_id || keepProject || (projectOptions?.length === 1 ? projectOptions[0].id : undefined));
    setTaskTitle(d?.title || initialTitle || '');
    setCustomFieldDrafts({});
    setShowMoreFields(false);
    setDescription(d?.description || '');
    setAllocatedMinutes(d?.allocated_minutes || null);
    setStoryPoints(d?.story_points != null ? String(d.story_points) : '');
    setStartDate(d?.start_date ? String(d.start_date).slice(0, 10) : '');
    setDueDate(d?.due_date ? String(d.due_date).slice(0, 10) : '');
    setSprintId(d?.sprint_id || keepSprint || defaultSprintId || undefined);
    setAssigneeIds(d?.assignees?.map((a: any) => a.employee_id) || []);
    setHasSubTasks(Boolean(d?.has_sub_tasks));
    setLeadId(d?.lead_employee_id || undefined);
    setQaId(d?.qa_assignee_id || undefined);
    setPriority((d?.priority as TaskPriority) || 'medium');
    setTaskTypeId(d?.task_type_id || undefined);
    setIssueTypeId(d?.issue_type_id ?? undefined);
    setEpicId(d?.epic_id ?? (defaultEpicId ?? undefined));
    setFixVersionId((d as { fix_version_id?: number | null } | undefined)?.fix_version_id ?? undefined);
    setComponentIds(
      ((d as { components?: Array<{ component_id: number }> } | undefined)?.components ?? []).map(
        (c) => c.component_id,
      ),
    );
    setOtherTaskType(d?.other_task_type || '');
    setSubTasks([]);
    setErrors({});
    setFormError(null);
  };

  useEffect(() => {
    if (!isOpen) return;
    resetFields(initialData);
    setCreated(null);
    setCreateAnother(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialData, defaultSprintId]);

  useEffect(() => {
    if (!isOpen || isEdit || issueTypeId !== undefined || !issueTypeLookups.length) return;
    const defId = findDefaultTaskIssueTypeId(issueTypeLookups);
    if (defId) setIssueTypeId(defId);
  }, [isOpen, isEdit, issueTypeId, issueTypeLookups]);

  // The chosen project's team, plus whoever is already on the task being edited
  const activeProjectId = initialData?.project_id ?? propProjectId ?? projectId;
  const { data: accessibleProjects = [] } = useQuery({
    queryKey: ['my-accessible-projects'],
    queryFn: fetchAccessibleProjects,
    enabled: Boolean(isOpen && isQuick && !isEdit),
    staleTime: 30_000,
  });
  const { data: quickProjectSprints = [] } = useQuery({
    queryKey: ['quick-task-project-sprints', activeProjectId],
    queryFn: () => fetchProjectSprints(activeProjectId!),
    enabled: Boolean(isOpen && isQuick && !isEdit && activeProjectId != null),
    staleTime: 30_000,
  });
  const { data: projectEpics = [] } = useQuery({
    queryKey: ['project-epics', activeProjectId],
    queryFn: () => fetchProjectEpics(activeProjectId!),
    enabled: Boolean(isOpen && activeProjectId != null && initialData?.parent_task_id == null),
    staleTime: 30_000,
  });
  const { data: projectVersions = [] } = useQuery({
    queryKey: ['project-versions', activeProjectId],
    queryFn: () => fetchProjectVersions(activeProjectId!),
    enabled: Boolean(isOpen && activeProjectId != null && initialData?.parent_task_id == null),
    staleTime: 30_000,
  });
  const { data: projectCustomFields = [] } = useQuery({
    queryKey: ['project-custom-fields', activeProjectId, 'active'],
    queryFn: () => fetchProjectCustomFields(activeProjectId!, false),
    enabled: Boolean(isOpen && !initialData && activeProjectId != null),
    staleTime: 30_000,
  });
  const requiredCustomFields = projectCustomFields.filter((f) => f.is_required);
  const optionalCustomFields = projectCustomFields.filter((f) => !f.is_required);

  const selectedQuickProject = useMemo(
    () => accessibleProjects.find((p) => p.project_id === projectId) ?? null,
    [accessibleProjects, projectId],
  );

  const employees = useMemo(() => {
    if (isQuick && selectedQuickProject) {
      return selectedQuickProject.members.map((m) => ({
        emp_id: m.emp_id,
        name: m.name,
        email: '',
        avatar_url: null,
        role_name: '',
        department_name: '',
      }));
    }
    if (!projectOptions) return allEmployees;
    const team = new Set(projectOptions.find((p) => p.id === projectId)?.memberIds ?? []);
    initialData?.assignees?.forEach((a) => team.add(a.employee_id));
    return allEmployees.filter((e) => team.has(e.emp_id));
  }, [isQuick, selectedQuickProject, allEmployees, projectOptions, projectId, initialData]);

  const qaOptions = useMemo(() => employees.filter((e) => !assigneeIds.includes(e.emp_id)), [employees, assigneeIds]);
  const mainEmployees = useMemo(() => employees.filter((e) => assigneeIds.includes(e.emp_id)), [employees, assigneeIds]);
  // The hours of a parent task are the sum of its sub tasks, so they are changed there
  const hoursFromSubTasks = isEdit && hasSubTasks;
  const subTotal = subTasks.reduce((s, st) => s + (st.allocatedMinutes || 0), 0);
  const timesMatch = !hasSubTasks || subTasks.length === 0 || subTotal === (allocatedMinutes || 0);

  if (!isOpen) return null;

  const patchSub = (key: string, p: Partial<SubTaskDraft>) => setSubTasks((l) => l.map((s) => (s.key === key ? { ...s, ...p } : s)));
  const addSub = () =>
    setSubTasks((l) => [
      ...l,
      {
        key: `st_${Date.now()}_${l.length}`,
        title: '',
        description: '',
        allocatedMinutes: null,
        storyPoints: '',
        startDate,
        dueDate,
        assigneeIds: [],
        priority,
        taskTypeId,
        otherTaskType: '',
      },
    ]);

  const validate = () => {
    const e: Record<string, string> = {};
    if (!taskTitle.trim()) e.title = 'Please enter the Task Name.';
    else if (taskTitle.trim().length > 150) e.title = 'Task Name cannot be longer than 150 characters.';
    if (!isQuick && (!allocatedMinutes || allocatedMinutes <= 0)) {
      e.allocated = 'Allocated Time is mandatory and must be greater than zero.';
    } else if (allocatedMinutes != null && allocatedMinutes <= 0) {
      e.allocated = 'Allocated Time must be greater than zero.';
    }
    if (!isQuick) {
      const parsedSp = parseStoryPointsInput(storyPoints);
      if (!parsedSp.valid && parsedSp.error) e.storyPoints = parsedSp.error;
    }
    if (startDate && dueDate && startDate > dueDate) e.dates = 'Start date cannot be after the Due Date.';
    if (projectOptions && !isEdit && !projectId) e.project = 'Please select the Project.';
    if (!isQuick) {
      if (assigneeIds.length === 0) {
        e.assignees =
          componentIds.length > 0
            ? 'Choose an assignee.'
            : 'Please select the employee in Assigned To.';
      }
      else if (!hasSubTasks && assigneeIds.length !== 1) e.assignees = 'Only one employee can be selected. Tick "Has Sub Tasks" to share the task.';
      if (hasSubTasks && !leadId) e.lead = 'Please select the Lead.';
      else if (hasSubTasks && leadId && !assigneeIds.includes(leadId)) e.lead = 'The Lead must be one of the employees in Assigned To.';
    }
    if (qaId && assigneeIds.includes(qaId)) e.qa = 'QA must be a different person from the developer.';
    if (!priority) e.priority = 'Please select the Priority.';
    if (!isQuick && !taskTypeId) e.taskType = 'Please select the Task Type.';
    if (isOther(taskTypeId)) {
      if (!otherTaskType.trim()) e.other = 'Please enter the Other Task Type.';
      else if (otherTaskType.trim().length > 100) e.other = 'Other Task Type cannot be longer than 100 characters.';
    }
    if (hasSubTasks && !isEdit) {
      if (subTasks.length === 0) e.subTasks = 'Please add at least one sub task, or untick "Has Sub Tasks".';
      subTasks.forEach((st, i) => {
        if (!st.title.trim()) e.subTasks = `Please enter the name of sub task ${i + 1}.`;
        else if (!isQuick && st.assigneeIds.length === 0) e.subTasks = `Please select the employee(s) for sub task ${i + 1}.`;
        else if (!st.allocatedMinutes || st.allocatedMinutes <= 0) e.subTasks = `Please enter the time of sub task ${i + 1}.`;
        else if (allocatedMinutes && st.allocatedMinutes > allocatedMinutes) e.subTasks = `Sub task ${i + 1} cannot be longer than the main task.`;
        else if (isOther(st.taskTypeId) && !st.otherTaskType.trim()) e.subTasks = `Please enter the Other Task Type of sub task ${i + 1}.`;
        else if (!isQuick) {
          const stSp = parseStoryPointsInput(st.storyPoints);
          if (!stSp.valid && stSp.error) e.subTasks = `Sub task ${i + 1}: ${stSp.error}`;
        }
      });
      subTasks.forEach((st, i) => {
        if (!e.subTasks && st.startDate && st.dueDate && st.startDate > st.dueDate) e.subTasks = `Sub task ${i + 1}: start date cannot be after its due date.`;
      });
      if (!e.subTasks && !timesMatch) {
        e.subTasks = `The total time of all sub tasks (${formatMinutesToHuman(subTotal)}) must be equal to the Allocated Time (${formatMinutesToHuman(allocatedMinutes)}).`;
      }
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setFormError(null);
    setCreated(null);
    const form = ev.currentTarget as HTMLElement;
    const showError = () =>
      requestAnimationFrame(() => form.querySelector('[role="alert"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    if (!validate()) {
      showError();
      return;
    }
    setIsSubmitting(true);
    try {
      const sp = !isQuick ? parseStoryPointsInput(storyPoints).value : undefined;
      const payload: any = {
        title: taskTitle.trim(),
        description: description.trim() || undefined,
        allocated_minutes: hoursFromSubTasks ? undefined : allocatedMinutes || undefined,
        ...(isQuick ? {} : isEdit ? { story_points: sp } : sp !== null ? { story_points: sp } : {}),
        // Editing may clear the date, so an empty field is sent as null there
        start_date: startDate || (isEdit ? null : undefined),
        due_date: dueDate || (isEdit ? null : undefined),
        priority,
        task_type_id: taskTypeId ?? undefined,
        ...(initialData?.parent_task_id == null && issueTypeId !== undefined ? { issue_type_id: issueTypeId } : {}),
        ...(initialData?.parent_task_id == null && activeProjectId != null && epicId !== undefined ? { epic_id: epicId } : {}),
        ...(initialData?.parent_task_id == null && activeProjectId != null && fixVersionId !== undefined ? { fix_version_id: fixVersionId } : {}),
        ...(activeProjectId != null && (componentIds.length > 0 || isEdit) ? { component_ids: componentIds } : {}),
        other_task_type: isOther(taskTypeId) ? otherTaskType.trim() : undefined,
        ...(!isEdit && activeProjectId != null && Object.keys(customFieldDrafts).length > 0
          ? { custom_fields: customFieldDrafts }
          : {}),
      };
      if (isQuick && !isEdit) {
        if (projectId) {
          payload.project_id = projectId;
          if (sprintId) payload.sprint_id = sprintId;
          if (assigneeIds.length) payload.assignee_ids = assigneeIds;
        }
      } else if (!isQuick) {
        payload.assignee_ids = assigneeIds;
      }
      if (mode === 'project') {
        payload.sprint_id = sprintId || undefined;
        // Editing may remove the QA step, so an empty field is sent as null there
        payload.qa_assignee_id = qaId || (isEdit ? null : undefined);
      }
      if (!isEdit) {
        if (projectOptions) payload.project_id = projectId;
        payload.has_sub_tasks = hasSubTasks;
        if (hasSubTasks) {
          if (!isQuick) payload.lead_employee_id = leadId;
          payload.sub_tasks = subTasks.map((st) => {
            const subSp = !isQuick ? parseStoryPointsInput(st.storyPoints).value : null;
            return {
              title: st.title.trim(),
              description: st.description.trim() || undefined,
              allocated_minutes: st.allocatedMinutes || undefined,
              ...(subSp !== null ? { story_points: subSp } : {}),
              start_date: st.startDate || undefined,
              due_date: st.dueDate || undefined,
              assignee_ids: isQuick ? [] : st.assigneeIds,
              priority: st.priority,
              task_type_id: st.taskTypeId,
              other_task_type: isOther(st.taskTypeId) ? st.otherTaskType.trim() : undefined,
            };
          });
        }
      }
      await onSubmit(payload as CreateTaskDto);
      if (createAnother && !isEdit) {
        // Jira's "Create another": keep the dialog, clear the form, stay in the same sprint
        const name = taskTitle.trim();
        resetFields(null, sprintId, projectId);
        setCreated(name);
      } else {
        onClose();
      }
    } catch (err: any) {
      setFormError(err?.detail || err?.message || 'Could not save the task. Please try again.');
      showError();
    } finally {
      setIsSubmitting(false);
    }
  };

  const typeSelect = (value: number | undefined, onChange: (id?: number) => void, ariaLabel = 'Task type') => (
    <SearchSelect
      aria-label={ariaLabel}
      value={value ? String(value) : ''}
      onChange={(v) => onChange(v ? Number(v) : undefined)}
      options={typeOptions.map((t) => ({ value: String(t.id), label: t.label }))}
      placeholder="Select"
      buttonClassName={INPUT}
    />
  );
  const prioritySelect = (value: TaskPriority, onChange: (p: TaskPriority) => void, ariaLabel = 'Priority') => (
    <SearchSelect
      aria-label={ariaLabel}
      value={value}
      onChange={(v) => v && onChange(v as TaskPriority)}
      options={priorityLookups.map((p) => ({ value: p.code, label: p.label }))}
      buttonClassName={INPUT}
    />
  );

  return (
    <JiraModal
      title={title}
      size="lg"
      onClose={onClose}
      onSubmit={handleSubmit}
      zIndex={60}
      footerStart={
        !isEdit ? (
          <label className="inline-flex cursor-pointer items-center gap-2 text-[14px]">
            <input type="checkbox" checked={createAnother} onChange={(e) => setCreateAnother(e.target.checked)} className="h-4 w-4 accent-[color:var(--ac-main,#0052CC)]" />
            Create another
          </label>
        ) : undefined
      }
      footer={
        <>
          <button type="button" onClick={onClose} className={J_BTN_SUBTLE}>Cancel</button>
          <button type="submit" disabled={isSubmitting} className={J_BTN_PRIMARY}>
            {isSubmitting && <Spinner className="h-3.5 w-3.5" />} {isEdit ? 'Save' : 'Create'}
          </button>
        </>
      }
    >
      <p className="text-[12px] text-[#5E6C84]">Required fields are marked with an asterisk <span className="text-[#DE350B]">*</span></p>
      {created && <JBanner tone="success"><b className="font-semibold">{created}</b> was created. Add another below.</JBanner>}
      {formError && <JBanner>{formError}</JBanner>}

      {isEdit && (
        <div>
          <label className={LABEL}>Task ID</label>
          <input value={(initialData as any)?.task_code || ''} disabled className={INPUT} />
        </div>
      )}

      {projectOptions && !isEdit && (
        <div>
          <label className={LABEL} htmlFor="task-project">
            Project <Req />
          </label>
          <SearchSelect
            id="task-project"
            aria-label="Project"
            value={projectId ? String(projectId) : ''}
            onChange={(v) => {
              setProjectId(v ? Number(v) : undefined);
              // People chosen from another project's team do not carry over
              setAssigneeIds([]);
              setLeadId(undefined);
              setQaId(undefined);
              setSubTasks((l) => l.map((st) => ({ ...st, assigneeIds: [] })));
            }}
            options={projectOptions.map((p) => ({ value: String(p.id), label: p.label }))}
            placeholder="Select project"
            searchPlaceholder="Search projects…"
            invalid={Boolean(errors.project)}
            buttonClassName={INPUT}
          />
          <Err text={errors.project} />
        </div>
      )}

      {isQuick && !isEdit && accessibleProjects.length > 0 && (
        <div className="space-y-3 rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] p-3">
          <div>
            <label className={LABEL}>Project (optional)</label>
            <SearchSelect
              aria-label="Quick task project"
              value={projectId ? String(projectId) : ''}
              onChange={(v) => {
                const nextId = v ? Number(v) : undefined;
                setProjectId(nextId);
                setSprintId(undefined);
                setEpicId(undefined);
                setFixVersionId(undefined);
                setComponentIds([]);
                if (nextId && currentUser?.emp_id) {
                  const chosen = accessibleProjects.find((p) => p.project_id === nextId);
                  if (chosen?.member_ids.includes(currentUser.emp_id)) {
                    setAssigneeIds([currentUser.emp_id]);
                  } else if (chosen?.member_ids[0]) {
                    setAssigneeIds([chosen.member_ids[0]]);
                  } else {
                    setAssigneeIds([]);
                  }
                } else {
                  setAssigneeIds([]);
                }
              }}
              options={accessibleProjects.map((p) => ({
                value: String(p.project_id),
                label: `${p.project_no} · ${p.project_name}`,
              }))}
              placeholder="Personal quick task (no project)"
              clearable
              buttonClassName={INPUT}
            />
            <p className="mt-1 text-[12px] text-[#5E6C84]">
              {selectedQuickProject
                ? `${projectApproverNote(selectedQuickProject)} Time you log counts in the project.`
                : 'Without a project this is your own task and you close it yourself. You can link it to a project later.'}
            </p>
          </div>
          {projectId != null && selectedQuickProject && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={LABEL}>Assigned To</label>
                <SearchSelect
                  aria-label="Quick task assignee"
                  value={assigneeIds[0] ? String(assigneeIds[0]) : ''}
                  onChange={(v) => setAssigneeIds(v ? [Number(v)] : [])}
                  options={selectedQuickProject.members.map((m) => ({
                    value: String(m.emp_id),
                    label: m.name,
                  }))}
                  placeholder="Select project member"
                  buttonClassName={INPUT}
                />
              </div>
              {quickProjectSprints.filter((s) => s.status !== 'completed').length > 0 && (
                <div>
                  <label className={LABEL}>Sprint</label>
                  <SearchSelect
                    aria-label="Quick task sprint"
                    value={sprintId ? String(sprintId) : ''}
                    onChange={(v) => setSprintId(v ? Number(v) : undefined)}
                    options={quickProjectSprints
                      .filter((s) => s.status !== 'completed')
                      .map((s) => ({
                        value: String(s.sprint_id),
                        label: `${s.sprint_name} (${s.status})`,
                      }))}
                    placeholder="Backlog"
                    clearable
                    buttonClassName={INPUT}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div>
        <label className={LABEL}>
          Task Name <Req />
        </label>
        <input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} maxLength={150} className={INPUT} placeholder="e.g. Website Update" />
        <Err text={errors.title} />
      </div>

      <div>
        <label className={LABEL}>Task Description</label>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={INPUT} placeholder="Details of the work to be done" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <DurationField label={isQuick ? 'Allocated Time (optional)' : 'Allocated Time *'} value={allocatedMinutes} onChange={setAllocatedMinutes} error={errors.allocated} disabled={hoursFromSubTasks} helperText={hoursFromSubTasks ? 'The sum of its sub tasks. Change the hours on a sub task.' : undefined} />
        <div>
          <label className={LABEL} htmlFor="task-start">Start date</label>
          <input id="task-start" type="date" value={startDate} max={dueDate || undefined} onChange={(e) => setStartDate(e.target.value)} className={INPUT} />
        </div>
        <div>
          <label className={LABEL} htmlFor="task-due">Due date</label>
          <input id="task-due" type="date" value={dueDate} min={startDate || undefined} onChange={(e) => setDueDate(e.target.value)} className={INPUT} />
          <DueHint due={dueDate} projectDeadline={projectDeadline} />
        </div>
      </div>
      <Err text={errors.dates} />

      {mode === 'project' && (
        <div>
          <label className={LABEL}>Sprint</label>
          <SearchSelect
            aria-label="Sprint"
            value={sprintId ? String(sprintId) : ''}
            onChange={(v) => setSprintId(v ? Number(v) : undefined)}
            options={[{ value: '', label: 'No sprint (Backlog)' }, ...sprintOptions.map((s) => ({ value: String(s.id), label: s.label }))]}
            buttonClassName={INPUT}
          />
        </div>
      )}

      {!isQuick && (
        <div>
          {hasSubTasks ? (
            <MultiEmployeeSelect
              employees={employees}
              selectedIds={assigneeIds}
              label="Assigned To *"
              error={errors.assignees}
              onChange={(ids) => {
                setAssigneeIds(ids);
                if (leadId && !ids.includes(leadId)) setLeadId(undefined);
                setSubTasks((l) => l.map((st) => ({ ...st, assigneeIds: st.assigneeIds.filter((id) => ids.includes(id)) })));
              }}
            />
          ) : (
            <>
              <label className={LABEL}>
                Assigned To <Req />
              </label>
              <SearchSelect
                aria-label="Assigned To"
                value={assigneeIds[0] ? String(assigneeIds[0]) : ''}
                onChange={(v) => setAssigneeIds(v ? [Number(v)] : [])}
                options={employees.map((emp) => ({ value: String(emp.emp_id), label: emp.name }))}
                placeholder="Select employee"
                searchPlaceholder="Search people…"
                invalid={Boolean(errors.assignees)}
                buttonClassName={INPUT}
              />
              <Err text={errors.assignees} />
            </>
          )}
        </div>
      )}

      {mode === 'project' && (
        <div>
          <label className={LABEL}>QA (tester)</label>
          <SearchSelect
            aria-label="QA (tester)"
            value={qaId ? String(qaId) : ''}
            onChange={(v) => setQaId(v ? Number(v) : undefined)}
            options={[
              { value: '', label: 'No QA step: goes straight to approval' },
              ...qaOptions.map((emp) => ({ value: String(emp.emp_id), label: emp.name })),
            ]}
            searchPlaceholder="Search people…"
            invalid={Boolean(errors.qa)}
            buttonClassName={INPUT}
          />
          <p className="mt-1 text-[12px] text-[#5E6C84]">When the developer finishes, the issue goes to this person for testing before approval.</p>
          <Err text={errors.qa} />
        </div>
      )}

      {!isEdit && (
        <div className="space-y-3 rounded-[3px] bg-[#F4F5F7] p-3">
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={hasSubTasks}
              onChange={(e) => {
                setHasSubTasks(e.target.checked);
                if (!e.target.checked) {
                  setSubTasks([]);
                  setLeadId(undefined);
                  setAssigneeIds((ids) => ids.slice(0, 1));
                }
              }}
            />
            <span className="flex items-center gap-1.5 text-[14px] font-medium text-[#172B4D]">
              <GitBranch className="h-4 w-4 text-[color:var(--ac-main,#0052CC)]" /> Has Sub Tasks
            </span>
          </label>

          {hasSubTasks && !isQuick && (
            <div>
              <label className={LABEL}>
                Lead <Req />
              </label>
              <SearchSelect
                aria-label="Lead"
                value={leadId ? String(leadId) : ''}
                onChange={(v) => setLeadId(v ? Number(v) : undefined)}
                options={mainEmployees.map((emp) => ({ value: String(emp.emp_id), label: emp.name }))}
                placeholder={mainEmployees.length ? 'Select the Lead' : 'Select employees in Assigned To first'}
                disabled={mainEmployees.length === 0}
                invalid={Boolean(errors.lead)}
                buttonClassName={INPUT}
              />
              <Err text={errors.lead} />
            </div>
          )}
        </div>
      )}

      {initialData?.parent_task_id == null && issueTypeLookups.length > 0 && (
        <div>
          <label className={LABEL}>Issue Type</label>
          <SearchSelect
            aria-label="Issue Type"
            value={issueTypeId ? String(issueTypeId) : ''}
            onChange={(v) => setIssueTypeId(v ? Number(v) : undefined)}
            options={issueTypeLookups.map((opt) => ({ value: String(opt.id), label: opt.label }))}
            placeholder="Task"
            searchPlaceholder="Search issue type…"
            buttonClassName={INPUT}
          />
        </div>
      )}

      {initialData?.parent_task_id == null && activeProjectId != null && projectEpics.length > 0 && (
        <div>
          <label className={LABEL}>Epic</label>
          <SearchSelect
            aria-label="Epic"
            value={epicId ? String(epicId) : ''}
            onChange={(v) => setEpicId(v ? Number(v) : null)}
            options={projectEpics.map((ep) => ({
              value: String(ep.epic_id),
              label: `${ep.epic_key} · ${ep.name}`,
            }))}
            placeholder="No epic"
            searchPlaceholder="Search epics…"
            clearable
            buttonClassName={INPUT}
          />
        </div>
      )}
      {activeProjectId != null && initialData?.parent_task_id == null && projectVersions.length > 0 && (
        <div>
          <label className={LABEL}>Fix version</label>
          <SearchSelect
            aria-label="Fix version"
            value={fixVersionId ? String(fixVersionId) : ''}
            onChange={(v) => setFixVersionId(v ? Number(v) : null)}
            options={projectVersions
              .filter((v) => v.status !== 'archived')
              .map((v) => ({
                value: String(v.version_id),
                label: v.name,
              }))}
            placeholder="No fix version"
            searchPlaceholder="Search versions…"
            clearable
            buttonClassName={INPUT}
          />
        </div>
      )}

      {activeProjectId != null && (
        <div>
          <label className={LABEL}>Components</label>
          <div className="rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-1 py-0.5">
            <ComponentPicker
              projectId={activeProjectId}
              projectManagerId={projectManagerId}
              valueIds={componentIds}
              onChange={(nextIds, resolvedDefaultEmpId) => {
                setComponentIds(nextIds);
                if (!isEdit && assigneeIds.length === 0 && resolvedDefaultEmpId != null) {
                  if (employees.some((emp) => emp.emp_id === resolvedDefaultEmpId)) {
                    setAssigneeIds([resolvedDefaultEmpId]);
                    setErrors((prev) => {
                      const copy = { ...prev };
                      delete copy.assignees;
                      return copy;
                    });
                  }
                }
              }}
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className={LABEL}>
            Priority <Req />
          </label>
          {prioritySelect(priority, setPriority)}
          <Err text={errors.priority} />
        </div>
        <div>
          <label className={LABEL}>
            Task Type {!isQuick && <Req />}
          </label>
          {typeSelect(taskTypeId, setTaskTypeId)}
          <Err text={errors.taskType} />
        </div>
      </div>

      {isOther(taskTypeId) && (
        <div>
          <label className={LABEL}>
            Other Task Type <Req />
          </label>
          <input value={otherTaskType} onChange={(e) => setOtherTaskType(e.target.value)} maxLength={100} className={INPUT} />
          <Err text={errors.other} />
        </div>
      )}

      {!isQuick && (
        <div>
          <label className={LABEL} htmlFor="task-story-points">Story point estimate</label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id="task-story-points"
              type="number"
              step="0.5"
              min={STORY_POINTS_MIN}
              max={STORY_POINTS_MAX}
              value={storyPoints}
              onChange={(e) => setStoryPoints(e.target.value)}
              placeholder="Optional (e.g. 3)"
              className={`${INPUT} w-36`}
            />
            <div className="flex flex-wrap items-center gap-1">
              {STORY_POINT_SUGGESTIONS.map((pt) => (
                <button
                  key={pt}
                  type="button"
                  onClick={() => setStoryPoints(String(pt))}
                  className={`h-6 min-w-[26px] cursor-pointer rounded-full px-2 text-[11px] font-semibold tabular-nums transition ${
                    storyPoints === String(pt)
                      ? 'bg-[color:var(--ac-main,#0052CC)] text-white'
                      : 'bg-[#F4F5F7] text-[#42526E] hover:bg-[#DFE1E6]'
                  }`}
                >
                  {pt}
                </button>
              ))}
            </div>
          </div>
          <Err text={errors.storyPoints} />
        </div>
      )}

      {!isEdit && activeProjectId != null && requiredCustomFields.length > 0 && (
        <div className="space-y-3 border-t border-[#DFE1E6] pt-3">
          {requiredCustomFields.map((cf) => (
            <CreateIssueCustomFieldInput
              key={cf.field_id}
              field={cf}
              value={customFieldDrafts[String(cf.field_id)]}
              members={employees.map((e) => ({ emp_id: e.emp_id, name: e.name }))}
              onChange={(val) =>
                setCustomFieldDrafts((prev) => ({ ...prev, [String(cf.field_id)]: val }))
              }
            />
          ))}
        </div>
      )}

      {!isEdit && activeProjectId != null && optionalCustomFields.length > 0 && (
        <div className="border-t border-[#DFE1E6] pt-2">
          <button
            type="button"
            onClick={() => setShowMoreFields((v) => !v)}
            className="cursor-pointer text-[13px] font-medium text-[#0052CC] hover:underline"
          >
            {showMoreFields
              ? 'Hide more fields'
              : `More fields (${optionalCustomFields.length})`}
          </button>
          {showMoreFields && (
            <div className="mt-3 space-y-3">
              {optionalCustomFields.map((cf) => (
                <CreateIssueCustomFieldInput
                  key={cf.field_id}
                  field={cf}
                  value={customFieldDrafts[String(cf.field_id)]}
                  members={employees.map((e) => ({ emp_id: e.emp_id, name: e.name }))}
                  onChange={(val) =>
                    setCustomFieldDrafts((prev) => ({ ...prev, [String(cf.field_id)]: val }))
                  }
                />
              ))}
            </div>
          )}
        </div>
      )}

      {hasSubTasks && !isEdit && (
        <div className="space-y-3 rounded-[3px] bg-[#F4F5F7] p-3">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-semibold text-[#172B4D]">Sub-tasks</span>
            <span className={`text-[11px] font-semibold flex items-center gap-1 ${timesMatch ? 'text-emerald-700' : 'text-amber-700'}`}>
              {timesMatch ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
              {formatMinutesToHuman(subTotal) || '0m'} of {formatMinutesToHuman(allocatedMinutes) || '0m'}
            </span>
          </div>
          {subTasks.map((st, i) => (
            <div key={st.key} className="space-y-2 rounded-[3px] bg-white p-3 shadow-[0_1px_1px_rgba(9,30,66,0.25),0_0_1px_rgba(9,30,66,0.31)]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">Sub task {i + 1}</span>
                <button type="button" onClick={() => setSubTasks((l) => l.filter((x) => x.key !== st.key))} className="text-rose-500 hover:text-rose-700" aria-label="Remove sub task">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <input value={st.title} onChange={(e) => patchSub(st.key, { title: e.target.value })} maxLength={150} placeholder="Task Name *" className={INPUT} />
              <textarea value={st.description} onChange={(e) => patchSub(st.key, { description: e.target.value })} rows={2} placeholder="Task Description" className={INPUT} />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <DurationField label="Allocated Time *" value={st.allocatedMinutes} onChange={(m) => patchSub(st.key, { allocatedMinutes: m })} />
                <div>
                  <label className={LABEL}>Start date</label>
                  <input type="date" value={st.startDate} max={st.dueDate || undefined} onChange={(e) => patchSub(st.key, { startDate: e.target.value })} className={INPUT} />
                </div>
                <div>
                  <label className={LABEL}>Due date</label>
                  <input type="date" value={st.dueDate} onChange={(e) => patchSub(st.key, { dueDate: e.target.value })} className={INPUT} />
                  <DueHint due={st.dueDate} projectDeadline={projectDeadline} />
                </div>
              </div>
              {!isQuick && (
                <div>
                  <label className={LABEL}>Story point estimate</label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="number"
                      step="0.5"
                      min={STORY_POINTS_MIN}
                      max={STORY_POINTS_MAX}
                      value={st.storyPoints}
                      onChange={(e) => patchSub(st.key, { storyPoints: e.target.value })}
                      placeholder="Optional"
                      className={`${INPUT} w-28`}
                    />
                    {STORY_POINT_SUGGESTIONS.map((pt) => (
                      <button
                        key={pt}
                        type="button"
                        onClick={() => patchSub(st.key, { storyPoints: String(pt) })}
                        className={`h-6 min-w-[24px] cursor-pointer rounded-full px-1.5 text-[11px] font-semibold tabular-nums transition ${
                          st.storyPoints === String(pt)
                            ? 'bg-[color:var(--ac-main,#0052CC)] text-white'
                            : 'bg-[#F4F5F7] text-[#42526E] hover:bg-[#DFE1E6]'
                        }`}
                      >
                        {pt}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {!isQuick && (
                <MultiEmployeeSelect
                  employees={mainEmployees}
                  selectedIds={st.assigneeIds}
                  label="Assigned To *"
                  onChange={(ids) => patchSub(st.key, { assigneeIds: ids })}
                />
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {prioritySelect(st.priority, (p) => patchSub(st.key, { priority: p }), `Sub task ${i + 1} priority`)}
                {typeSelect(st.taskTypeId, (id) => patchSub(st.key, { taskTypeId: id }), `Sub task ${i + 1} type`)}
              </div>
              {isOther(st.taskTypeId) && (
                <input value={st.otherTaskType} onChange={(e) => patchSub(st.key, { otherTaskType: e.target.value })} maxLength={100} placeholder="Other Task Type *" className={INPUT} />
              )}
            </div>
          ))}
          <button type="button" onClick={addSub} className="inline-flex cursor-pointer items-center gap-1 text-[14px] font-medium text-[color:var(--ac-main,#0052CC)] hover:underline">
            <Plus className="w-3.5 h-3.5" /> Add sub task
          </button>
          <Err text={errors.subTasks} />
        </div>
      )}
    </JiraModal>
  );
};
