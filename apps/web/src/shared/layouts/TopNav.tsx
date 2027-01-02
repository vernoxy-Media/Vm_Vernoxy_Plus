import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Calendar, ChevronDown, CircleHelp, Grip, Plus, Search, Settings, ShieldCheck, Star, type LucideIcon } from 'lucide-react';
import { AssistantLogo } from '@/features/assistant/AssistantLogo';
import { setAssistantOpen, useAssistant } from '@/features/assistant/assistant-store';
import { useAuth } from '@/features/auth/context/AuthContext';
import { NotificationBell } from '@/features/notifications/components/NotificationBell';
import { fetchProjects } from '@/features/projects/api/projects.api';
import { useSalesRights } from '@/features/sales/hooks/useSalesRights';
import { fetchSavedFilters } from '@/features/tasks/api/issue-search.api';
import { TimerChip } from '@/features/tasks/components/TimerChip';
import { serializeIssueSearchParams } from '@/features/tasks/utils/issue-search-params';
import { ThemeMenu } from '@/shared/theme/ThemeMenu';
import { LoadingText } from '@/shared/ui/Loader';
import { Logo } from '@/shared/ui/Logo';
import { UserMenu } from './UserMenu';
import { buildAdminNav } from './admin-nav';

// Loaded when an admin opens the menu, so nobody else downloads it
const AdminMenuPanel = lazy(() => import('./AdminMenuPanel').then((m) => ({ default: m.AdminMenuPanel })));

const ICON_BUTTON =
  'flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#42526E] transition-colors hover:bg-[#EBECF0] hover:text-[#172B4D] focus-visible:outline-2 focus-visible:outline-[#4C9AFF]';
const ROW = 'flex w-full items-center gap-2.5 px-4 py-2 text-left text-[14px] text-[#172B4D] hover:bg-[#F4F5F7] focus-visible:bg-[#F4F5F7] focus-visible:outline-none';

/** On a phone a running timer takes the place of the logo (home is in the menu too). */
/** In a window under 1536px the running timer needs the place of these two menus; the side menu has the same pages. */
const WIDE_MENU = 'hidden xl:flex group-has-[[data-testid^=timer-chip]]/nav:max-2xl:hidden';
const ROOM_FOR_TIMER = 'group-has-[[data-testid^=timer-chip]]/nav:max-[430px]:hidden';

interface MenuLink {
  label: string;
  to: string;
}

const Heading: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="px-4 pb-1 pt-2 text-[11px] font-bold uppercase tracking-[0.04em] text-[#5E6C84]">{children}</p>
);

const Links: React.FC<{ links: MenuLink[] }> = ({ links }) => (
  <>
    {links.map((l) => (
      <Link key={l.to} to={l.to} className={ROW}>
        {l.label}
      </Link>
    ))}
  </>
);

interface NavMenuProps {
  label: string;
  active: boolean;
  className?: string;
  /** Shown instead of the label on screens too narrow for the sections of the bar. */
  icon?: LucideIcon;
  /** A wide menu: under its button on large screens, across the screen on phones and tablets. */
  wide?: boolean;
  children: () => React.ReactNode;
}

/** One entry of the top bar with its menu. The menu closes on Esc, on a click outside and when a page opens. */
const NavMenu: React.FC<NavMenuProps> = ({ label, active, className = '', icon: Icon, wide = false, children }) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { pathname, search } = useLocation();
  useEffect(() => setOpen(false), [pathname, search]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <div ref={box} className={`relative h-full items-center ${className || 'flex'}`}>
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={Icon ? label : undefined}
        title={Icon ? label : undefined}
        onClick={() => setOpen((v) => !v)}
        className={`flex h-8 cursor-pointer items-center gap-1 whitespace-nowrap rounded-[3px] text-[14px] font-medium transition-colors ${Icon ? 'max-lg:w-9 max-lg:justify-center lg:px-2.5' : 'px-2.5'} ${
          open || active ? 'text-[color:var(--ac-main,#0052CC)]' : 'text-[#42526E]'
        } ${open ? 'bg-[color:var(--ac-50,#DEEBFF)]' : 'hover:bg-[#EBECF0]'}`}
      >
        {Icon && <Icon className="h-5 w-5 lg:hidden" />}
        <span className={Icon ? 'max-lg:hidden' : undefined}>{label}</span>
        <ChevronDown className={`h-3.5 w-3.5 opacity-70 ${Icon ? 'max-lg:hidden' : ''}`} />
      </button>
      {active && <span aria-hidden className="absolute inset-x-1 bottom-0 h-[3px] rounded-t-[2px] bg-[color:var(--ac-main,#0052CC)]" />}
      {open && (
        <div
          // A click on the page that is already open changes no address, so it closes the menu here
          onClick={(e) => (e.target as HTMLElement).closest('a') && setOpen(false)}
          className={`z-50 mt-1 max-h-[calc(100dvh-5rem)] rounded-[3px] bg-white shadow-[0_8px_16px_-4px_rgba(9,30,66,0.25),0_0_1px_rgba(9,30,66,0.31)] ${
            wide
              ? 'fixed inset-x-2 top-14 flex flex-col overflow-hidden lg:absolute lg:inset-x-auto lg:left-1/2 lg:top-full lg:w-[760px] lg:-translate-x-1/2'
              : 'absolute left-0 top-full w-72 overflow-y-auto py-2'
          }`}
        >
          {children()}
        </div>
      )}
    </div>
  );
};

const ProjectsMenu: React.FC = () => {
  const { data, isLoading } = useQuery({ queryKey: ['top-nav', 'projects'], queryFn: () => fetchProjects({}), staleTime: 60_000 });
  return (
    <>
      <Heading>Your projects</Heading>
      {isLoading && <p className="px-4 py-2 text-[14px] text-[#5E6C84]"><LoadingText>Loading projects…</LoadingText></p>}
      {!isLoading && !data?.length && <p className="px-4 py-2 text-[14px] text-[#5E6C84]">No projects yet</p>}
      {data?.slice(0, 5).map((p) => (
        <Link key={p.project_id} to={`/projects/${p.project_id}`} className={ROW}>
          <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px] bg-[#6554C0] text-[12px] font-bold text-white">
            {(p.project_name.trim()[0] || 'P').toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block truncate">{p.project_name}</span>
            <span className="block truncate text-[12px] text-[#5E6C84]">{p.project_key ?? p.project_no}</span>
          </span>
        </Link>
      ))}
      <div className="my-2 border-t border-[#DFE1E6]" />
      <Links links={[{ label: 'View all projects', to: '/projects' }]} />
    </>
  );
};

const FiltersMenu: React.FC = () => {
  // The same query as the sidebar's starred filters
  const { data = [] } = useQuery({ queryKey: ['saved-filters'], queryFn: fetchSavedFilters, staleTime: 60_000 });
  const starred = data.filter((f) => f.is_starred).slice(0, 8);
  return (
    <>
      <Heading>Starred</Heading>
      {starred.length === 0 && <p className="px-4 py-2 text-[14px] text-[#5E6C84]">Star a saved filter to see it here</p>}
      {starred.map((f) => {
        const sp = serializeIssueSearchParams(f.criteria);
        sp.set('filter_id', String(f.filter_id));
        return (
          <Link key={f.filter_id} to={`/issues?${sp.toString()}`} className={ROW}>
            <Star className="h-4 w-4 shrink-0 fill-[#FFAB00] text-[#FFAB00]" />
            <span className="truncate">{f.name}</span>
          </Link>
        );
      })}
      <div className="my-2 border-t border-[#DFE1E6]" />
      <Links links={[{ label: 'View all issues', to: '/issues' }]} />
    </>
  );
};

export interface TopNavProps {
  /** Opens the app menu, or folds it when it already stands on the left. */
  onMenu: () => void;
  /** On a project page Create makes an issue in that project; elsewhere it makes a quick task. */
  inProject: boolean;
}

/** The bar across the top of the app, laid out as Jira does it: menu, logo, sections, Create, search and personal tools. */
export const TopNav: React.FC<TopNavProps> = ({ onMenu, inProject }) => {
  const { user } = useAuth();
  const { canAccessSales, isAdmin, canImport, canExport } = useSalesRights();
  const isOrgAdmin = Boolean(user?.access?.can_manage_organization);
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [query, setQuery] = useState('');
  const { open: assistantOpen } = useAssistant();
  const at = (...prefixes: string[]) => prefixes.some((p) => pathname.startsWith(p));
  const onProjectDashboard = pathname === '/projects' && new URLSearchParams(search).get('tab') === 'dashboard';

  const adminEntries = isOrgAdmin ? buildAdminNav({ isOrgAdmin, canAccessSales, isAdmin, canImport, canExport }).entries : [];
  // Projects is an everyday page too, so it lights up its own section and not Admin
  const onAdminPage = adminEntries.some((e) => (e.children ? e.children.some((c) => c.idKey !== 'projects' && c.isActive(pathname, search)) : e.isActive(pathname, search)));

  const create = () => {
    if (inProject) window.dispatchEvent(new CustomEvent('vernoxy:shortcut-create'));
    else navigate('/my-tasks?create=1');
  };

  return (
    <header className="group/nav sticky top-0 z-30 flex h-14 items-center gap-1 border-b border-[#DFE1E6] bg-white px-2 sm:px-3 print:hidden" data-testid="top-nav">
      <button type="button" id="mobile-menu-button" onClick={onMenu} className={ICON_BUTTON} aria-label="Toggle navigation drawer" title="Menu">
        <Grip className="h-5 w-5" />
      </button>
      <Link to="/dashboard" aria-label="Vernoxy Pulse home" className={`flex shrink-0 items-center gap-2 rounded-[3px] px-1.5 py-1 hover:bg-[#EBECF0] ${ROOM_FOR_TIMER}`}>
        <Logo size={28} />
        <span className="hidden text-[17px] font-bold tracking-tight text-[#172B4D] md:inline lg:hidden xl:inline">Vernoxy Pulse</span>
      </Link>

      <nav aria-label="Main" className="ml-1 hidden h-full items-center gap-0.5 lg:flex">
        <NavMenu label="Your work" active={at('/my-tasks', '/tasks', '/timesheet', '/calendar') && !onAdminPage}>
          {() => <Links links={[{ label: 'My tasks', to: '/my-tasks' }, { label: 'Timesheet', to: '/timesheet' }, { label: 'Calendar', to: '/calendar' }]} />}
        </NavMenu>
        <NavMenu label="Projects" active={at('/projects') && !onProjectDashboard}>{() => <ProjectsMenu />}</NavMenu>
        <NavMenu label="Filters" active={at('/issues')}>{() => <FiltersMenu />}</NavMenu>
        <NavMenu label="Dashboards" active={(at('/dashboard', '/sales/dashboard') && !onAdminPage) || onProjectDashboard} className={WIDE_MENU}>
          {() => (
            <Links
              links={[
                { label: 'Home', to: '/dashboard' },
                { label: 'Projects dashboard', to: '/projects?tab=dashboard' },
                ...(canAccessSales ? [{ label: 'Sales dashboard', to: '/sales/dashboard' }] : []),
              ]}
            />
          )}
        </NavMenu>
        <NavMenu label="Teams" active={at('/attendance', '/leave', '/messenger', '/performance', '/knowledge-base') && !onAdminPage} className={WIDE_MENU}>
          {() => (
            <Links
              links={[
                { label: 'Messenger', to: '/messenger' },
                { label: 'Attendance', to: '/attendance' },
                { label: 'Leaves', to: '/leave' },
                { label: 'Performance', to: '/performance' },
                { label: 'Knowledge Base', to: '/knowledge-base' },
              ]}
            />
          )}
        </NavMenu>
      </nav>

      {isOrgAdmin && user && (
        <NavMenu label="Admin" icon={ShieldCheck} active={onAdminPage} wide>
          {() => (
            <Suspense fallback={<p className="p-4 text-[14px] text-[#5E6C84]"><LoadingText>Loading admin menu…</LoadingText></p>}>
              <AdminMenuPanel user={user} entries={adminEntries} />
            </Suspense>
          )}
        </NavMenu>
      )}

      <button
        type="button"
        id="top-nav-create"
        onClick={create}
        aria-label="Create"
        title={inProject ? 'Create an issue in this project (C)' : 'Create a quick task'}
        className="ml-auto flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-[3px] bg-[color:var(--ac-main,#0052CC)] text-[14px] font-medium text-white transition-colors hover:bg-[color:var(--ac-hover,#0065FF)] max-sm:w-8 sm:px-3 lg:ml-2"
      >
        <Plus className="h-5 w-5 sm:hidden" />
        <span className="hidden sm:inline">Create</span>
      </button>

      <div className="flex min-w-0 items-center gap-0.5 sm:gap-1 lg:ml-auto">
        <div role="search" className="relative mr-1 hidden w-40 min-w-20 shrink md:block xl:w-52">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5E6C84]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
              const q = query.trim();
              navigate(q ? `/issues?q=${encodeURIComponent(q)}` : '/issues?focus=1');
              setQuery('');
            }}
            placeholder="Search"
            aria-label="Search all issues"
            className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-white pl-8 pr-2 text-[14px] text-[#172B4D] placeholder:text-[#7A869A] hover:bg-[#F4F5F7] focus:border-[color:var(--ac-400,#4C9AFF)] focus:bg-white focus:outline-none"
          />
        </div>
        <Link to="/issues?focus=1" aria-label="Find an issue" className={`${ICON_BUTTON} md:hidden group-has-[[data-testid^=timer-chip]]/nav:max-[374px]:hidden`}>
          <Search className="h-5 w-5" />
        </Link>
        <TimerChip />
        <button
          type="button"
          id="top-nav-assistant"
          onClick={() => setAssistantOpen(!assistantOpen)}
          aria-expanded={assistantOpen}
          aria-label="Ask Pulse Assistant"
          title="Ask Pulse Assistant"
          className={ICON_BUTTON}
        >
          <AssistantLogo size={26} />
        </button>
        <span className="hidden sm:block">
          <ThemeMenu className={ICON_BUTTON} />
        </span>
        <NotificationBell />
        <Link to="/calendar" id="desktop-header-calendar-btn" title="Calendar" aria-label="Calendar" className={`${ICON_BUTTON} max-sm:hidden`}>
          <Calendar className="h-[18px] w-[18px]" />
        </Link>
        <Link to="/support" title="Help and support" aria-label="Help" className={`${ICON_BUTTON} max-lg:hidden`}>
          <CircleHelp className="h-5 w-5" />
        </Link>
        <Link
          to={isOrgAdmin ? '/admin/settings/employment-types' : '/settings/notifications'}
          title="Settings"
          aria-label="App settings"
          className={`${ICON_BUTTON} max-lg:hidden`}
        >
          <Settings className="h-5 w-5" />
        </Link>
        <UserMenu compact />
      </div>
    </header>
  );
};
