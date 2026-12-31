import React, { useState } from 'react';
import { roomFor } from '@/shared/utils/ui-scale';
import { Link } from 'react-router-dom';
import { useAuth } from '@/features/auth/context/AuthContext';
import { Sidebar } from './Sidebar';
import { SidebarHandle, useSidebarCollapsed } from './SidebarHandle';
import { TopNav } from './TopNav';
import { X, ShieldAlert } from 'lucide-react';
import { NotificationToaster } from '@/features/notifications/components/NotificationToaster';
import { DesktopNotificationsPrompt } from '@/features/notifications/components/DesktopNotifications';
import { ThemeMenu } from '@/shared/theme/ThemeMenu';
import { BirthdayConfettiBurst, MyBirthdayBanner } from '@/features/attendance/components/MyBirthdayExperience';

export interface AppLayoutProps {
  children: React.ReactNode;
  title?: string;
  headerBackAction?: () => void;
  breadcrumb?: {
    parent: string;
    parentPath?: string;
    current: string;
  };
  fluid?: boolean;
  requireAdmin?: boolean;
  /** A project page: it fills the screen under the top bar and brings its own menu on the left. */
  workspace?: boolean;
}

export const AppLayout: React.FC<AppLayoutProps> = ({
  children,
  fluid = true,
  requireAdmin = false,
  workspace = false,
}) => {
  const { user } = useAuth();
  const [isCollapsed, toggleCollapsed] = useSidebarCollapsed('app');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  if (!user) return null;

  // Access control check for administrative areas
  if (requireAdmin && !user.access?.can_manage_organization) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F5F7FC] px-4 font-sans">
        <div className="max-w-md w-full rounded-[22px] bg-white p-8 shadow-floating-card border border-[#EDF2F7] text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 mb-4">
            <ShieldAlert className="h-7 w-7 stroke-[1.75]" />
          </div>
          <h1 className="text-xl font-bold text-[#1E293B] mb-2">Access Denied</h1>
          <p className="text-sm text-[#64748B] mb-6">
            Organization management requires administrator privileges. Your current role does not have permission to access this area.
          </p>
          <Link
            to="/dashboard"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-[14px] bg-gradient-to-r from-[color:var(--ac-main,#5B4CF8)] to-[color:var(--ac-hover,#6C63FF)] text-sm font-semibold text-white hover:from-[#4E3FE3] hover:to-[#5E55EC] transition-all duration-150 shadow-sm"
          >
            Return to Dashboard
          </Link>
        </div>
      </main>
    );
  }

  const showMenu = () => {
    // On a big screen the app menu already stands on the left, so the button folds it
    if (!workspace && roomFor(1024)) toggleCollapsed();
    else setIsDrawerOpen(true);
  };

  return (
    <div className={`relative min-h-screen font-sans text-[#1E293B] ${workspace ? 'bg-white' : 'dashboard-canvas-bg'}`}>
      <BirthdayConfettiBurst />
      <NotificationToaster />
      <DesktopNotificationsPrompt />
      <TopNav onMenu={showMenu} inProject={workspace} />

      {/* The app menu on the left. A project page brings its own menu, and opens this one as a drawer. */}
      {!workspace && (
        <aside
          aria-label="Desktop Navigation"
          className={`fixed bottom-0 left-0 top-14 z-20 hidden border-r border-[#DFE1E6] bg-white transition-[width] duration-200 lg:block ${isCollapsed ? 'w-16' : 'w-60'}`}
        >
          <Sidebar isCollapsed={isCollapsed} />
          <SidebarHandle collapsed={isCollapsed} onToggle={toggleCollapsed} />
        </aside>
      )}

      {isDrawerOpen && <div className="fixed inset-0 z-40 bg-[rgba(9,30,66,0.54)] animate-in fade-in" onClick={() => setIsDrawerOpen(false)} />}
      <aside
        aria-label="Mobile Navigation"
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] bg-white shadow-2xl transition-[transform,visibility] duration-200 ${isDrawerOpen ? 'translate-x-0' : 'invisible -translate-x-full'}`}
      >
        <div className="absolute right-3 top-2.5 z-10 flex items-center gap-1">
          <span className="sm:hidden">
            <ThemeMenu className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#42526E] hover:bg-[#EBECF0]" />
          </span>
          <button
            type="button"
            onClick={() => setIsDrawerOpen(false)}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#42526E] hover:bg-[#EBECF0]"
            aria-label="Close navigation drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <Sidebar isMobile onCloseMobile={() => setIsDrawerOpen(false)} />
      </aside>

      {workspace ? (
        <main className="h-[calc(100dvh-3.5rem)] min-w-0 overflow-hidden">{children}</main>
      ) : (
        <div className={`min-w-0 transition-[padding] duration-200 ${isCollapsed ? 'lg:pl-16' : 'lg:pl-60'}`}>
          <main className={`w-full min-w-0 overflow-x-clip px-4 pb-8 pt-5 sm:px-6 lg:px-8 lg:pt-6 ${fluid ? 'max-w-full' : 'max-w-7xl'}`}>
            <MyBirthdayBanner />
            {children}
          </main>
        </div>
      )}
    </div>
  );
};
