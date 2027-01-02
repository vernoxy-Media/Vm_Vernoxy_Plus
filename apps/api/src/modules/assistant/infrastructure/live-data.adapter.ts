import { Inject, Injectable } from '@nestjs/common';
import { GetDashboardUseCase, GetMyTeamUseCase, GetTodayAttendanceUseCase } from '../../attendance/public-api';
import { GetCalendarEventsUseCase } from '../../calendar/public-api';
import { HomeDashboardRepositoryPort } from '../../home-dashboard/public-api';
import { LeaveService } from '../../leave/public-api';
import { NOTIFICATION_TOKENS, type NotificationRepositoryPort } from '../../notifications/public-api';
import { PayrollService } from '../../payroll/public-api';
import { GetTimesheetUseCase, type IssueSearchItem, SearchIssuesUseCase, TaskTimerUseCase } from '../../tasks/public-api';
import type { LiveCall, LiveDataPort, LiveFact, LiveResult } from '../application/ports';
import type { Lang, Viewer } from '../domain/help-topic';
import { isFilter, type WorkFilter } from '../domain/live-tools';
import { type BugRow, type EpicRow, type PersonRow, type ProjectRow, WorkLookupRepository } from './work-lookup.repository';

const SHOWN = 8;
const ZONE = 'Asia/Kolkata';
const OPEN_STAGES = ['in_progress', 'assigned', 'in_qa', 'hold', 'requested'];
const TZ_MS = 5.5 * 3600_000;
const ymd = (at = Date.now()) => new Date(at + TZ_MS).toISOString().slice(0, 10);
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekday = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const clock = (at: string | Date, zone = ZONE) => new Date(at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: zone });
const hours = (min: number) => `${Math.floor(Math.round(min) / 60)}h ${Math.round(min) % 60}m`;
const short = (title: string) => (title.length > 90 ? `${title.slice(0, 89)}…` : title);
/** Names and titles go into text where ** makes bold. */
const bold = (s: string) => `**${s.replace(/\*/g, '').trim()}**`;

/** The names the screens use. They stay in English in every language, like the buttons. */
const STATUS: Record<string, string> = {
  assigned: 'To do', in_progress: 'In progress', in_qa: 'In QA', hold: 'On hold', requested: 'Waiting for approval', completed: 'Done',
  new: 'New', open: 'Open', ready_for_dev: 'Ready for dev', dev_in_progress: 'In dev', ready_for_qa: 'Ready for QA', qa_in_progress: 'In QA', done: 'Done', not_a_bug: 'Not a bug',
  planning: 'Planning', pending: 'Pending', review: 'Review', delivered: 'Delivered', on_hold: 'On hold', cancelled: 'Cancelled',
};
const nice = (s: string) => STATUS[s] ?? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase().replace(/_/g, ' ');

interface Work {
  kind: 'task' | 'bug';
  id: number;
  code: string;
  title: string;
  status: string;
  priority: string;
  due: string | null;
  project_id: number | null;
  project: string | null;
  who: string | null;
  tester: string | null;
  reporter: string | null;
  sprint?: string | null;
}

/**
 * Reads through the services the pages use, always with the id and the rights of the person who is signed in.
 * A name or key from the question only narrows down what that person may already see.
 */
@Injectable()
export class LiveDataAdapter implements LiveDataPort {
  constructor(
    private readonly leave: LeaveService,
    private readonly attendance: GetTodayAttendanceUseCase,
    private readonly month: GetDashboardUseCase,
    private readonly team: GetMyTeamUseCase,
    private readonly dashboard: HomeDashboardRepositoryPort,
    private readonly timer: TaskTimerUseCase,
    private readonly issues: SearchIssuesUseCase,
    private readonly timesheet: GetTimesheetUseCase,
    private readonly calendar: GetCalendarEventsUseCase,
    @Inject(NOTIFICATION_TOKENS.NotificationRepository) private readonly notifications: NotificationRepositoryPort,
    private readonly lookup: WorkLookupRepository,
    private readonly payroll: PayrollService,
  ) {}

  projectNames(viewer: Viewer): Promise<string[]> {
    return this.lookup.projectNames(viewer);
  }

  read({ tool, args, question = '' }: LiveCall, v: Viewer, lang: Lang): Promise<LiveResult> {
    const say: Say = (en, hi, gu) => ({ en, hi, gu })[lang];
    const name = (args[0] ?? '').trim().slice(0, 100);
    // A project may be called "Bug Approval": only what follows its name is a filter
    const filters = (tool === 'project_tasks' || tool === 'project_bugs' ? args.slice(1) : args).flatMap((a) => a.toLowerCase().split(/[\s,]+/)).filter(isFilter);
    switch (tool) {
      case 'running_timer': return this.runningTimer(v, say);
      case 'my_tasks': return this.myTasks(v, filters, say);
      case 'my_bugs': return this.myBugs(v, filters, say);
      case 'testing_queue': return this.testingQueue(v, say);
      case 'my_projects': return this.myProjects(v, say);
      case 'project': return this.project(v, name, say);
      case 'project_tasks': return this.projectWork(v, name, 'task', filters, say);
      case 'project_bugs': return this.projectWork(v, name, 'bug', filters, say);
      case 'epics': return this.epics(v, name, say);
      case 'salary_slips': return this.salarySlips(v, say);
      case 'find_employee': return this.findEmployee(name, question, say);
      case 'person_work': return this.personWork(v, name, question, say);
      case 'find': return this.find(v, name, say);
      case 'time_logged': return this.timeLogged(v, say);
      case 'attendance_today': return this.attendanceToday(v, say);
      case 'attendance_month': return this.attendanceMonth(v, say);
      case 'leave_balance': return this.leaveBalance(v, say);
      case 'leave_requests': return this.leaveRequests(v);
      case 'holidays': return this.holidays(say);
      case 'meetings': return this.meetings(v, say);
      case 'expenses': return this.expenses(v, say);
      case 'complaints': return this.complaints(v, say);
      case 'unread': return this.unread(v, say);
      case 'my_profile': return this.profile(v, say);
      case 'team_today': return this.teamToday(v, say);
      case 'managed_projects': return this.managedProjects(v, say);
      case 'sales': return this.sales(v, say);
      case 'find_company': return this.findCompany(v, name, say);
      case 'company_today': return this.companyToday(say);
    }
  }

  // ---- Tasks and bugs ----

  private async runningTimer(v: Viewer, say: Say): Promise<LiveResult> {
    const t = await this.timer.getMine(v.emp_id);
    const running = [
      ...t.running_bugs.map((b) => ({ kind: 'bug' as const, id: b.bug_id, code: b.bug_code, title: short(b.title), project_id: b.project_id, at: b.timer_started_at })),
      ...t.running.map((x) => ({ kind: 'task' as const, id: x.task_id, code: x.task_code, title: short(x.title), project_id: x.project_id, at: x.timer_started_at })),
    ];
    if (running.length) {
      const [r] = running;
      const since = `${clock(r.at)} (${hours((Date.now() - new Date(r.at).getTime()) / 60000)})`;
      const what = `${bold(r.code)} ${r.title.replace(/\*/g, '')}`;
      return {
        text: say(
          `Your timer is running on the ${r.kind} ${what}, since ${since}.`,
          `Aapka timer ${r.kind} ${what} par chal raha hai, ${since} se.`,
          `તમારો timer ${r.kind} ${what} પર ચાલે છે, ${since} થી.`,
        ),
        facts: running.map((x) => ({ label: `${x.code} ${x.title}`, value: clock(x.at), path: pathOf(x) })),
        more: 0,
        path: pathOf(r),
      };
    }
    // Nothing is being timed: what is in progress is most likely what the person means
    const [tasks, bugs] = await Promise.all([this.dashboard.getMyTasks(v.emp_id, 100), this.lookup.bugs(v, { assignedTo: v.emp_id, done: false })]);
    const open = [...bugs.filter((b) => b.status === 'dev_in_progress').map(fromBug), ...tasks.filter((x) => x.stage === 'in_progress' && !x.as_tester).map(fromMine)];
    const paused = t.resumable_bug ?? t.resumable;
    const last = paused ? ` ${say('Last paused', 'Aakhri baar pause hua', 'છેલ્લે pause થયું')}: ${bold('bug_code' in paused ? paused.bug_code : paused.task_code)}.` : '';
    const none = say('No timer of yours is running right now.', 'Abhi aapka koi timer nahi chal raha.', 'હમણાં તમારો કોઈ timer ચાલતો નથી.') + last;
    return { text: open.length ? `${none} ${say('In progress with you:', 'Aapke paas ye in progress hai:', 'તમારી પાસે આ in progress છે:')}` : none, ...this.rows(open, say) };
  }

  private async myTasks(v: Viewer, filters: WorkFilter[], say: Say): Promise<LiveResult> {
    const all = filters.includes('done') || filters.includes('story') ? await this.tasks(v, { assignee_id: v.emp_id }, filters) : { items: keep((await this.dashboard.getMyTasks(v.emp_id, 300)).map(fromMine), filters), total: 0 };
    const n = Math.max(all.total, all.items.length);
    const f = label(filters);
    const text = n
      ? say(`You have ${bold(String(n))} ${f || 'open'} task${n === 1 ? '' : 's'}:`, `Aapke ${bold(String(n))} ${f || 'open'} task hain:`, `તમારા ${bold(String(n))} ${f || 'open'} task છે:`)
      : say(`You have no ${f || 'open'} tasks.`, `Aapka koi ${f || 'open'} task nahi hai.`, `તમારો કોઈ ${f || 'open'} task નથી.`);
    if (!n && !filters.length) {
      const bugs = (await this.lookup.bugs(v, { assignedTo: v.emp_id, done: false })).map(fromBug);
      if (bugs.length) return { text: `${text} ${say('These bugs are open with you:', 'Ye bug aapke paas open hain:', 'આ bug તમારી પાસે open છે:')}`, ...this.rows(bugs, say) };
    }
    return { text, ...this.rows(all.items, say, n) };
  }

  private async myBugs(v: Viewer, filters: WorkFilter[], say: Say): Promise<LiveResult> {
    const bugs = keepBugs(await this.lookup.bugs(v, { about: v.emp_id, done: filters.includes('done') }), filters);
    const mine = bugs.filter((b) => b.assigned_to === v.emp_id);
    const test = bugs.filter((b) => b.assigned_to !== v.emp_id && b.tester_id === v.emp_id && ['ready_for_qa', 'qa_in_progress'].includes(b.status));
    const other = bugs.filter((b) => !mine.includes(b) && !test.includes(b));
    const f = label(filters) || 'open';
    const parts = [
      test.length ? say(`${test.length} to test`, `${test.length} test karne ke liye`, `${test.length} test કરવા માટે`) : '',
      other.length ? say(`${other.length} reported by you or with you as tester`, `${other.length} aapne report kiye ya jinke tester aap hain`, `${other.length} તમે report કરેલા કે જેના tester તમે છો`) : '',
    ].filter(Boolean);
    const first = mine.length
      ? say(`${bold(String(mine.length))} ${f} bug${mine.length === 1 ? ' is' : 's are'} assigned to you`, `Aapko ${bold(String(mine.length))} ${f} bug assign hain`, `તમને ${bold(String(mine.length))} ${f} bug assign છે`)
      : say(`No ${f} bug is assigned to you`, `Aapko koi ${f} bug assign nahi hai`, `તમને કોઈ ${f} bug assign નથી`);
    const text = `${first}${parts.length ? `, ${say('and', 'aur', 'અને')} ${parts.join(', ')}` : ''}${bugs.length ? ':' : '.'}`;
    return { text, ...this.rows([...mine, ...test, ...other].map(fromBug), say) };
  }

  private async testingQueue(v: Viewer, say: Say): Promise<LiveResult> {
    const q = await this.dashboard.getTestingQueue(v.emp_id, SHOWN);
    const n = q.tasks + q.bugs;
    return {
      text: n
        ? say(`${q.tasks} tasks and ${q.bugs} bugs wait for you to test:`, `${q.tasks} task aur ${q.bugs} bug aapke test karne ka wait kar rahe hain:`, `${q.tasks} task અને ${q.bugs} bug તમારા test ની રાહ જુએ છે:`)
        : say('Nothing is waiting for you to test.', 'Abhi aapke test karne ke liye kuch nahi hai.', 'હમણાં તમારે test કરવા માટે કંઈ નથી.'),
      facts: q.items.map((x) => ({ label: `${x.code} ${short(x.title)}`, value: this.when(nice(x.status), x.due_date, true, say), path: pathOf(x) })),
      more: Math.max(0, n - q.items.length),
    };
  }

  private async myProjects(v: Viewer, say: Say): Promise<LiveResult> {
    const open = (await this.lookup.projects(v)).filter((p) => !['delivered', 'cancelled'].includes(p.status));
    const n = bold(String(open.length));
    const text = !open.length
      ? say('You are not in any open project.', 'Aap abhi kisi open project me nahi hain.', 'તમે હમણાં કોઈ open project માં નથી.')
      : v.is_admin
        ? say(`There are ${n} open projects:`, `${n} open project hain:`, `${n} open project છે:`)
        : say(`You are in ${n} open project${open.length === 1 ? '' : 's'}:`, `Aap ${n} open project me hain:`, `તમે ${n} open project માં છો:`);
    return { text, facts: open.slice(0, SHOWN).map((p) => this.projectFact(p, say)), more: Math.max(0, open.length - SHOWN) };
  }

  private async project(v: Viewer, name: string, say: Say): Promise<LiveResult> {
    const p = await this.oneProject(v, name, say);
    if (!('project_id' in p)) return p;
    const whole = v.is_admin || p.manager_id === v.emp_id;
    const [open, late, bugs] = await Promise.all([this.tasks(v, { project_id: p.project_id }, []), this.tasks(v, { project_id: p.project_id }, ['overdue']), this.lookup.bugs(v, { projectId: p.project_id, done: false })]);
    const yours = (s: string) => (whole ? s : `${s} (${say('that you can see', 'jo aap dekh sakte hain', 'જે તમે જોઈ શકો છો')})`);
    const facts: LiveFact[] = [
      { label: 'Status', value: nice(p.status) },
      { label: 'Project Manager', value: p.manager_name ?? '-' },
      { label: 'Deadline', value: p.deadline ? this.due(p.deadline, !['delivered', 'cancelled'].includes(p.status), say) : say('not set', 'set nahi', 'set નથી') },
      { label: 'Progress', value: progress(p) },
      { label: yours('Open tasks'), value: String(open.total) },
      { label: yours('Overdue tasks'), value: String(late.total) },
      { label: yours('Open bugs'), value: String(bugs.length) },
    ];
    return {
      text: say(`${bold(p.project_name)} is ${bold(nice(p.status))}, ${progress(p)} done.`, `${bold(p.project_name)} ka status ${bold(nice(p.status))} hai, ${progress(p)} kaam poora.`, `${bold(p.project_name)} નું status ${bold(nice(p.status))} છે, ${progress(p)} કામ પૂરું.`),
      facts,
      more: 0,
      path: `/projects/${p.project_id}`,
      asks: [`${p.project_name} bugs`, `${p.project_name} tasks`, `${p.project_name} overdue tasks`],
    };
  }

  private async projectWork(v: Viewer, name: string, kind: 'task' | 'bug', filters: WorkFilter[], say: Say): Promise<LiveResult> {
    const p = await this.oneProject(v, name, say);
    if (!('project_id' in p)) return p;
    const found =
      kind === 'task'
        ? await this.tasks(v, { project_id: p.project_id }, filters)
        : await this.lookup.bugs(v, { projectId: p.project_id, done: filters.includes('done') }).then((b) => ({ items: keepBugs(b, filters).map(fromBug), total: 0 }));
    const n = Math.max(found.total, found.items.length);
    const f = label(filters) || 'open';
    const where = bold(p.project_name);
    const text = n
      ? say(`${where} has ${bold(String(n))} ${f} ${kind}${n === 1 ? '' : 's'} that you can see:`, `${where} me ${bold(String(n))} ${f} ${kind} hain jo aap dekh sakte hain:`, `${where} માં ${bold(String(n))} ${f} ${kind} છે જે તમે જોઈ શકો છો:`)
      : say(`${where} has no ${f} ${kind} that you can see.`, `${where} me koi ${f} ${kind} nahi hai jo aap dekh sakein.`, `${where} માં કોઈ ${f} ${kind} નથી જે તમે જોઈ શકો.`);
    return { text, ...this.rows(found.items, say, n, true), path: `/projects/${p.project_id}` };
  }

  private async epics(v: Viewer, name: string, say: Say): Promise<LiveResult> {
    if (!name) return this.epicList(await this.lookup.epics(v, {}), say);
    const p = await this.oneProject(v, name, say);
    if ('project_id' in p) return { ...this.epicList(await this.lookup.epics(v, { projectId: p.project_id }), say, p.project_name), path: `/projects/${p.project_id}` };
    const named = await this.lookup.epics(v, { text: name });
    return named.length ? this.epicList(named, say) : p;
  }

  private epicList(list: EpicRow[], say: Say, project?: string): LiveResult {
    const where = project ? `${bold(project)}: ` : '';
    return {
      text: where + (list.length ? say(`${list.length} epic${list.length === 1 ? '' : 's'}:`, `${list.length} epic:`, `${list.length} epic:`) : say('there is no epic that you can see.', 'koi epic nahi hai jo aap dekh sakein.', 'કોઈ epic નથી જે તમે જોઈ શકો.')),
      facts: list.slice(0, SHOWN).map((e) => ({
        label: `${e.epic_key} ${short(e.name)}${project ? '' : ` (${e.project_name})`}`,
        value: this.when(`${{ todo: 'To do', in_progress: 'In progress', done: 'Done' }[e.status] ?? nice(e.status)}, ${e.done}/${e.total} done`, e.due_date, e.status !== 'done', say),
        path: `/projects/${e.project_id}`,
      })),
      more: Math.max(0, list.length - SHOWN),
    };
  }

  private async personWork(v: Viewer, name: string, question: string, say: Say): Promise<LiveResult> {
    const { who, people } = await this.onePerson(name, question);
    if (!who) {
      if (!people.length) return this.nothing(name, say);
      return { text: say('Which one do you mean?', 'Aap kiske baare me pooch rahe hain?', 'તમે કોના વિશે પૂછો છો?'), facts: [], more: 0, asks: people.slice(0, 6).map(named).map((n) => say(`Tasks of ${n}`, `${n} ke tasks`, `${n} ના tasks`)) };
    }
    const [tasks, bugs] = await Promise.all([this.tasks(v, { assignee_id: who.emp_id }, []), this.lookup.bugs(v, { assignedTo: who.emp_id, done: false })]);
    const n = bold(who.name);
    const some = tasks.total + bugs.length > 0;
    return {
      text: some
        ? say(`${n} has ${tasks.total} open tasks and ${bugs.length} open bugs that you can see:`, `${n} ke paas ${tasks.total} open task aur ${bugs.length} open bug hain jo aap dekh sakte hain:`, `${n} પાસે ${tasks.total} open task અને ${bugs.length} open bug છે જે તમે જોઈ શકો છો:`)
        : say(`${n} has no open task or bug that you can see.`, `${n} ka koi open task ya bug aapko nahi dikhta.`, `${n} નો કોઈ open task કે bug તમને દેખાતો નથી.`),
      ...this.rows([...bugs.map(fromBug), ...tasks.items], say, tasks.total + bugs.length),
    };
  }

  private async find(v: Viewer, text: string, say: Say): Promise<LiveResult> {
    if (text.length < 2) return this.nothing(text, say);
    if (/^[a-z][a-z0-9]{1,9}-[\d-]+$/i.test(text)) {
      const [page, bugs] = await Promise.all([this.issues.execute({ rawQuery: { q: text, page_size: 50 }, actorEmpId: v.emp_id }), this.lookup.bugs(v, { code: text })]);
      const exact = page.items.filter((t) => t.task_code.toUpperCase() === text.toUpperCase());
      // An old key of a moved task still finds it
      const tasks = exact.length ? exact : page.items.length === 1 && !page.items[0].title.toUpperCase().includes(text.toUpperCase()) ? page.items : [];
      const hits = [...bugs.map(fromBug), ...tasks.map(fromIssue)];
      if (hits.length) return hits.length === 1 ? this.detail(hits[0], say) : { text: say('I found these:', 'Ye mile:', 'આ મળ્યા:'), ...this.rows(hits, say) };
      const epics = await this.lookup.epics(v, { text });
      return epics.length ? this.epicList(epics, say) : this.nothing(text, say);
    }
    const search = async (q: string) => {
      const [page, bugs] = await Promise.all([this.issues.execute({ rawQuery: { q, page_size: 50 }, actorEmpId: v.emp_id }), this.lookup.bugs(v, { text: q })]);
      return [...bugs.map(fromBug), ...page.items.map(fromIssue)];
    };
    let hits = await search(text);
    if (!hits.length) {
      // The words may stand in another order in the title
      const parts = text.toLowerCase().match(/[\p{L}\p{M}\p{N}]{3,}/gu) ?? [];
      const longest = [...parts].sort((a, b) => b.length - a.length)[0];
      if (longest && parts.length > 1) hits = (await search(longest)).filter((h) => parts.every((p) => h.title.toLowerCase().includes(p)));
    }
    if (!hits.length) {
      const epics = await this.lookup.epics(v, { text });
      if (epics.length) return this.epicList(epics, say);
      const p = await this.oneProject(v, text, say);
      return 'project_id' in p ? this.project(v, p.project_name, say) : this.nothing(text, say);
    }
    const same = hits.filter((h) => h.title === short(text) || h.title.trim().toLowerCase() === text.toLowerCase());
    if (hits.length === 1 || same.length === 1) return this.detail(same[0] ?? hits[0], say);
    hits.sort((a, b) => Number(closed(a)) - Number(closed(b)));
    return { text: say(`I found ${hits.length} that match:`, `${hits.length} milte-julte mile:`, `${hits.length} મળતા આવે છે:`), ...this.rows(hits, say, hits.length, true) };
  }

  private detail(w: Work, say: Say): LiveResult {
    const open = !closed(w);
    const who = w.who ?? say('nobody yet', 'abhi koi nahi', 'હજી કોઈ નહીં');
    const facts: LiveFact[] = [
      { label: 'Status', value: nice(w.status) },
      { label: 'Assignee', value: who },
      { label: 'Due date', value: w.due ? this.due(w.due, open, say) : say('not set', 'set nahi', 'set નથી') },
      { label: 'Priority', value: nice(w.priority) },
    ];
    if (w.project) facts.push({ label: 'Project', value: w.project, path: w.project_id ? `/projects/${w.project_id}` : undefined });
    if (w.tester) facts.push({ label: 'QA', value: w.tester });
    if (w.reporter) facts.push({ label: 'Reporter', value: w.reporter });
    if (w.sprint) facts.push({ label: 'Sprint', value: w.sprint });
    const what = `${bold(w.code)} ${w.title.replace(/\*/g, '')}`;
    const s = bold(nice(w.status));
    return {
      text: say(`The ${w.kind} ${what} is ${s}. Assigned to: ${who}.`, `${w.kind === 'bug' ? 'Bug' : 'Task'} ${what} ka status ${s} hai. Assigned: ${who}.`, `${w.kind === 'bug' ? 'Bug' : 'Task'} ${what} નું status ${s} છે. Assigned: ${who}.`),
      facts,
      more: 0,
      path: pathOf(w),
    };
  }

  private async timeLogged(v: Viewer, say: Say): Promise<LiveResult> {
    const s = await this.timesheet.execute({ viewerEmpId: v.emp_id, isAdmin: false });
    const today = s.days.find((d) => d.date === ymd())?.total_minutes ?? 0;
    return {
      text: say(`You logged ${bold(hours(today))} today and ${bold(hours(s.total_minutes))} this week.`, `Aapne aaj ${bold(hours(today))} aur is hafte ${bold(hours(s.total_minutes))} log kiya hai.`, `તમે આજે ${bold(hours(today))} અને આ અઠવાડિયે ${bold(hours(s.total_minutes))} log કર્યા છે.`),
      facts: s.rows.slice(0, SHOWN).map((r) => ({ label: `${r.task_code} ${short(r.title)}`, value: hours(r.total_minutes), path: pathOf({ kind: r.bug_id ? 'bug' : 'task', id: (r.bug_id ?? r.task_id)!, project_id: r.project_id }) })),
      more: Math.max(0, s.rows.length - SHOWN),
    };
  }

  // ---- The person's own day ----

  private async attendanceToday(v: Viewer, say: Say): Promise<LiveResult> {
    const a = await this.attendance.execute(v.emp_id);
    const time = (iso: string | null) => (iso ? clock(iso, a.timezone) : say('not yet', 'abhi nahi', 'હજી નહીં'));
    const facts: LiveFact[] = [
      { label: 'Clock-in', value: time(a.check_in_at) },
      { label: 'Clock-out', value: time(a.check_out_at) },
      { label: say('Worked', 'Kaam kiya', 'કામ કર્યું'), value: hours(a.worked_minutes_so_far) },
      { label: say('Breaks', 'Break', 'Break'), value: hours(a.break_minutes_so_far) },
    ];
    if (a.leave) facts.push({ label: say('Leave', 'Leave', 'રજા'), value: a.leave.type_name });
    if (a.holiday_name) facts.push({ label: 'Holiday', value: a.holiday_name });
    return { facts, more: 0 };
  }

  private async attendanceMonth(v: Viewer, say: Say): Promise<LiveResult> {
    const d = await this.month.execute(v.emp_id);
    const m = d.month.summary;
    const facts: LiveFact[] = [
      { label: say('Working days so far', 'Ab tak ke working days', 'અત્યાર સુધીના working days'), value: String(m.working_days_so_far) },
      { label: say('Present', 'Present', 'હાજર'), value: String(m.days_present) },
      { label: say('Half days', 'Half day', 'Half day'), value: String(m.days_half) },
      { label: say('Absent', 'Absent', 'ગેરહાજર'), value: String(m.days_absent) },
      { label: say('Leave days', 'Leave', 'રજા'), value: String(m.leave_days) },
      { label: say('Hours worked', 'Kaam ke ghante', 'કામના કલાક'), value: hours(m.total_production_minutes) },
    ];
    if (d.shift) facts.push({ label: 'Shift', value: `${d.shift.shift_name}, ${d.shift.start_time.slice(0, 5)} - ${d.shift.end_time.slice(0, 5)}` });
    return { text: say('Your attendance this month:', 'Is mahine ki aapki attendance:', 'આ મહિનાની તમારી હાજરી:'), facts, more: 0 };
  }

  private async leaveBalance(v: Viewer, say: Say): Promise<LiveResult> {
    const o = await this.leave.getMyLeaveOverview(v.emp_id);
    if (!o.has_policy) return { facts: [{ label: say('No leave policy is set for you yet. Ask your Admin.', 'Aapke liye abhi leave policy set nahi hai. Admin se poochein.', 'તમારા માટે હજી leave policy set નથી. Admin ને પૂછો.'), value: '' }], more: 0 };
    const facts = o.balances.map((b) => ({
      label: b.leave_type_name as string,
      value:
        (b.balance_tracked ? `${b.available} ${say('days left', 'din baaki', 'દિવસ બાકી')}` : say('no fixed limit', 'koi fixed limit nahi', 'નક્કી મર્યાદા નથી')) +
        (b.pending > 0 ? ` (${b.pending} ${say('waiting for approval', 'approval me', 'મંજૂરીમાં')})` : ''),
    }));
    return { facts, more: 0 };
  }

  private async leaveRequests(v: Viewer): Promise<LiveResult> {
    const { requests } = await this.leave.getMyLeaveOverview(v.emp_id);
    return {
      facts: requests.slice(0, 5).map((r) => ({ label: `${r.leave_type_name}, ${day(r.from_date)}${r.to_date !== r.from_date ? ` - ${day(r.to_date)}` : ''}`, value: r.status_label })),
      more: Math.max(0, requests.length - 5),
    };
  }

  private async holidays(say: Say): Promise<LiveResult> {
    const list = await this.lookup.holidays(ymd(), 6);
    const next = list.find((h) => !h.optional) ?? list[0];
    return {
      text: next
        ? say(`The next holiday is ${bold(next.name)} on ${bold(weekday(next.day))}.`, `Agli holiday ${bold(next.name)} hai, ${bold(weekday(next.day))} ko.`, `આગામી holiday ${bold(next.name)} છે, ${bold(weekday(next.day))} ના રોજ.`)
        : say('No holiday is set after today.', 'Aaj ke baad koi holiday set nahi hai.', 'આજ પછી કોઈ holiday set નથી.'),
      facts: list.map((h) => ({ label: h.name + (h.optional ? ' (optional)' : ''), value: weekday(h.day) })),
      more: 0,
    };
  }

  private async meetings(v: Viewer, say: Say): Promise<LiveResult> {
    const now = Date.now();
    const events = (await this.calendar.execute({ start_time: new Date(now).toISOString(), end_time: new Date(now + 7 * 86400_000).toISOString(), employee_id: v.emp_id, is_admin: false }))
      .filter((e) => (e.event_type === 'meeting' || e.event_type === 'appointment') && e.status !== 'cancelled')
      .sort((a, b) => a.start_time.localeCompare(b.start_time));
    const n = bold(String(events.length));
    return {
      text: events.length
        ? say(`You have ${n} meeting${events.length === 1 ? '' : 's'} in the next 7 days:`, `Agle 7 din me aapki ${n} meeting hain:`, `આગામી 7 દિવસમાં તમારી ${n} meeting છે:`)
        : say('You have no meeting in the next 7 days.', 'Agle 7 din me aapki koi meeting nahi hai.', 'આગામી 7 દિવસમાં તમારી કોઈ meeting નથી.'),
      facts: events.slice(0, SHOWN).map((e) => ({ label: e.title, value: `${weekday(ymd(Date.parse(e.start_time)))}${e.is_all_day ? '' : `, ${clock(e.start_time)}`}` })),
      more: Math.max(0, events.length - SHOWN),
    };
  }

  private async expenses(v: Viewer, say: Say): Promise<LiveResult> {
    const list = await this.lookup.expenses(v.emp_id);
    return {
      text: list.length ? say('Your latest expense claims:', 'Aapke latest expense claims:', 'તમારા તાજેતરના expense claims:') : say('You have no expense claims.', 'Aapka koi expense claim nahi hai.', 'તમારો કોઈ expense claim નથી.'),
      facts: list.slice(0, 5).map((c) => ({ label: [c.claim_no ?? 'Draft', c.day ? day(c.day) : '', c.amount != null ? `₹${c.amount.toLocaleString('en-IN')}` : ''].filter(Boolean).join(', '), value: nice(c.status) })),
      more: Math.max(0, list.length - 5),
    };
  }

  private async complaints(v: Viewer, say: Say): Promise<LiveResult> {
    const list = await this.lookup.complaints(v.emp_id);
    return {
      text: list.length ? say('The complaints you raised:', 'Aapki complaints:', 'તમારી complaints:') : say('You have not raised any complaint.', 'Aapne koi complaint nahi ki hai.', 'તમે કોઈ complaint કરી નથી.'),
      facts: list.slice(0, 5).map((c) => ({ label: `${c.complaint_no} ${c.subject}`, value: c.status })),
      more: Math.max(0, list.length - 5),
    };
  }

  private async unread(v: Viewer, say: Say): Promise<LiveResult> {
    const [count, list, chats] = await Promise.all([this.notifications.countUnread(v.emp_id), this.notifications.findForRecipient(v.emp_id, 5, 0, true), this.dashboard.getMessages(v.emp_id, 5)]);
    const facts = [
      ...chats.items.filter((c) => c.unread_count > 0).map((c) => ({ label: c.title, value: say(`${c.unread_count} unread`, `${c.unread_count} unread`, `${c.unread_count} unread`), path: '/messenger' })),
      ...list.map((n) => ({ label: n.title, value: '' })),
    ];
    return {
      text: say(`You have ${bold(String(chats.unread_conversations))} unread chats and ${bold(String(count))} unread notifications.`, `Aapke ${bold(String(chats.unread_conversations))} unread chat aur ${bold(String(count))} unread notification hain.`, `તમારા ${bold(String(chats.unread_conversations))} unread chat અને ${bold(String(count))} unread notification છે.`),
      facts,
      more: 0,
    };
  }

  private async salarySlips(v: Viewer, say: Say): Promise<LiveResult> {
    const slips = await this.payroll.listMyReleasedSlips(v.emp_id);
    const rupees = (n: number) => `₹${Number(n).toLocaleString('en-IN')}`;
    const [last] = slips;
    return {
      text: last
        ? say(`Your net salary for ${bold(last.pay_period)} was ${bold(rupees(last.net_salary))}, for ${last.paid_days} paid days.`, `${bold(last.pay_period)} ki aapki net salary ${bold(rupees(last.net_salary))} thi, ${last.paid_days} paid days ke liye.`, `${bold(last.pay_period)} નો તમારો net પગાર ${bold(rupees(last.net_salary))} હતો, ${last.paid_days} paid days માટે.`)
        : say('No salary slip of yours has been released yet.', 'Aapki koi salary slip abhi release nahi hui hai.', 'તમારી કોઈ salary slip હજી release થઈ નથી.'),
      facts: slips.slice(0, 6).map((x) => ({ label: x.pay_period as string, value: rupees(x.net_salary), path: '/my-salary-slips' })),
      more: Math.max(0, slips.length - 6),
    };
  }

  /** Admin only. Salary stays on the Payroll pages. */
  private async findEmployee(name: string, question: string, say: Say): Promise<LiveResult> {
    const { who, people } = await this.onePerson(name, question);
    if (!people.length) return this.nothing(name, say);
    if (!who) return { text: say('Which one do you mean?', 'Aap kiske baare me pooch rahe hain?', 'તમે કોના વિશે પૂછો છો?'), facts: people.slice(0, SHOWN).map((p) => ({ label: named(p), value: '', path: `/admin/employees/${p.emp_id}` })), more: Math.max(0, people.length - SHOWN) };
    const [p, leave, today] = await Promise.all([this.lookup.profile(who.emp_id), this.leave.getMyLeaveOverview(who.emp_id).catch(() => null), this.attendance.execute(who.emp_id).catch(() => null)]);
    const none = say('not set', 'set nahi', 'set નથી');
    const inNow = today?.leave ? say('on leave', 'leave par', 'રજા પર') : today?.check_in_at ? `${clock(today.check_in_at, today.timezone)}, ${hours(today.worked_minutes_so_far)}` : say('not in yet', 'abhi nahi aaye', 'હજી આવ્યા નથી');
    return {
      text: say(`Details of ${bold(who.name)}:`, `${bold(who.name)} ki details:`, `${bold(who.name)} ની વિગતો:`),
      facts: [
        { label: 'Employee code', value: p?.employee_code ?? none },
        { label: 'Department', value: p?.department ?? none },
        { label: 'Designation', value: p?.designation ?? none },
        { label: 'Reporting manager', value: p?.manager ?? none },
        { label: 'Joining date', value: p?.joined ? `${day(p.joined)} ${p.joined.slice(0, 4)}` : none },
        { label: say('Attendance today', 'Aaj ki attendance', 'આજની હાજરી'), value: inNow },
        ...(leave?.has_policy ? leave.balances.filter((b) => b.balance_tracked).map((b) => ({ label: b.leave_type_name as string, value: `${b.available} ${say('days left', 'din baaki', 'દિવસ બાકી')}` })) : []),
      ],
      more: 0,
      path: `/admin/employees/${who.emp_id}`,
    };
  }

  private async profile(v: Viewer, say: Say): Promise<LiveResult> {
    const p = await this.lookup.profile(v.emp_id);
    const none = say('not set', 'set nahi', 'set નથી');
    return {
      text: say('Your details in the app:', 'App me aapki details:', 'એપમાં તમારી વિગતો:'),
      facts: [
        { label: say('Name', 'Naam', 'નામ'), value: p?.name ?? none },
        { label: 'Employee code', value: p?.employee_code ?? none },
        { label: 'Department', value: p?.department ?? none },
        { label: 'Designation', value: p?.designation ?? none },
        { label: 'Reporting manager', value: p?.manager ?? none },
        { label: 'Joining date', value: p?.joined ? `${day(p.joined)} ${p.joined.slice(0, 4)}` : none },
      ],
      more: 0,
    };
  }

  // ---- For managers, Sales and Admins ----

  private async teamToday(v: Viewer, say: Say): Promise<LiveResult> {
    const t = await this.team.execute(v.emp_id, v.is_admin);
    const state = (m: (typeof t.members)[number]) => {
      if (m.state === 'on_leave') return say('on leave', 'leave par', 'રજા પર');
      if (m.state === 'not_in') return say('not in yet', 'abhi nahi aaye', 'હજી આવ્યા નથી');
      if (m.state === 'weekly_off' || m.state === 'holiday') return say('day off', 'off', 'off');
      const late = m.late_minutes > 0 ? `, ${say('late', 'late', 'મોડા')} ${hours(m.late_minutes)}` : '';
      return (m.check_in_at ? clock(m.check_in_at) : say('in', 'aaye hain', 'આવ્યા છે')) + late;
    };
    const order = { on_leave: 0, not_in: 1, working: 2, on_break: 2, done: 2, weekly_off: 3, holiday: 3 };
    const members = [...t.members].sort((a, b) => order[a.state] - order[b.state] || b.late_minutes - a.late_minutes);
    const s = t.summary;
    return {
      text: s.total
        ? say(`Of your team of ${s.total}: ${s.in} in, ${s.not_in} not in yet, ${s.on_leave} on leave, ${s.late} late.`, `Aapki ${s.total} logon ki team me: ${s.in} aaye, ${s.not_in} abhi nahi aaye, ${s.on_leave} leave par, ${s.late} late.`, `તમારી ${s.total} લોકોની team માં: ${s.in} આવ્યા, ${s.not_in} હજી આવ્યા નથી, ${s.on_leave} રજા પર, ${s.late} મોડા.`)
        : say('Nobody reports to you in the app.', 'App me aapko koi report nahi karta.', 'એપમાં તમને કોઈ report કરતું નથી.'),
      facts: members.slice(0, 15).map((m) => ({ label: m.name, value: state(m) })),
      more: Math.max(0, members.length - 15),
    };
  }

  private async managedProjects(v: Viewer, say: Say): Promise<LiveResult> {
    const m = await this.dashboard.getManagedProjects(v.emp_id);
    return {
      text: say(
        `You manage ${bold(String(m.counts.managed))} projects: ${m.overdue_tasks} overdue tasks, ${m.awaiting_approval} waiting for your approval.`,
        `Aap ${bold(String(m.counts.managed))} project manage karte hain: ${m.overdue_tasks} overdue task, ${m.awaiting_approval} approval ke liye.`,
        `તમે ${bold(String(m.counts.managed))} project manage કરો છો: ${m.overdue_tasks} overdue task, ${m.awaiting_approval} approval માટે.`,
      ),
      facts: [
        ...m.projects.slice(0, SHOWN).map((p) => ({ label: p.project_name, value: `${nice(p.project_status)}, ${p.progress}%`, path: `/projects/${p.project_id}` })),
        ...m.overdue_list.slice(0, 5).map((t) => ({ label: `${t.title}${t.assignees ? ` (${t.assignees})` : ''}`, value: this.due(t.due_date, true, say), path: `/projects/${t.project_id}?task=${t.task_id}` })),
      ],
      more: 0,
    };
  }

  private async sales(v: Viewer, say: Say): Promise<LiveResult> {
    const s = await this.dashboard.getSalesSection(v.emp_id);
    return {
      text: say(`You have ${bold(String(s.open_leads))} open leads, ${bold(String(s.follow_ups_today))} follow-ups today and ${bold(String(s.follow_ups_overdue))} overdue.`, `Aapke ${bold(String(s.open_leads))} open lead, aaj ${bold(String(s.follow_ups_today))} follow-up aur ${bold(String(s.follow_ups_overdue))} overdue hain.`, `તમારા ${bold(String(s.open_leads))} open lead, આજે ${bold(String(s.follow_ups_today))} follow-up અને ${bold(String(s.follow_ups_overdue))} overdue છે.`),
      facts: [
        { label: say('My clients', 'Mere clients', 'મારા clients'), value: String(s.my_clients) },
        { label: say('Won this month', 'Is mahine won', 'આ મહિને won'), value: String(s.won_this_month) },
        ...s.follow_ups.map((f) => ({ label: `${f.type}: ${f.company ?? f.contact ?? '-'}`, value: f.status === 'Overdue' ? this.due(ymd(Date.parse(f.follow_up_on)), true, say) : `${day(ymd(Date.parse(f.follow_up_on)))}, ${clock(f.follow_up_on)}`, path: f.lead_id ? `/sales/leads/${f.lead_id}` : '/sales/follow-ups' })),
        ...s.leads.map((l) => ({ label: l.company ?? l.contact ?? `Lead ${l.lead_id}`, value: l.lead_stage ?? 'New', path: `/sales/leads/${l.lead_id}` })),
      ],
      more: 0,
    };
  }

  private async findCompany(v: Viewer, name: string, say: Say): Promise<LiveResult> {
    const list = name.length >= 2 ? await this.lookup.companies(v, name) : [];
    if (!list.length) return this.nothing(name, say);
    return {
      text: say(`I found ${list.length} in the company list:`, `Company list me ${list.length} mili:`, `Company list માં ${list.length} મળી:`),
      facts: list.slice(0, SHOWN).map((c) => ({
        label: c.name,
        value: [c.is_client ? 'Client' : c.lead_stage ? `Lead: ${c.lead_stage}` : 'Company', c.owner].filter(Boolean).join(', '),
        path: c.lead_id ? `/sales/leads/${c.lead_id}` : `/sales/companies/${c.company_id}`,
      })),
      more: Math.max(0, list.length - SHOWN),
    };
  }

  private async companyToday(say: Say): Promise<LiveResult> {
    const a = await this.dashboard.getAdminSection();
    const t = a.attendance_today;
    return {
      text: say(`${bold(String(t.checked_in))} of ${t.active} people have clocked in today, and ${t.on_leave} are on leave.`, `Aaj ${t.active} me se ${bold(String(t.checked_in))} log clock-in kar chuke hain, aur ${t.on_leave} leave par hain.`, `આજે ${t.active} માંથી ${bold(String(t.checked_in))} લોકોએ clock-in કર્યું છે, અને ${t.on_leave} રજા પર છે.`),
      facts: [
        { label: say('Not in yet', 'Abhi nahi aaye', 'હજી આવ્યા નથી'), value: String(t.not_yet_in), path: '/attendance/dashboard' },
        { label: say('Leave requests waiting', 'Leave requests pending', 'રજાની requests બાકી'), value: String(a.leave.pending), path: '/leave?tab=management' },
        { label: say('Expenses to review', 'Expenses review ke liye', 'Expenses review માટે'), value: String(a.expenses.pending_review), path: '/expense?tab=claims' },
        { label: say('New complaints', 'Nayi complaints', 'નવી complaints'), value: String(a.complaints.new), path: '/complaints?tab=manage' },
        { label: say('Projects in progress', 'Projects in progress', 'Projects in progress'), value: String(a.projects.in_progress), path: '/projects' },
        { label: say('Overdue tasks', 'Overdue tasks', 'Overdue tasks'), value: String(a.tasks.overdue), path: '/admin/tasks' },
        { label: say('Tasks waiting for review', 'Tasks review ke liye', 'Tasks review માટે'), value: String(a.tasks.awaiting_review), path: '/admin/tasks' },
        { label: say('Open leads', 'Open leads', 'Open leads'), value: String(a.sales.open_leads), path: '/sales/leads' },
      ],
      more: 0,
    };
  }

  // ---- Shared ----

  private nothing(name: string, say: Say): LiveResult {
    const n = bold(name || '?');
    return {
      text: say(`I found nothing for ${n} among what you can open. Check the spelling, or it may not be shared with you.`, `${n} ke liye mujhe aapke access me kuch nahi mila. Spelling check karein, ya shayad wo aapke saath share nahi hai.`, `${n} માટે તમારા access માં મને કંઈ મળ્યું નહીં. Spelling તપાસો, અથવા તે તમારી સાથે share નથી.`),
      facts: [],
      more: 0,
      missing: true,
    };
  }

  /** The AI may pass on only the first name, so the question itself decides between people who share it. */
  private async onePerson(name: string, question: string): Promise<{ who: PersonRow | null; people: PersonRow[] }> {
    const wanted = name.replace(/\s*\(.*$/, '');
    const people = wanted.length >= 2 ? await this.lookup.people(wanted) : [];
    const low = wanted.toLowerCase();
    const asked = question.toLowerCase();
    const rules: Array<(p: PersonRow) => boolean> = [
      (p) => Boolean(p.code) && `${asked} ${name.toLowerCase()}`.includes(`(${p.code!.toLowerCase()})`),
      (p) => asked.includes(p.name.toLowerCase()),
      (p) => p.name.toLowerCase() === low,
      (p) => p.name.toLowerCase().split(/\s+/).includes(low),
      () => true,
    ];
    for (const rule of rules) {
      const hits = people.filter(rule);
      if (hits.length) return { who: hits.length === 1 ? hits[0] : null, people: hits };
    }
    return { who: null, people };
  }

  /** The one project that is meant, or the answer that asks which one. */
  private async oneProject(v: Viewer, name: string, say: Say): Promise<ProjectRow | LiveResult> {
    const key = (s: string | null) => (s ?? '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
    const n = key(name);
    if (n.length < 2) return this.nothing(name, say);
    const all = await this.lookup.projects(v);
    const exact = all.filter((p) => [p.project_name, p.project_key, p.project_no].some((x) => key(x) === n));
    const near = exact.length ? exact : all.filter((p) => key(p.project_name).includes(n));
    const hits = near.length ? near : all.filter((p) => n.split(' ').every((w) => key(p.project_name).includes(w)) || (key(p.project_name).length >= 4 && n.includes(key(p.project_name))));
    if (hits.length === 1) return hits[0];
    if (!hits.length) return this.nothing(name, say);
    return { text: say('Which project do you mean?', 'Kaunsa project?', 'કયો project?'), facts: hits.slice(0, SHOWN).map((p) => this.projectFact(p, say)), more: Math.max(0, hits.length - SHOWN) };
  }

  /** Tasks the viewer may see, through the same search as the Issues page. */
  private async tasks(v: Viewer, criteria: Record<string, unknown>, filters: WorkFilter[]): Promise<{ items: Work[]; total: number }> {
    const wanted = STAGE_OF.filter(([f]) => filters.includes(f)).map(([, s]) => s);
    const today = ymd();
    const q: Record<string, unknown> = { ...criteria, sort_by: 'due_date', sort_dir: 'asc', page_size: 20 };
    if (filters.includes('story')) q.issue_type = 'story';
    const priority = filters.find((f) => f in { critical: 1, high: 1, medium: 1, low: 1 });
    if (priority) q.priority = priority;
    if (filters.includes('overdue')) q.due_to = ymd(Date.now() - 86400_000);
    else if (filters.includes('today')) Object.assign(q, { due_from: today, due_to: today });
    else if (filters.includes('week')) Object.assign(q, { due_from: today, due_to: endOfWeek() });
    const pages = await Promise.all((wanted.length ? wanted : OPEN_STAGES).map((stage) => this.issues.execute({ rawQuery: { ...q, stage }, actorEmpId: v.emp_id })));
    const items = pages.flatMap((p) => p.items.map(fromIssue)).sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'));
    return { items, total: pages.reduce((n, p) => n + p.total, 0) };
  }

  private projectFact(p: ProjectRow, say: Say): LiveFact {
    const open = !['delivered', 'cancelled'].includes(p.status);
    return { label: p.project_name, value: [nice(p.status), progress(p), p.deadline ? this.due(p.deadline, open, say) : ''].filter(Boolean).join(', '), path: `/projects/${p.project_id}` };
  }

  private due(d: string, open: boolean, say: Say): string {
    const today = ymd();
    if (open && d < today) return `${say('overdue', 'late', 'મોડું')}, ${day(d)}`;
    return d === today ? say('due today', 'aaj due', 'આજે due') : `${say('due', 'due', 'due')} ${day(d)}`;
  }

  private when(status: string, due: string | null, open: boolean, say: Say): string {
    return due ? `${status}, ${this.due(due, open, say)}` : status;
  }

  private rows(items: Work[], say: Say, total = items.length, withPerson = false): { facts: LiveFact[]; more: number } {
    return {
      facts: items.slice(0, SHOWN).map((w) => ({ label: `${w.code} ${w.title}${withPerson && w.who ? ` (${w.who})` : ''}`, value: this.when(nice(w.status), w.due, !closed(w), say), path: pathOf(w) })),
      more: Math.max(0, total - SHOWN),
    };
  }
}

type Say = (en: string, hi: string, gu: string) => string;

const STAGE_OF: Array<[WorkFilter, string]> = [['not_started', 'assigned'], ['in_progress', 'in_progress'], ['in_qa', 'in_qa'], ['hold', 'hold'], ['approval', 'requested'], ['done', 'completed']];
const BUG_STATUS: Partial<Record<WorkFilter, string[]>> = { not_started: ['new', 'open', 'ready_for_dev'], in_progress: ['dev_in_progress'], in_qa: ['ready_for_qa', 'qa_in_progress'], approval: ['new', 'open'], done: ['done', 'not_a_bug'] };
const PRIORITIES: WorkFilter[] = ['critical', 'high', 'medium', 'low'];

/** With the code, because two people can have the same name. */
const named = (p: PersonRow) => (p.code ? `${p.name} (${p.code})` : p.name);
const closed = (w: Work) => ['completed', 'done', 'not_a_bug'].includes(w.status);
const label = (filters: WorkFilter[]) =>
  filters.map((f) => ({ today: 'due today', week: 'due this week', not_started: 'not started', in_progress: 'in progress', in_qa: 'in QA', hold: 'on hold', approval: 'waiting for approval', story: 'story' })[f as string] ?? f).join(', ');
const progress = (p: ProjectRow) => `${p.tasks ? Math.round((p.done / p.tasks) * 100) : 0}%`;
const endOfWeek = () => {
  const now = Date.now();
  const weekDay = new Date(now + TZ_MS).getUTCDay();
  return ymd(now + ((7 - weekDay) % 7) * 86400_000);
};
const pathOf = (w: { kind: 'task' | 'bug'; id: number; project_id: number | null }) =>
  w.kind === 'bug' ? `/my-tasks?tab=bugs&bug=${w.id}` : w.project_id ? `/projects/${w.project_id}?task=${w.id}` : `/my-tasks?task=${w.id}`;

const inTime = (due: string | null, filters: WorkFilter[]) => {
  if (!filters.some((f) => f === 'overdue' || f === 'today' || f === 'week')) return true;
  if (!due) return false;
  const today = ymd();
  return (filters.includes('overdue') && due < today) || (filters.includes('today') && due === today) || (filters.includes('week') && due >= today && due <= endOfWeek());
};
const ofPriority = (p: string, filters: WorkFilter[]) => !filters.some((f) => PRIORITIES.includes(f)) || filters.includes(p as WorkFilter);

const keep = (items: Work[], filters: WorkFilter[]) => {
  const stages = STAGE_OF.filter(([f]) => filters.includes(f)).map(([, s]) => s);
  return items.filter((w) => (!stages.length || stages.includes(w.status)) && inTime(w.due, filters) && ofPriority(w.priority, filters));
};
const keepBugs = (bugs: BugRow[], filters: WorkFilter[]) => {
  const statuses = filters.flatMap((f) => BUG_STATUS[f] ?? []);
  const hold = filters.includes('hold');
  return bugs.filter((b) => (!(statuses.length || hold) || statuses.includes(b.status) || (hold && b.on_hold)) && inTime(b.due_date, filters) && ofPriority(b.priority, filters));
};

const fromBug = (b: BugRow): Work => ({
  kind: 'bug', id: b.bug_id, code: b.bug_code, title: short(b.title), status: b.on_hold ? 'hold' : b.status, priority: b.priority, due: b.due_date,
  project_id: b.project_id, project: b.project_name, who: b.assigned_name, tester: b.tester_name, reporter: b.reporter_name,
});
const fromIssue = (t: IssueSearchItem): Work => ({
  kind: 'task', id: t.task_id, code: t.task_code, title: short(t.title), status: t.stage, priority: t.priority, due: t.due_date?.slice(0, 10) ?? null, project_id: t.project_id, project: t.project_name,
  who: t.assignees.map((a) => a.name).join(', ') || null, tester: t.qa_assignee_name, reporter: t.reporter_name, sprint: t.sprint_name,
});
const fromMine = (t: { task_id: number; task_code: string; title: string; stage: string; priority: string; due_date: string | null; project_id: number | null; project_name: string | null }): Work => ({
  kind: 'task', id: t.task_id, code: t.task_code, title: short(t.title), status: t.stage, priority: t.priority, due: t.due_date, project_id: t.project_id, project: t.project_name, who: null, tester: null, reporter: null,
});
