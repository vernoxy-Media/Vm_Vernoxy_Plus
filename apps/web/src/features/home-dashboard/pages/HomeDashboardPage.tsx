import React from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';

import { AppLayout } from '@/shared/layouts/AppLayout';
import { DashboardError, DashboardSkeleton } from '@/shared/ui/dashboard/DashboardShell';
import { parseApiError } from '@/shared/utils/api-error';
import { AnimatedNumber, SectionHeading } from '../components/dashboard-ui';
import { PayrollOverview, PeopleOverview } from '../components/PeopleSections';
import { useHomeDashboard } from '../hooks/use-home-dashboard';
import { CurrentTimerCard } from '../components/CurrentTimerCard';
import { BirthdayCelebrations } from '@/features/attendance/components/BirthdayCelebrations';
import { UpcomingHolidays } from '@/features/attendance/components/UpcomingHolidays';
import type { DashboardProfile, HomeDashboardData } from '../types';
import {
  AttendanceCard,
  ComplaintsCard,
  ExpensesCard,
  KnowledgeBaseCard,
  LeaveCard,
  MessagesCard,
  MyTasksCard,
  RecentActivitiesCard,
  RecentProjectsCard,
  UpcomingDeadlinesCard,
  WorkOverview,
} from '../components/PersonalSections';
import {
  AdminOverview,
  AssignedComplaintsCard,
  ExpenseApprovalsCard,
  ManagedProjectsOverview,
  SalesOverview,
  TestingQueueCard,
} from '../components/RoleSections';
import { RefreshIcon } from '@/shared/ui/Loader';

const PROFILE_TITLE: Record<DashboardProfile, string> = {
  system_admin: 'System Admin Dashboard',
  leadership: 'Leadership Dashboard',
  hr_manager: 'HR Manager Dashboard',
  hr_executive: 'HR Executive Dashboard',
  recruiter: 'Recruiter Dashboard',
  finance_manager: 'Finance Manager Dashboard',
  accountant: 'Accountant Dashboard',
  payroll_executive: 'Payroll Executive Dashboard',
  sales: 'Sales Dashboard',
  business_analyst: 'Business Analyst Dashboard',
  engineering: 'Development / Engineering Dashboard',
  qa: 'QA Dashboard',
  design: 'Design & Creative Dashboard',
  general: 'My Dashboard',
};

interface Highlight {
  label: string;
  value: React.ReactNode;
  hint?: string;
  to: string;
}

/** Today's figures for the banner: shown for the System Admin view, which has the organisation-wide counts. */
function todayHighlights(data: HomeDashboardData | undefined): Highlight[] {
  const a = data?.admin;
  if (!a) return [];
  return [
    { label: 'Checked in today', value: a.attendance_today.checked_in, hint: `of ${a.attendance_today.active} active staff`, to: '/attendance' },
    { label: 'On leave today', value: a.attendance_today.on_leave, hint: `${a.leave.pending} requests pending`, to: '/leave?tab=calendar' },
    { label: 'Overdue tasks', value: a.tasks.overdue, hint: `${a.tasks.due_today} due today`, to: '/admin/tasks' },
    { label: 'Follow-ups today', value: a.sales.follow_ups_today, hint: `${a.sales.follow_ups_overdue} overdue`, to: '/sales/leads' },
  ];
}

/** The page banner: dashboard name, role and date, Refresh, and today's figures. It follows the chosen colour theme. */
const DashboardHero: React.FC<{
  title: string;
  subtitle?: string;
  onRefresh: () => void;
  loading: boolean;
  highlights: Highlight[];
}> = ({ title, subtitle, onRefresh, loading, highlights }) => (
  <section
    aria-label={title}
    className="relative overflow-hidden rounded-3xl motion-safe:animate-fade-up bg-gradient-to-br from-blue-600 via-indigo-600 to-indigo-800 p-5 text-white shadow-lg shadow-indigo-900/10 sm:p-7"
  >
    <div aria-hidden className="pointer-events-none absolute -right-20 -top-28 h-72 w-72 rounded-full bg-white/10 blur-3xl motion-safe:animate-float" />
    <div aria-hidden className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-fuchsia-300/20 blur-3xl motion-safe:animate-float [animation-delay:-4s]" />
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(to_right,white_1px,transparent_1px),linear-gradient(to_bottom,white_1px,transparent_1px)] [background-size:32px_32px]"
    />

    <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/70">Overview</p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{title}</h2>
        {subtitle && <p className="mt-1 text-sm text-white/80">{subtitle}</p>}
      </div>
      <button
        type="button"
        onClick={onRefresh}
        disabled={loading}
        className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 self-start rounded-xl bg-white/15 px-4 text-sm font-semibold text-white ring-1 ring-inset ring-white/25 backdrop-blur transition hover:bg-white/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-wait disabled:opacity-70"
      >
        <RefreshIcon spinning={loading} className="h-4 w-4" />
        {loading ? 'Refreshing…' : 'Refresh'}
      </button>
    </div>

    {highlights.length > 0 && (
      <div className="relative mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {highlights.map((h) => (
          <Link
            key={h.label}
            to={h.to}
            className="group min-w-0 rounded-2xl bg-white/10 px-4 py-3 hover:-translate-y-0.5 ring-1 ring-inset ring-white/15 backdrop-blur-sm transition hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <p className="truncate text-xs font-medium text-white/75">{h.label}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums tracking-tight sm:text-3xl">{typeof h.value === 'number' ? <AnimatedNumber value={h.value} /> : h.value}</p>
            {h.hint && <p className="truncate text-xs text-white/70">{h.hint}</p>}
          </Link>
        ))}
      </div>
    )}
  </section>
);

const DashboardBody: React.FC<{ data: HomeDashboardData }> = ({ data }) => (
  <div className="space-y-6">
    {/* Birthdays and office holidays lead the dashboard */}
    <BirthdayCelebrations />
    <UpcomingHolidays />

    {/* Role section: present only when the server granted it (Admin role / Sales module access) */}
    {data.admin && <AdminOverview admin={data.admin} />}
    {data.sales && <SalesOverview sales={data.sales} />}
    {data.people && <PeopleOverview people={data.people} profile={data.profile} />}
    {data.payroll && <PayrollOverview payroll={data.payroll} profile={data.profile} />}

    <CurrentTimerCard />

    <WorkOverview data={data} />

    {data.testing_queue && <TestingQueueCard section={data.testing_queue} />}

    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-[1.5fr_1fr_1fr]">
      <MyTasksCard data={data} className="lg:col-span-2 xl:col-span-1" />
      <RecentProjectsCard data={data} />
      <UpcomingDeadlinesCard data={data} />
    </div>

    {/* Assignment-based sections: added only when the person holds the assignment */}
    {data.managed_projects && <ManagedProjectsOverview pm={data.managed_projects} />}
    {(data.expense_approvals || data.assigned_complaints) && (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[repeat(auto-fit,minmax(400px,1fr))]">
        {data.expense_approvals && <ExpenseApprovalsCard section={data.expense_approvals} />}
        {data.assigned_complaints && <AssignedComplaintsCard section={data.assigned_complaints} />}
      </div>
    )}

    {/* People & office updates and personal services. Conditional cards render nothing, so the grid closes up. */}
    <section aria-label="People, Office and Personal Services" className="space-y-3">
      <SectionHeading title="People, Office & Personal Services" />
      {/* Conditional cards render nothing, so the columns follow however many cards are shown: no empty slot at the end */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[repeat(auto-fit,minmax(240px,1fr))]">
        <AttendanceCard data={data} />
        <LeaveCard data={data} />
        <ExpensesCard data={data} />
        <ComplaintsCard data={data} />
      </div>
    </section>

    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
      <RecentActivitiesCard data={data} />
      <MessagesCard data={data} />
      <KnowledgeBaseCard data={data} className="lg:col-span-2 xl:col-span-1" />
    </div>
  </div>
);

/** Main User Dashboard (BFD VM-004): the layout is chosen on the server from the person's role and access. */
export const HomeDashboardPage: React.FC = () => {
  const { data, isLoading, isFetching, error, refetch } = useHomeDashboard();
  const queryClient = useQueryClient();

  const refresh = () => {
    refetch();
    // The cards that read other modules' endpoints refresh with the page
    queryClient.invalidateQueries({ queryKey: ['leave-dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['birthdays'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-holidays'] });
  };

  const subtitle = data
    ? [data.viewer.role_name, data.viewer.department_name]
        // Role and department can have the same name (Admin in Admin): show it once
        .filter((v, i, all) => Boolean(v) && all.findIndex((x) => x?.trim().toLowerCase() === v?.trim().toLowerCase()) === i)
        .join(' · ') +
      ` · ${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`
    : undefined;

  return (
    <AppLayout title="Dashboard" fluid>
      <div className="space-y-6">
        <DashboardHero
          title={data ? PROFILE_TITLE[data.profile] : 'Dashboard'}
          subtitle={subtitle}
          onRefresh={refresh}
          loading={isFetching}
          highlights={todayHighlights(data)}
        />
        {isLoading ? (
          <DashboardSkeleton kpis={6} cards={6} />
        ) : error ? (
          <DashboardError message={parseApiError(error, 'The dashboard could not be loaded.').message} onRetry={refresh} />
        ) : data ? (
          <DashboardBody data={data} />
        ) : null}
      </div>
    </AppLayout>
  );
};
