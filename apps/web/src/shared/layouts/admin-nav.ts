import {
  Users,
  Settings,
  Building2,
  Clock,
  CalendarClock,
  Megaphone,
  CheckSquare,
  FolderKanban,
  Banknote,
  CalendarOff,
  Receipt,
  AlertCircle,
  History,
  ShieldCheck,
  Handshake,
  BookMarked,
  LayoutDashboard,
  BarChart3,
  Briefcase,
  BadgeCheck,
  FilePlus,
  Files,
  type LucideIcon,
} from 'lucide-react';

export interface NavChild {
  name: string;
  path: string;
  idKey: string;
  badge?: number;
  isActive: (pathname: string, search: string) => boolean;
}

export interface NavEntry {
  name: string;
  /** Where the entry goes; for an entry with children, the first child's path. */
  path: string;
  icon: LucideIcon;
  /** Keeps the element ids that already exist (nav-<idKey>). */
  idKey: string;
  badge?: number;
  isActive: (pathname: string, search: string) => boolean;
  children?: NavChild[];
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
export const starts = (...prefixes: string[]) => (pathname: string) => prefixes.some((p) => pathname.startsWith(p));
export const exact = (...paths: string[]) => (pathname: string) => paths.includes(pathname);

export const navEntry = (name: string, path: string, icon: LucideIcon, isActive: NavEntry['isActive'], idKey = slug(name), badge?: number): NavEntry => ({ name, path, icon, idKey, badge, isActive });
const child = (name: string, path: string, isActive: NavChild['isActive'], idKey = slug(name), badge?: number): NavChild => ({ name, path, isActive, idKey, badge });
const parent = (name: string, icon: LucideIcon, idKey: string, children: NavChild[]): NavEntry => ({
  name,
  path: children[0].path,
  icon,
  idKey,
  children,
  isActive: (p, q) => children.some((c) => c.isActive(p, q)),
});

// Admin pages that open inside a shared hub page, told apart by ?tab=
const tabParam = (q: string) => new URLSearchParams(q).get('tab') ?? '';
const leaveAdmin = (p: string, q: string) => p === '/leave' && tabParam(q) === 'requests';
const expenseAdmin = (p: string, q: string) => p.startsWith('/expense') && ['claims', 'reports'].includes(tabParam(q));
const complaintAdmin = (p: string, q: string) => p.startsWith('/complaints') && ['manage', 'reports'].includes(tabParam(q));
const taskAdmin = (p: string, q: string) => p.startsWith('/my-tasks') && tabParam(q) === 'management';
const side = { leaveAdmin, expenseAdmin, complaintAdmin, taskAdmin };

export interface AdminNavRights {
  isOrgAdmin: boolean;
  canAccessSales: boolean;
  /** Admin of the sales screens. */
  isAdmin: boolean;
  canImport: boolean;
  canExport: boolean;
  followUps?: number;
}

/** The admin and sales pages a person may open. The left menu and the Admin menu of the top bar both read it. */
export function buildAdminNav({ isOrgAdmin, canAccessSales, isAdmin, canImport, canExport, followUps }: AdminNavRights) {
  // The sales screens, in the order the Sales team uses them
  const salesChildren: NavChild[] = [
    child('Dashboard', '/sales/dashboard', starts('/sales/dashboard'), 'sales-dashboard'),
    child('Company Database', '/sales/companies', starts('/sales/companies'), 'sales-companies'),
    child('Lead Pipeline', '/sales/leads', starts('/sales/leads'), 'sales-leads'),
    child('Follow-ups', '/sales/follow-ups', starts('/sales/follow-ups'), 'sales-follow-ups', followUps),
    child('Campaign Management', '/sales/campaigns', starts('/sales/campaigns'), 'sales-campaigns'),
    child('Document Catalogue', '/sales/documents', starts('/sales/documents'), 'sales-documents'),
    child('Clients', '/sales/clients', starts('/sales/clients'), 'sales-clients'),
    child('Quotation Master', '/sales/quotation-master', starts('/sales/quotation-master'), 'sales-quotation-master'),
    child('Reports', '/sales/reports', starts('/sales/reports'), 'sales-reports'),
  ];
  const salesExtras: NavChild[] = [
    ...(canImport || canExport || isAdmin ? [child('Import & Export', '/sales/history', starts('/sales/history', '/sales/import'), 'sales-history')] : []),
    ...(isAdmin ? [child('Permissions', '/sales/rights', starts('/sales/rights'), 'sales-permissions')] : []),
  ];

  const salesLinks = [...salesChildren, ...salesExtras];

  const admin: NavEntry[] = [];
  if (isOrgAdmin) {
    admin.push(
      parent('People', Users, 'people', [
        child('All Employees', '/admin/employees', starts('/admin/employees'), 'employees'),
        child('Department', '/departments', starts('/departments', '/admin/departments'), 'departments'),
        child('Recruitment', '/recruitment', starts('/recruitment', '/admin/recruitment'), 'recruitment'),
      ]),
      parent('Time & Leave', CalendarClock, 'time-leave', [
        child('Attendance Management', '/admin/attendance-settings', starts('/admin/attendance-settings'), 'attendance-management'),
        child('Leave Management', '/admin/leave', (p, q) => p.startsWith('/admin/leave') || leaveAdmin(p, q), 'leave-management'),
      ]),
      parent('Work', FolderKanban, 'work', [
        child('Task Management', '/admin/tasks', (p, q) => p.startsWith('/admin/tasks') || taskAdmin(p, q), 'task-management'),
        child('Project Management', '/projects', starts('/projects'), 'projects'),
      ]),
    );
  }
  if (canAccessSales) admin.push(parent('Sales', Handshake, 'sales', salesLinks));
  if (isOrgAdmin) {
    admin.push(
      parent('Finance', Banknote, 'finance', [
        child('Expense Management', '/admin/expense', (p, q) => p.startsWith('/admin/expense') || expenseAdmin(p, q), 'expense-management'),
        child('Salary & Payroll', '/admin/payroll', starts('/admin/payroll'), 'payroll'),
      ]),
      navEntry('Complaint Management', '/admin/complaints', AlertCircle, (p, q) => p.startsWith('/admin/complaint') || complaintAdmin(p, q), 'complaint-management'),
      navEntry('Template Master', '/admin/templates', BookMarked, starts('/admin/templates'), 'template-master'),
      navEntry('Settings', '/admin/settings/employment-types', Settings, (p) => p.startsWith('/admin/settings'), 'settings'),
    );
  }
  return { salesLinks, entries: admin, side };
}

/** Icons for the pages inside a sub-menu; falls back to the sub-menu's own icon. */
export function childIcon(idKey: string, fallback: LucideIcon): LucideIcon {
  const map: Record<string, LucideIcon> = {
    employees: Users,
    departments: Building2,
    recruitment: Briefcase,
    'attendance-management': Clock,
    'leave-management': CalendarOff,
    'task-management': CheckSquare,
    projects: FolderKanban,
    'kb-add-category': BookMarked,
    'kb-create-article': FilePlus,
    'expense-management': Receipt,
    payroll: Banknote,
  };
  return map[idKey] ?? (idKey.startsWith('sales-') ? salesIcon(idKey) : fallback);
}

/** Icons for the sales entries when they are shown as a plain list. */
export function salesIcon(idKey: string): LucideIcon {
  switch (idKey) {
    case 'sales-dashboard':
      return LayoutDashboard;
    case 'sales-companies':
      return Building2;
    case 'sales-leads':
      return Handshake;
    case 'sales-follow-ups':
      return CalendarClock;
    case 'sales-documents':
      return Files;
    case 'sales-campaigns':
      return Megaphone;
    case 'sales-reports':
      return BarChart3;
    case 'sales-clients':
      return BadgeCheck;
    case 'sales-permissions':
      return ShieldCheck;
    case 'sales-history':
      return History;
    default:
      return Briefcase;
  }
}
