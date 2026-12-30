import React, { useEffect, useState, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/features/auth/context/AuthContext';
import { useMessenger } from '@/features/messenger/MessengerContext';
import { Logo } from '@/shared/ui/Logo';
import { Avatar } from '@/shared/ui/Avatar';
import { useIsMyBirthday } from '@/features/attendance/hooks/use-birthdays';
import {
  Cake,
  ChevronDown,
  Clock,
  Calendar,
  CheckSquare,
  Timer,
  FolderKanban,
  Banknote,
  CalendarOff,
  Receipt,
  AlertCircle,
  Laptop,
  ShieldCheck,
  BookOpen,
  LayoutDashboard,
  Search,
  X,
  LifeBuoy,
  MessageCircle,
  Briefcase,
  Award,
  Star,
  type LucideIcon,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { fetchSavedFilters } from '@/features/tasks/api/issue-search.api';
import { serializeIssueSearchParams } from '@/features/tasks/utils/issue-search-params';
import { useSalesRights } from '@/features/sales/hooks/useSalesRights';
import { useCampaignAccess } from '@/features/sales/hooks/useCampaignAccess';
import { useFollowUpCounters } from '@/features/sales/hooks/useFollowUpCounters';
import { useAssignedCandidatesCountQuery } from '@/features/recruitment/hooks/use-recruitment';
import { buildAdminNav, exact, navEntry as entry, salesIcon, starts, type NavEntry } from './admin-nav';

export interface SidebarProps {
  isCollapsed?: boolean;
  isMobile?: boolean;
  onCloseMobile?: () => void;
}

interface NavGroup {
  label: string;
  entries: NavEntry[];
}

export const Sidebar: React.FC<SidebarProps> = ({ isCollapsed = false, isMobile = false, onCloseMobile }) => {
  const { user } = useAuth();
  const myBirthday = useIsMyBirthday();
  const { totalUnread: messengerUnread } = useMessenger();
  const location = useLocation();
  const { canAccessSales, isAdmin, canImport, canExport } = useSalesRights();
  const { canOpen: canOpenCampaigns } = useCampaignAccess();
  const { totalDueCount } = useFollowUpCounters();
  // An employee who is not an Admin sees Recruitment only when the Admin assigned candidates to them
  const isOrgAdminUser = Boolean(user?.access?.can_manage_organization);
  const { data: assignedCandidates = 0 } = useAssignedCandidatesCountQuery(Boolean(user) && !isOrgAdminUser);
  /** Sub-menus the person opened or closed by hand; the rest follow the current page. */
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState('');
  /** Tab picked by hand; null means follow the current page. */
  const [tabChoice, setTabChoice] = useState<'common' | 'admin' | null>(null);
  /** The tab that was showing on the page before this one. */
  const lastTab = useRef<'common' | 'admin'>('common');
  useEffect(() => {
    setTabChoice(null);
  }, [location.pathname]);

  if (!user) return null;

  const compact = isCollapsed && !isMobile;
  const searching = query.trim().length > 0;
  const needle = query.trim().toLowerCase();
  const isOrgAdmin = Boolean(user.access?.can_manage_organization);
  const showAdmin = isOrgAdmin || isAdmin || Boolean(user.access?.can_manage_companies);
  const followUpBadge = totalDueCount > 0 ? totalDueCount : undefined;

  /** The same hub, but only the person's own side of it, when an admin is also looking at the admin side. */
  const own = (base: NavEntry['isActive'], adminSide: NavEntry['isActive']): NavEntry['isActive'] =>
    isOrgAdmin ? (p, q) => base(p, q) && !adminSide(p, q) : base;

  const { salesLinks, entries: adminEntries, side } = buildAdminNav({ isOrgAdmin, canAccessSales, isAdmin, canImport, canExport, followUps: followUpBadge });

  const work: NavEntry[] = [
    entry('Dashboard', '/dashboard', LayoutDashboard, exact('/dashboard'), 'dashboard'),
    entry('Tasks', '/my-tasks', CheckSquare, own(starts('/my-tasks', '/tasks'), side.taskAdmin), 'my-tasks'),
    entry('Issues', '/issues', Search, starts('/issues'), 'issues'),
    entry('Projects', '/projects', FolderKanban, starts('/projects')),
    entry('Timesheet', '/timesheet', Timer, starts('/timesheet'), 'timesheet'),
    entry('Calendar', '/calendar', Calendar, starts('/calendar')),
    entry('Messenger', '/messenger', MessageCircle, starts('/messenger'), 'messenger', messengerUnread > 0 ? messengerUnread : undefined),
  ];
  const personal: NavEntry[] = [
    entry('Attendance', '/attendance', Clock, starts('/attendance')),
    entry('Leaves', '/leave', CalendarOff, own(starts('/leave'), side.leaveAdmin), 'leave'),
    entry('Performance', '/performance', Award, starts('/performance'), 'performance'),
    entry('Expenses', '/expense', Receipt, own(starts('/expense', '/expenses'), side.expenseAdmin)),
    entry('My Salary Slips', '/my-salary-slips', Banknote, starts('/my-salary-slips'), 'my-salary-slips'),
  ];
  const company: NavEntry[] = [
    entry('Knowledge Base', '/knowledge-base', BookOpen, (p) => p.startsWith('/knowledge-base') && p !== '/knowledge-base/new'),
    entry('Complaints', '/complaints', AlertCircle, own(starts('/complaints', '/complaint'), side.complaintAdmin)),
    entry('Licenses', '/licenses', Laptop, starts('/licenses', '/my-software')),
    ...(!isOrgAdmin && assignedCandidates > 0
      ? [entry('My Candidates', '/recruitment', Briefcase, starts('/recruitment'), 'my-candidates', assignedCandidates)]
      : []),
    entry('Support', '/support', LifeBuoy, starts('/support')),
  ];

  const { data: savedFilters = [] } = useQuery({
    queryKey: ['saved-filters'],
    queryFn: fetchSavedFilters,
    staleTime: 60_000,
  });
  const starredFilters = savedFilters.filter((f) => f.is_starred);

  const groups: NavGroup[] = [
    { label: 'Work', entries: work },
    { label: 'My HR', entries: personal },
    { label: 'Company', entries: company },
  ];
  if (starredFilters.length > 0) {
    groups.push({
      label: 'Starred filters',
      entries: starredFilters.slice(0, 6).map((sf) => {
        const sp = serializeIssueSearchParams(sf.criteria);
        sp.set('filter_id', String(sf.filter_id));
        const target = `/issues?${sp.toString()}`;
        return entry(
          sf.name,
          target,
          Star,
          (path, search) => path === '/issues' && new URLSearchParams(search).get('filter_id') === String(sf.filter_id),
          `saved-filter-${sf.filter_id}`,
        );
      }),
    });
  }

  // Sales people see the sales screens as their own group; admins get them inside Admin
  if (canAccessSales && !showAdmin) {
    groups.push({
      label: 'Sales',
      entries: salesLinks.map((c) => entry(c.name, c.path, salesIcon(c.idKey), c.isActive, c.idKey, c.badge)),
    });
  }

  // A project manager who runs campaigns gets only the campaign pages of Sales
  if (canOpenCampaigns && !canAccessSales) {
    groups.push({
      label: 'Sales',
      entries: [
        entry('Campaign Management', '/sales/campaigns', salesIcon('sales-campaigns'), starts('/sales/campaigns'), 'sales-campaigns'),
        entry('Document Catalogue', '/sales/documents', salesIcon('sales-documents'), starts('/sales/documents'), 'sales-documents'),
      ],
    });
  }

  if (showAdmin) {
    groups.push({ label: 'Admin', entries: adminEntries });
  }

  const adminGroup = groups.find((g) => g.label === 'Admin');
  const baseGroups = groups.filter((g) => g.label !== 'Admin');
  const hasTabs = Boolean(adminGroup) && !compact;
  const adminActive = adminGroup?.entries.some((e) => e.isActive(location.pathname, location.search)) ?? false;
  const commonActive = baseGroups.some((g) => g.entries.some((e) => e.isActive(location.pathname, location.search)));
  // A page that lives in both tabs (Projects) stays in the tab the person clicked it from.
  const followPage: 'common' | 'admin' =
    lastTab.current === 'common' && commonActive ? 'common' : lastTab.current === 'admin' && adminActive ? 'admin' : adminActive ? 'admin' : 'common';
  const tab: 'common' | 'admin' = hasTabs ? (tabChoice ?? followPage) : 'common';
  lastTab.current = tab;
  /** One group per tab; the search and the narrow sidebar look through everything. */
  const shownGroups = hasTabs && !searching ? groups.filter((g) => (g.label === 'Admin') === (tab === 'admin')) : groups;

  const rowBase = `group relative flex items-center rounded-[3px] text-[14px] transition-colors duration-150 ${compact ? 'h-10 justify-center' : 'h-9 gap-3 px-3'}`;
  const rowOn = 'bg-[color:var(--ac-50,#DEEBFF)] font-medium text-[color:var(--ac-main,#0052CC)]';
  const rowOff = 'font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.06)] hover:text-[#172B4D]';

  const iconTile = (Icon: LucideIcon, active: boolean) => (
    <>
      {active && <span className="absolute inset-y-2 -left-2 w-1 rounded-r-[2px] bg-[color:var(--ac-main,#0052CC)]" aria-hidden="true" />}
      <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? '' : 'text-[#5E6C84] group-hover:text-[#172B4D]'}`} />
    </>
  );

  const badge = (value: number, floating?: boolean) => (
    <span
      className={`flex items-center justify-center rounded-full bg-[#DE350B] font-bold text-white ${
        floating ? 'absolute right-1 top-1 h-4 min-w-4 px-1 text-[10px]' : 'h-5 min-w-5 px-1.5 text-[11px]'
      }`}
    >
      {value > 99 ? '99+' : value}
    </span>
  );

  /** What the search keeps: an entry whose name fits, or whose sub-pages fit. */
  const visibleGroups = shownGroups
    .map((g) => ({
      ...g,
      entries: g.entries
        .map((e) => {
          if (!searching) return e;
          if (e.name.toLowerCase().includes(needle)) return e;
          const kids = e.children?.filter((c) => c.name.toLowerCase().includes(needle));
          return kids && kids.length > 0 ? { ...e, children: kids } : null;
        })
        .filter((e): e is NavEntry => e !== null),
    }))
    .filter((g) => g.entries.length > 0);

  const linkId = (key: string) => `${isMobile ? 'mobile-nav-' : 'nav-'}${key}`;

  const renderEntry = (item: NavEntry) => {
    const active = item.isActive(location.pathname, location.search);

    // In the narrow sidebar a sub-menu is just its icon; it opens the first page
    if (!item.children || compact) {
      return (
        <li key={item.idKey}>
          <Link
            to={item.path}
            id={linkId(item.idKey)}
            onClick={isMobile ? onCloseMobile : undefined}
            title={item.name}
            aria-current={active ? 'page' : undefined}
            className={`${rowBase} ${active ? rowOn : rowOff}`}
          >
            {iconTile(item.icon, active)}
            {!compact && <span className="flex-1 truncate">{item.name}</span>}
            {item.badge !== undefined && badge(item.badge, compact)}
          </Link>
        </li>
      );
    }

    const open = searching || (toggled[item.idKey] ?? active);
    const childBadge = item.children.reduce((n, c) => n + (c.badge ?? 0), 0);
    return (
      <li key={item.idKey}>
        <button
          type="button"
          id={linkId(item.idKey)}
          onClick={() => setToggled((t) => ({ ...t, [item.idKey]: !open }))}
          aria-expanded={open}
          className={`${rowBase} w-full ${active && !open ? rowOn : rowOff}`}
        >
          {iconTile(item.icon, active)}
          <span className="flex-1 truncate text-left">{item.name}</span>
          {!open && childBadge > 0 && badge(childBadge)}
          <ChevronDown className={`h-4 w-4 shrink-0 text-[#5E6C84] transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
        </button>
        {open && (
          <ul className="ml-[21px] mt-0.5 space-y-0.5 border-l border-[#DFE1E6] pl-2">
            {item.children.map((c) => {
              const childActive = c.isActive(location.pathname, location.search);
              return (
                <li key={c.idKey}>
                  <Link
                    to={c.path}
                    id={linkId(c.idKey)}
                    onClick={isMobile ? onCloseMobile : undefined}
                    aria-current={childActive ? 'page' : undefined}
                    className={`flex h-8 items-center gap-2 rounded-[3px] px-2.5 text-[14px] transition-colors ${
                      childActive ? rowOn : rowOff
                    }`}
                  >
                    <span className="flex-1 truncate">{c.name}</span>
                    {c.badge !== undefined && badge(c.badge)}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div className="flex h-full flex-col bg-white">
      {/* Brand: in the drawer only, the top bar shows it otherwise */}
      {isMobile && (
        <div className="flex h-14 shrink-0 items-center border-b border-[#DFE1E6] px-4">
          <Link to="/dashboard" onClick={onCloseMobile} className="flex min-w-0 items-center gap-2" aria-label="Vernoxy Pulse home">
            <Logo size={28} />
            <span className="truncate text-[16px] font-bold tracking-tight text-[#172B4D]">Vernoxy Pulse</span>
          </Link>
        </div>
      )}

      {/* Tabs: everyday pages vs. admin tools */}
      {hasTabs && (
        <div className="shrink-0 px-3 pr-5 pt-4">
          <div role="tablist" aria-label="Menu sections" className="grid grid-cols-2 rounded-[3px] bg-[#EBECF0] p-0.5">
            {([['common', 'Menu', LayoutDashboard], ['admin', 'Admin', ShieldCheck]] as const).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                role="tab"
                id={linkId(`tab-${key}`)}
                aria-selected={tab === key}
                onClick={() => {
                  setTabChoice(key);
                }}
                className={`flex h-8 items-center justify-center cursor-pointer gap-1.5 rounded-[3px] text-[14px] font-medium transition-colors ${
                  tab === key && !searching ? 'bg-white text-[color:var(--ac-main,#0052CC)] shadow-sm' : 'text-[#42526E] hover:text-[#172B4D]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Search: 20+ pages are quicker to find by name */}
      {!compact && (
        <div className={`shrink-0 px-3 pr-5 ${hasTabs ? 'pt-2' : 'pt-4'}`}>
          <label className="relative block">
            <span className="sr-only">Search menu</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
              placeholder="Search menu"
              className="h-9 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] pl-9 pr-8 text-[14px] text-[#172B4D] placeholder:text-[#7A869A] focus:border-[color:var(--ac-400,#4C9AFF)] focus:bg-white focus:outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            {searching && (
              <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-slate-400 hover:bg-slate-200 hover:text-slate-700">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </label>
        </div>
      )}

      {/* Navigation */}
      <div
        className={`min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-2 py-4 [scrollbar-width:thin]`}
      >
        {visibleGroups.map((group, i) => {
          return (
            <nav key={group.label} aria-label={group.label}>
              {compact ? (
                i > 0 && <div className="mx-auto mb-4 h-px w-8 bg-[#DFE1E6]" aria-hidden />
              ) : (
                <p className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-[0.04em] text-[#5E6C84]">{group.label}</p>
              )}
              <ul className="space-y-0.5">{group.entries.map(renderEntry)}</ul>
            </nav>
          );
        })}
        {searching && visibleGroups.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-slate-400">Nothing matches "{query}"</p>}
      </div>

      {/* Signed-in person: the top bar shows them on a big screen, except on their birthday */}
      <div className={`shrink-0 border-t border-slate-100 ${isMobile || myBirthday ? '' : 'hidden'} ${compact ? 'p-2' : 'p-3'}`}>
        {compact ? (
          <div className="flex flex-col items-center gap-2">
            <div className={myBirthday ? 'relative rounded-full bg-gradient-to-br from-violet-500 via-fuchsia-500 to-orange-400 p-[2px]' : 'relative'}>
              <Avatar name={user.name} src={user.profile_picture_url} size={36} />
              {myBirthday && (
                <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-white text-fuchsia-600 shadow ring-1 ring-fuchsia-200">
                  <Cake className="h-2.5 w-2.5" />
                </span>
              )}
            </div>
          </div>
        ) : (
          <div
            className={
              myBirthday
                ? 'hol-shine relative flex items-center gap-3 overflow-hidden rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-500 to-orange-400 p-2.5 text-white shadow-md shadow-fuchsia-500/25'
                : 'flex items-center gap-3 rounded-xl bg-slate-50 p-2.5 ring-1 ring-slate-100'
            }
          >
            <div className={myBirthday ? 'relative shrink-0 rounded-full bg-white/90 p-[2px]' : 'shrink-0'}>
              <Avatar name={user.name} src={user.profile_picture_url} size={36} />
            </div>
            <div className="min-w-0">
              <p className={`truncate text-[13px] font-semibold leading-tight ${myBirthday ? 'text-white' : 'text-slate-900'}`}>{user.name}</p>
              {myBirthday ? (
                <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] font-semibold text-white/95">
                  <Cake className="h-3 w-3 shrink-0" /> Happy Birthday!
                </p>
              ) : (
                <p className="mt-0.5 truncate text-[11px] text-slate-500">{user.role?.role_name || 'Employee'}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
