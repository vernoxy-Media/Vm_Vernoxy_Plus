import type { LiveTool, TopicAccess } from './help-topic';

/** What the server can look up for the person who is signed in. The AI sees only the name and the hint, never the data. */
export interface LiveToolInfo {
  access: TopicAccess;
  module: string;
  path: string;
  /** For the AI: when to choose it. `<...>` marks what it has to fill in. */
  hint: string;
}

/** The words a <filter> may hold, one or more, separated by a comma. */
export const WORK_FILTERS = ['overdue', 'today', 'week', 'critical', 'high', 'medium', 'low', 'not_started', 'in_progress', 'in_qa', 'hold', 'approval', 'done', 'story'] as const;
export type WorkFilter = (typeof WORK_FILTERS)[number];

export const LIVE_TOOL_INFO: Record<LiveTool, LiveToolInfo> = {
  running_timer: { access: 'all', module: 'Tasks', path: '/my-tasks', hint: 'running_timer: the task or bug their timer is running on now, what they are working on' },
  my_tasks: { access: 'all', module: 'Tasks', path: '/my-tasks', hint: 'my_tasks|<filter>: their own tasks' },
  my_bugs: { access: 'all', module: 'Tasks', path: '/my-tasks?tab=bugs', hint: 'my_bugs|<filter>: their own bugs' },
  testing_queue: { access: 'all', module: 'Tasks', path: '/my-tasks', hint: 'testing_queue: what waits for them to test' },
  my_projects: { access: 'all', module: 'Projects', path: '/projects', hint: 'my_projects: which projects they are in or work on, with progress and deadline' },
  project: { access: 'all', module: 'Projects', path: '/projects', hint: 'project|<project name>: status, manager, deadline, progress, open tasks and bugs of one project' },
  project_tasks: { access: 'all', module: 'Projects', path: '/projects', hint: 'project_tasks|<project name>|<filter>: tasks of one project' },
  project_bugs: { access: 'all', module: 'Projects', path: '/projects', hint: 'project_bugs|<project name>|<filter>: bugs of one project' },
  epics: { access: 'all', module: 'Projects', path: '/projects', hint: 'epics|<project or epic name>: epics, their status and how much is done; leave the name out for all their projects' },
  person_work: { access: 'all', module: 'Tasks', path: '/my-tasks', hint: "person_work|<person's name>: tasks and bugs of another person" },
  find: { access: 'all', module: 'Tasks', path: '/my-tasks', hint: 'find|<key or words of the title>: one task or bug: its status, who has it, due date, priority' },
  time_logged: { access: 'all', module: 'Tasks', path: '/timesheet', hint: 'time_logged: hours they logged on tasks and bugs today and this week' },
  attendance_today: { access: 'all', module: 'Attendance', path: '/attendance', hint: 'attendance_today: their clock-in and hours today' },
  attendance_month: { access: 'all', module: 'Attendance', path: '/attendance', hint: 'attendance_month: their present, half and absent days this month, hours, and their shift' },
  leave_balance: { access: 'all', module: 'Leave', path: '/leave', hint: 'leave_balance: their leave days left' },
  leave_requests: { access: 'all', module: 'Leave', path: '/leave', hint: 'leave_requests: status of their leave requests' },
  holidays: { access: 'all', module: 'Leave', path: '/calendar', hint: 'holidays: the next company holidays' },
  meetings: { access: 'all', module: 'Calendar', path: '/calendar', hint: 'meetings: their meetings in the next 7 days' },
  expenses: { access: 'all', module: 'Expenses', path: '/expense', hint: 'expenses: status of their expense claims' },
  complaints: { access: 'all', module: 'Complaints', path: '/complaints', hint: 'complaints: status of the complaints they raised' },
  unread: { access: 'all', module: 'Getting started', path: '/', hint: 'unread: their unread messages and notifications' },
  my_profile: { access: 'all', module: 'Getting started', path: '/profile', hint: 'my_profile: their own employee code, manager, department, designation, joining date' },
  salary_slips: { access: 'all', module: 'Salary', path: '/my-salary-slips', hint: 'salary_slips: their own salary, net pay and paid days of each released month' },
  team_today: { access: 'manager', module: 'Attendance', path: '/attendance?tab=team', hint: 'team_today: who in their team is in, late, absent or on leave today' },
  managed_projects: { access: 'project_manager', module: 'Projects', path: '/projects', hint: 'managed_projects: overdue work in "my projects" or the projects they manage: overdue tasks, work waiting for approval, workload' },
  sales: { access: 'sales', module: 'Sales', path: '/sales/dashboard', hint: 'sales: their leads, follow-ups today and overdue, clients won' },
  find_company: { access: 'sales', module: 'Sales', path: '/sales/companies', hint: 'find_company|<company name>: one company, lead or client and its stage' },
  find_employee: { access: 'admin', module: 'Employees', path: '/admin/employees', hint: "find_employee|<person's name>: department, designation, manager, joining date, leave balance and attendance today of an employee" },
  company_today: { access: 'admin', module: 'Employees', path: '/', hint: 'company_today: company figures today: people in and on leave, pending approvals, overdue tasks, complaints, projects' },
};

export const isFilter = (x: string): x is WorkFilter => (WORK_FILTERS as readonly string[]).includes(x);
