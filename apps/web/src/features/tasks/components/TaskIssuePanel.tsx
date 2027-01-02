import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Bug, CheckCircle2, ExternalLink, FolderKanban, Zap } from 'lucide-react';
import type { TaskDetailDto } from '@vernoxy-pulse/api-client';
import { useAuth } from '@/features/auth/context/AuthContext';
import { ProjectIssueView } from '@/features/projects/components/ProjectIssueView';
import { CreateBugModal } from '@/features/projects/components/CreateBugModal';
import { createProjectBug, fetchProjectBugs, fetchProjectDetail, fetchSprintTasks } from '@/features/projects/api/projects.api';
import type { CreateProjectBugPayload, ProjectMember, ProjectTaskItem } from '@/features/projects/types';
import type { TaskStage } from '../types';
import { Spinner } from '@/shared/ui/Loader';

interface TaskIssuePanelProps {
  task: TaskDetailDto | null;
  isOpen: boolean;
  /** Admin: approves and sends back work in review, edits the task and changes its dates. */
  isAdmin: boolean;
  /** Where the user came from, shown at the start of the breadcrumb ("My tasks", "Task management"). */
  heading: string;
  onClose: () => void;
  onEdit?: (task: TaskDetailDto) => void;
  onMoveStage: (taskId: number, stage: TaskStage, note?: string, holdReason?: string) => void | Promise<void>;
  onTrackWorkSession: (taskId: number, action: 'start' | 'pause' | 'finish', note?: string) => void | Promise<void>;
  onChangeDate?: (taskId: number, field: 'start_date' | 'due_date', date: string | null) => Promise<void>;
  onLabelsUpdated?: () => void;
}

/**
 * The task opened from My Tasks or Task Management: the same Jira issue view the projects use, in a side panel.
 * Description, child issues, work log, history and the Details and Time tracking panels are all there.
 */
export const TaskIssuePanel: React.FC<TaskIssuePanelProps> = ({ task, isOpen, isAdmin, heading, onClose, onEdit, onMoveStage, onTrackWorkSession, onChangeDate, onLabelsUpdated }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const projectId = task?.project_id ?? null;
  const { data: projectBugs = [], refetch: reloadBugs } = useQuery({
    queryKey: ['project-bugs', projectId],
    queryFn: () => fetchProjectBugs(projectId!),
    enabled: isOpen && projectId !== null,
  });

  // Report a bug against this task (QA and anyone else working on a project task)
  const [bugOpen, setBugOpen] = useState(false);
  const [bugLoading, setBugLoading] = useState(false);
  const [bugMembers, setBugMembers] = useState<ProjectMember[]>([]);
  const [bugTasks, setBugTasks] = useState<ProjectTaskItem[]>([]);
  const [bugError, setBugError] = useState<string | null>(null);
  const [bugDone, setBugDone] = useState(false);

  const isAssignedToMe = Boolean(
    task && user && (task.assignees?.some((a) => a.employee_id === user.emp_id) || task.lead_employee_id === user.emp_id),
  );
  const canReportBug = Boolean(task?.project_id && (isAssignedToMe || isAdmin));

  const openBugForm = async () => {
    if (!task?.project_id) return;
    setBugError(null);
    setBugLoading(true);
    try {
      const [project, tasks] = await Promise.all([fetchProjectDetail(task.project_id), fetchSprintTasks(task.project_id)]);
      setBugMembers(project.members || []);
      setBugTasks(tasks);
      setBugOpen(true);
    } catch (err: any) {
      setBugError(err?.detail || err?.message || 'Could not open the bug form. Please try again.');
    } finally {
      setBugLoading(false);
    }
  };

  const submitBug = async (payload: CreateProjectBugPayload) => {
    if (!task?.project_id) return;
    await createProjectBug(task.project_id, payload);
    setBugOpen(false);
    setBugDone(true);
    void reloadBugs();
    setTimeout(() => setBugDone(false), 4000);
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Drawn on the body, not inside the page: a parent with a transform or filter would otherwise make "fixed" relative to it,
  // leaving a strip at the top of the screen that the dim layer does not cover.
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end bg-[rgba(9,30,66,0.54)]" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside role="dialog" aria-modal="true" aria-label="Task details" className="flex h-full w-screen flex-col bg-white shadow-[0_8px_16px_-4px_rgba(9,30,66,0.25),0_0_1px_rgba(9,30,66,0.31)] animate-in slide-in-from-right duration-200 sm:max-w-3xl xl:max-w-[1100px]">
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {task && (task.project_id || task.source === 'quick') && (
            <div className="mb-3 flex flex-wrap items-center gap-2 text-[13px]">
              {task.project_id ? (
                <Link
                  to={`/projects/${task.project_id}?task=${task.task_id}`}
                  className="inline-flex items-center gap-1.5 rounded-[3px] bg-[color:var(--ac-50,#DEEBFF)] px-2 py-1 font-medium text-[color:var(--ac-dark,#0747A6)] hover:bg-[color:var(--ac-200,#B3D4FF)]"
                >
                  <FolderKanban className="h-3.5 w-3.5" />
                  {task.project_no ?? 'Project'}
                  <ExternalLink className="h-3 w-3" /> Open in project
                </Link>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-[3px] bg-[#FFF0B3] px-2 py-1 font-medium text-[#172B4D]">
                  <Zap className="h-3.5 w-3.5" /> Quick task: only you see it
                </span>
              )}
              {canReportBug && (
                <button
                  type="button"
                  id="task-report-bug-button"
                  onClick={openBugForm}
                  disabled={bugLoading}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] bg-[#FFEBE6] px-2 py-1 font-medium text-[#BF2600] transition hover:bg-[#FFBDAD] disabled:opacity-60"
                >
                  {bugLoading ? <Spinner className="h-3.5 w-3.5" /> : <Bug className="h-3.5 w-3.5" />}
                  Report bug
                </button>
              )}
              {bugDone && (
                <span role="status" className="inline-flex items-center gap-1.5 rounded-[3px] bg-[#E3FCEF] px-2 py-1 font-medium text-[#006644]">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Bug reported
                </span>
              )}
              {bugError && <span role="alert" className="text-[#BF2600]">{bugError}</span>}
              {task.parent_task_id && task.parent_task_code && (
                <span className="text-[#5E6C84]">Sub-task of {task.parent_task_code}{task.parent_task_title ? ` · ${task.parent_task_title}` : ''}</span>
              )}
            </div>
          )}
          {task ? (
            <ProjectIssueView
              key={task.task_id}
              task={task}
              projectName={task.project_name || heading}
              isAdmin={isAdmin}
              canApprove={isAdmin || (task as { project_manager_id?: number | null }).project_manager_id === user?.emp_id}
              currentEmpId={user?.emp_id}
              currentUserName={user?.name}
              currentUserAvatar={(user as { profile_picture?: string | null } | null)?.profile_picture ?? null}
              canEditDates={isAdmin}
              linkedBugs={projectBugs.filter((b) => b.task_id === task.task_id)}
              onOpenBug={(bugId) => navigate(`/projects/${projectId}?bug=${bugId}`)}
              onClose={onClose}
              onEdit={isAdmin ? onEdit : undefined}
              onMoveStage={onMoveStage}
              onTrackWorkSession={async (id, action, note) => { await onTrackWorkSession(id, action, note); }}
              onChangeDate={onChangeDate}
              onLabelsUpdated={onLabelsUpdated}
            />
          ) : (
            <div className="flex h-64 items-center justify-center gap-2 text-[14px] text-[#5E6C84]">
              <Spinner className="h-4 w-4" /> Loading task…
            </div>
          )}
        </div>
      </aside>

      {task?.project_id && (
        <CreateBugModal
          projectId={task.project_id}
          projectMembers={bugMembers}
          tasks={bugTasks}
          defaultTaskId={task.task_id}
          isOpen={bugOpen}
          onClose={() => setBugOpen(false)}
          onSubmit={submitBug}
        />
      )}
    </div>,
    document.body,
  );
};
