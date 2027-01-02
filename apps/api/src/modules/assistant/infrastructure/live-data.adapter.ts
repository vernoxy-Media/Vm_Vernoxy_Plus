import { Injectable } from '@nestjs/common';
import { GetTodayAttendanceUseCase } from '../../attendance/public-api';
import { HomeDashboardRepositoryPort } from '../../home-dashboard/public-api';
import { LeaveService } from '../../leave/public-api';
import type { LiveDataPort, LiveResult } from '../application/ports';
import type { Lang, LiveTool } from '../domain/help-topic';

const T = {
  days: { en: 'days left', hi: 'din baaki', gu: 'દિવસ બાકી' },
  waiting: { en: 'waiting for approval', hi: 'approval me', gu: 'મંજૂરીમાં' },
  noLimit: { en: 'no fixed limit', hi: 'koi fixed limit nahi', gu: 'નક્કી મર્યાદા નથી' },
  noPolicy: { en: 'No leave policy is set for you yet. Ask your Admin.', hi: 'Aapke liye abhi leave policy set nahi hai. Admin se poochein.', gu: 'તમારા માટે હજી leave policy set નથી. Admin ને પૂછો.' },
  clockIn: { en: 'Clock-in', hi: 'Clock-in', gu: 'Clock-in' },
  clockOut: { en: 'Clock-out', hi: 'Clock-out', gu: 'Clock-out' },
  worked: { en: 'Worked', hi: 'Kaam kiya', gu: 'કામ કર્યું' },
  breaks: { en: 'Breaks', hi: 'Break', gu: 'Break' },
  onLeave: { en: 'Leave', hi: 'Leave', gu: 'રજા' },
  holiday: { en: 'Holiday', hi: 'Holiday', gu: 'Holiday' },
  notYet: { en: 'not yet', hi: 'abhi nahi', gu: 'હજી નહીં' },
  today: { en: 'due today', hi: 'aaj due', gu: 'આજે due' },
  overdue: { en: 'overdue', hi: 'late', gu: 'મોડું' },
  due: { en: 'due', hi: 'due', gu: 'due' },
  noDate: { en: 'no due date', hi: 'due date nahi', gu: 'due date નથી' },
} satisfies Record<string, Record<Lang, string>>;

const SHOWN = 6;
const day = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const hours = (min: number) => `${Math.floor(min / 60)}h ${Math.round(min % 60)}m`;

/** Reads through the services the pages use, with the signed-in person's own id. Nothing here can look up somebody else. */
@Injectable()
export class LiveDataAdapter implements LiveDataPort {
  constructor(
    private readonly leave: LeaveService,
    private readonly today: GetTodayAttendanceUseCase,
    private readonly dashboard: HomeDashboardRepositoryPort,
  ) {}

  async read(tool: LiveTool, empId: number, lang: Lang): Promise<LiveResult> {
    if (tool === 'leave_balance') {
      const o = await this.leave.getMyLeaveOverview(empId);
      if (!o.has_policy) return { facts: [{ label: T.noPolicy[lang], value: '' }], more: 0 };
      const facts = o.balances.map((b) => ({
        label: b.leave_type_name as string,
        value: (b.balance_tracked ? `${b.available} ${T.days[lang]}` : T.noLimit[lang]) + (b.pending > 0 ? ` (${b.pending} ${T.waiting[lang]})` : ''),
      }));
      return { facts, more: 0 };
    }
    if (tool === 'leave_requests') {
      const { requests } = await this.leave.getMyLeaveOverview(empId);
      return {
        facts: requests.slice(0, 5).map((r) => ({ label: `${r.leave_type_name}, ${day(r.from_date)}${r.to_date !== r.from_date ? ` - ${day(r.to_date)}` : ''}`, value: r.status_label })),
        more: Math.max(0, requests.length - 5),
      };
    }
    if (tool === 'my_tasks') {
      const tasks = await this.dashboard.getMyTasks(empId, 50);
      const when = (t: (typeof tasks)[number]) => {
        if (t.bucket === 'today') return T.today[lang];
        if (!t.due_date) return T.noDate[lang];
        return `${t.bucket === 'overdue' ? T.overdue[lang] : T.due[lang]}, ${day(t.due_date)}`;
      };
      return { facts: tasks.slice(0, SHOWN).map((t) => ({ label: `${t.task_code} ${t.title}`, value: when(t) })), more: Math.max(0, tasks.length - SHOWN) };
    }
    const a = await this.today.execute(empId);
    const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: a.timezone }) : T.notYet[lang]);
    const facts = [
      { label: T.clockIn[lang], value: time(a.check_in_at) },
      { label: T.clockOut[lang], value: time(a.check_out_at) },
      { label: T.worked[lang], value: hours(a.worked_minutes_so_far) },
      { label: T.breaks[lang], value: hours(a.break_minutes_so_far) },
    ];
    if (a.leave) facts.push({ label: T.onLeave[lang], value: a.leave.type_name });
    if (a.holiday_name) facts.push({ label: T.holiday[lang], value: a.holiday_name });
    return { facts, more: 0 };
  }
}
