import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  FolderKanban,
  AlertCircle,
  Plus,
  BarChart3,
} from 'lucide-react';
import { useAuth } from '@/features/auth/context/AuthContext';
import { useSocket } from '@/shared/socket/SocketContext';
import {
  createProject,
  fetchAssignableEmployees,
  fetchProjects,
  updateProjectStatus,
} from '../api/projects.api';
import type {
  AssignableEmployee,
  CreateProjectPayload,
  ProjectItem,
  ProjectStatus,
} from '../types';
import { ProjectCard } from '../components/ProjectCard';
import { ProjectTableView } from '../components/ProjectTableView';
import { ProjectKanbanView } from '../components/ProjectKanbanView';
import { ProjectFilterBar, ViewMode } from '../components/ProjectFilterBar';
import { CreateProjectModal } from '../components/CreateProjectModal';
import { ProjectDetailsDrawer } from '../components/ProjectDetailsDrawer';
import { ProjectDashboardTab } from '../components/dashboard/ProjectDashboardTab';

export const ProjectsPage: React.FC = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id?: string }>();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const currentTab = searchParams.get('tab') === 'dashboard' ? 'dashboard' : 'projects';

  const setTab = (tab: 'projects' | 'dashboard') => {
    const next = new URLSearchParams(searchParams);
    if (tab === 'dashboard') {
      next.set('tab', 'dashboard');
    } else {
      next.delete('tab');
    }
    setSearchParams(next, { replace: true });
  };
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [employees, setEmployees] = useState<AssignableEmployee[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // View & Filters
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [pmFilter, setPmFilter] = useState('all');
  const [startDateFilter, setStartDateFilter] = useState('');
  const [endDateFilter, setEndDateFilter] = useState('');

  // Modals & Right Side Drawer
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedProject, setSelectedProject] = useState<ProjectItem | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(id ? Number(id) : null);
  // /projects/:id?task=12 or ?bug=3 opens that issue straight away (links from My tasks and My bugs)
  const linkedTaskId = searchParams.get('task') ? Number(searchParams.get('task')) : null;
  const linkedBugId = searchParams.get('bug') ? Number(searchParams.get('bug')) : null;

  useEffect(() => {
    if (id) {
      setSelectedProjectId(Number(id));
    }
  }, [id]);

  // Only the Admin can create a project (Project BFD 2.8).
  const canCreate = Boolean(user?.access?.can_manage_organization);

  const loadData = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const statusParam = viewMode === 'kanban' ? undefined : (statusFilter !== 'all' ? statusFilter : undefined);
      const [projectsData, employeesData] = await Promise.all([
        fetchProjects({
          status: statusParam,
          project_manager_id: pmFilter !== 'all' ? Number(pmFilter) : undefined,
          start_date: startDateFilter || undefined,
          end_date: endDateFilter || undefined,
          search: search || undefined,
        }),
        fetchAssignableEmployees(),
      ]);
      setProjects(projectsData);
      setEmployees(employeesData);
    } catch (err: any) {
      console.error('Failed to load projects:', err);
      setError('Could not load projects. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  // Skip the second run React StrictMode (local dev) makes with the same filters, which only doubled the requests.
  const lastLoad = useRef<{ key: string; at: number } | null>(null);
  useEffect(() => {
    const key = [statusFilter, pmFilter, startDateFilter, endDateFilter, viewMode].join("|");
    const now = Date.now();
    if (lastLoad.current?.key === key && now - lastLoad.current.at < 1000) return;
    lastLoad.current = { key, at: now };
    loadData();
  }, [statusFilter, pmFilter, startDateFilter, endDateFilter, viewMode]);

  const { socket } = useSocket();

  useEffect(() => {
    if (!socket) return;
    const handleProjectStatusChanged = (payload: any) => {
      if (payload?.projectId && payload?.status) {
        setProjects((prev) =>
          prev.map((p) =>
            p.project_id === payload.projectId
              ? {
                  ...p,
                  project_status: payload.status,
                  status_change_reason: payload.reason || p.status_change_reason,
                }
              : p
          )
        );
      } else {
        loadData().catch(console.error);
      }
    };

    socket.on('project:status_changed', handleProjectStatusChanged);
    return () => {
      socket.off('project:status_changed', handleProjectStatusChanged);
    };
  }, [socket]);

  // Client-side quick filter on search for snappy UX
  const filteredProjects = useMemo(() => {
    if (!search.trim()) return projects;
    const q = search.toLowerCase().trim();
    return projects.filter(
      (p) =>
        p.project_name.toLowerCase().includes(q) ||
        p.project_no.toLowerCase().includes(q) ||
        (p.project_key ?? '').toLowerCase().includes(q) ||
        (p.client_name && p.client_name.toLowerCase().includes(q)) ||
        p.project_manager_name.toLowerCase().includes(q)
    );
  }, [projects, search]);

  const stats = useMemo(() => {
    const total = projects.length;
    const inProgress = projects.filter((p) => p.project_status === 'in_progress').length;
    const delivered = projects.filter((p) => p.project_status === 'delivered').length;
    const onHold = projects.filter((p) => p.project_status === 'on_hold').length;
    return { total, inProgress, delivered, onHold };
  }, [projects]);

  const handleCreateProject = async (payload: CreateProjectPayload): Promise<ProjectItem> => {
    const newProject = await createProject(payload);
    // Add immediately to projects state so the project card appears right away
    setProjects((prev) => [newProject, ...prev.filter((p) => p.project_id !== newProject.project_id)]);
    loadData().catch(console.error);
    return newProject;
  };

  const handleUpdateStatus = async (
    projectId: number,
    newStatus: ProjectStatus,
    reason?: string
  ) => {
    const updated = await updateProjectStatus(projectId, newStatus, reason);
    setProjects((prev) =>
      prev.map((p) => (p.project_id === projectId ? updated : p))
    );
    if (selectedProject?.project_id === projectId) {
      setSelectedProject(updated);
    }
  };

  const hasActiveFilters =
    statusFilter !== 'all' ||
    pmFilter !== 'all' ||
    Boolean(startDateFilter) ||
    Boolean(endDateFilter) ||
    Boolean(search);

  const handleClearFilters = () => {
    setStatusFilter('all');
    setPmFilter('all');
    setStartDateFilter('');
    setEndDateFilter('');
    setSearch('');
  };

  return (
    <div className="space-y-3.5 w-full min-w-0 max-w-full">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <nav aria-label="Breadcrumb" className="mb-1 flex items-center gap-1.5 text-[12px] text-[#5E6C84]">
            <span>Workspace</span>
            <span aria-hidden>/</span>
            <span>Projects</span>
          </nav>
          <h1 className="text-[24px] font-medium leading-8 text-[#172B4D]">Projects</h1>
        </div>

        {canCreate && currentTab === 'projects' && (
          <button
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 self-start rounded-[3px] bg-[color:var(--ac-main,#0052CC)] px-3 text-[14px] font-medium text-white transition hover:bg-[color:var(--ac-hover,#0065FF)] active:bg-[color:var(--ac-dark,#0747A6)]"
          >
            <Plus className="h-4 w-4" strokeWidth={2.5} />
            Create project
          </button>
        )}
      </div>

      {/* Projects / Dashboard tabs */}
      <div role="tablist" className="flex gap-1 border-b border-[#DFE1E6]">
        {([['projects', 'Projects', FolderKanban], ['dashboard', 'Dashboard', BarChart3]] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`tab-${key}-btn`}
            aria-selected={currentTab === key}
            onClick={() => setTab(key)}
            className={`-mb-px inline-flex cursor-pointer items-center gap-1.5 border-b-2 px-3 py-2 text-[14px] font-medium transition ${
              currentTab === key
                ? 'border-[color:var(--ac-main,#0052CC)] text-[color:var(--ac-main,#0052CC)]'
                : 'border-transparent text-[#42526E] hover:text-[#172B4D]'
            }`}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {currentTab === 'dashboard' ? (
        <ProjectDashboardTab />
      ) : (
        <>

      {/* Slim summary, instead of big cards */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[14px] text-[#42526E]">
        {[
          { label: 'Projects', value: stats.total, dot: 'bg-[#42526E]' },
          { label: 'In progress', value: stats.inProgress, dot: 'bg-[color:var(--ac-main,#0052CC)]' },
          { label: 'Delivered', value: stats.delivered, dot: 'bg-[#36B37E]' },
          { label: 'On hold', value: stats.onHold, dot: 'bg-[#FF8B00]' },
        ].map((k) => (
          <span key={k.label} className="inline-flex items-center gap-1.5">
            <span aria-hidden className={`h-2 w-2 rounded-full ${k.dot}`} />
            <b className="font-semibold text-[#172B4D]">{k.value}</b> {k.label}
          </span>
        ))}
      </div>

      {/* Filter and View Mode Switcher */}
      <ProjectFilterBar
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        search={search}
        onSearchChange={setSearch}
        status={statusFilter}
        onStatusChange={setStatusFilter}
        projectManagerId={pmFilter}
        onProjectManagerChange={setPmFilter}
        startDate={startDateFilter}
        onStartDateChange={setStartDateFilter}
        endDate={endDateFilter}
        onEndDateChange={setEndDateFilter}
        onClearFilters={handleClearFilters}
        hasActiveFilters={hasActiveFilters}
        managers={employees}
      />

      {/* Main Content Area */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 animate-pulse">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="bg-white rounded-2xl h-52 border border-slate-200 p-5 space-y-4">
              <div className="h-4 bg-slate-200 rounded w-1/3" />
              <div className="h-6 bg-slate-200 rounded w-2/3" />
              <div className="h-4 bg-slate-100 rounded w-full" />
              <div className="h-2 bg-slate-100 rounded w-full mt-6" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="p-8 text-center bg-white rounded-2xl border border-rose-200">
          <AlertCircle className="w-8 h-8 text-rose-500 mx-auto mb-2" />
          <h3 className="text-sm font-bold text-slate-900 mb-1">Failed to load projects</h3>
          <p className="text-xs text-slate-500 mb-4">{error}</p>
          <button
            onClick={loadData}
            className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-xl"
          >
            Retry
          </button>
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center max-w-md mx-auto shadow-xs">
          <div className="w-14 h-14 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <FolderKanban className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-slate-900 mb-1">No Projects Found</h3>
          <p className="text-xs text-slate-500 mb-6">
            {hasActiveFilters
              ? 'No projects matched the selected filters. Try adjusting or clearing your filters.'
              : 'There are no projects assigned or created yet. Start by creating your first project.'}
          </p>
          {hasActiveFilters ? (
            <button
              onClick={handleClearFilters}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition"
            >
              Clear All Filters
            </button>
          ) : canCreate ? (
            <button
              onClick={() => setIsCreateOpen(true)}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl shadow-md shadow-blue-500/20 transition"
            >
              Create Project
            </button>
          ) : null}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredProjects.map((project) => (
            <ProjectCard
              key={project.project_id}
              project={project}
              onClick={(p) => setSelectedProjectId(p.project_id)}
              onStatusChange={(p, s) => handleUpdateStatus(p.project_id, s)}
            />
          ))}
        </div>
      ) : viewMode === 'list' ? (
        <ProjectTableView
          projects={filteredProjects}
          onSelectProject={(p) => setSelectedProjectId(p.project_id)}
        />
      ) : (
        <ProjectKanbanView
          projects={filteredProjects}
          onSelectProject={(p) => setSelectedProjectId(p.project_id)}
          onStatusChange={handleUpdateStatus}
          activeStatus={statusFilter}
        />
      )}

        </>
      )}

      {/* Create Project Modal */}
      <CreateProjectModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSubmit={handleCreateProject}
        employees={employees}
      />

      {/* Right Side Project View Drawer (Matching image & attendance regularization) */}
      <ProjectDetailsDrawer
        projectId={selectedProjectId}
        isOpen={selectedProjectId !== null}
        initialTaskId={linkedTaskId}
        initialBugId={linkedBugId}
        onClose={() => {
          setSelectedProjectId(null);
          if (window.location.pathname.startsWith('/projects/')) {
            navigate('/projects');
          }
        }}
        onProjectUpdated={loadData}
      />
    </div>
  );
};
