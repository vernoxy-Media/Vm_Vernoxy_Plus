import React, { useState, useEffect, useRef } from 'react';
import {
  Briefcase,
  ChevronDown,
  Clock3,
  Coffee,
  FileText,
  Home,
  MapPin,
  Timer,
  Utensils,
  User,
  MessageSquare,
  LogIn,
  LogOut,
} from 'lucide-react';
import type { TodayAttendanceData, BreakOption, DayRecord } from '../types/attendance.types';
import type { WorkMode } from '../api/attendance.api';
import type { RequestKind, RequestPolicy } from '../types/work-requests.types';
import { KIND_LABEL } from '../utils/work-requests';
import { PanelCard } from './AttendanceMetricsOverview';
import { Spinner } from '@/shared/ui/Loader';

export interface AttendanceActionsCardProps {
  today: TodayAttendanceData;
  isPending: boolean;
  onPunchIn: (mode?: WorkMode) => Promise<any>;
  /** The rules for requests and where I am approved to work from today */
  policy?: RequestPolicy;
  /** Today in the attendance log */
  record?: DayRecord;
  onRequest: (kind: RequestKind) => void;
  onChangeWorkMode: (mode: WorkMode) => Promise<any>;
  onOpenPolicy?: () => void;
  onPunchOut: () => Promise<any>;
  onResumeWork: () => Promise<any>;
  onStartBreak: (breakType?: string, reason?: string) => Promise<any>;
  onResumeBreak: () => Promise<any>;
  onRegularize?: () => void;
}

const BREAK_OPTIONS: Array<{
  id: BreakOption;
  label: string;
  hint: string;
  icon: React.ElementType;
  /** Soft tint behind the icon so each kind of break is recognised at a glance */
  tint: string;
}> = [
  { id: 'Tea Break', label: 'Tea Break', hint: 'A quick breather', icon: Coffee, tint: 'bg-amber-50 text-amber-600' },
  { id: 'Lunch Break', label: 'Lunch Break', hint: 'Meal time', icon: Utensils, tint: 'bg-orange-50 text-orange-600' },
  { id: 'Personal Break', label: 'Personal Break', hint: 'Step away for a moment', icon: User, tint: 'bg-sky-50 text-sky-600' },
  { id: 'Other Break', label: 'Other Break', hint: 'Anything else', icon: MessageSquare, tint: 'bg-violet-50 text-violet-600' },
];

export const AttendanceActionsCard: React.FC<AttendanceActionsCardProps> = ({
  today,
  isPending,
  onPunchIn,
  onPunchOut,
  onResumeWork,
  onStartBreak,
  onResumeBreak,
  onRegularize,
  policy,
  record,
  onRequest,
  onChangeWorkMode,
  onOpenPolicy,
}) => {
  const [now, setNow] = useState(new Date());
  const clockedIn = Boolean(today.punched_in_at);
  const place = clockedIn ? record?.check_in_mode : policy?.today_place ? { wfh: 'Work From Home', remote: 'Remote', on_duty: 'On Duty' }[policy.today_place as 'wfh'] : null;
  const waiting = record?.requests?.find((r) => r.status === 'pending' && r.kind !== 'overtime');
  /** Allowed to work from there today without asking first */
  const mayWork = (kind: 'wfh' | 'remote') => Boolean(policy && (!policy.rules[kind].needs_approval || policy.today_place === kind));
  const workFrom = (kind: 'wfh' | 'remote') => {
    if (!mayWork(kind)) return onRequest(kind);
    return void (clockedIn ? onChangeWorkMode(kind) : onPunchIn(kind));
  };
  const [breakDropdownOpen, setBreakDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Live ticking clock
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Close dropdown on outside click or Escape
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setBreakDropdownOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setBreakDropdownOpen(false);
    }
    if (breakDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKey);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [breakDropdownOpen]);

  const h12 = String(now.getHours() % 12 || 12).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  const ampm = now.getHours() >= 12 ? 'PM' : 'AM';

  // Format Date: e.g. Sat, Nov 21, 2026
  const dateFormatted = now.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  // One tap on the red button only asks; a second tap within a few seconds clocks out. A clock-out by mistake used to
  // end the day with no way back.
  const [confirmOut, setConfirmOut] = useState(false);
  useEffect(() => {
    if (!confirmOut) return;
    const t = window.setTimeout(() => setConfirmOut(false), 6000);
    return () => window.clearTimeout(t);
  }, [confirmOut]);

  const isWorking = today.state === 'working';
  const isOnBreak = today.state === 'on_break';
  // Clocked out: there is one clock-in per day, so offering "Web Clock-in" again could only fail with a 409
  const isDone = today.state === 'done';

  const handleSelectBreak = (type: BreakOption) => {
    setBreakDropdownOpen(false);
    onStartBreak(type);
  };

  const btnBase =
    'inline-flex min-h-[40px] items-center justify-center gap-2 rounded-md px-4 text-[13px] font-semibold transition disabled:opacity-50 whitespace-nowrap cursor-pointer';
  const accentBtn = `${btnBase} bg-[color:var(--ac-main,#5B4CF8)] text-white hover:bg-[color:var(--ac-dark,#4338CA)]`;
  const redBtn = `${btnBase} bg-rose-600 text-white hover:bg-rose-700`;
  const softBtn = `${btnBase} bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:cursor-not-allowed`;

  const primary = isOnBreak ? (
    <button
      type="button"
      disabled
      title="You cannot clock out while on break. Please resume work first."
      className={`${btnBase} bg-slate-100 text-slate-400 cursor-not-allowed`}
    >
      Clock-out
    </button>
  ) : isDone ? (
    <button
      type="button"
      disabled={isPending}
      onClick={() => void onResumeWork()}
      title="Still working? This opens today again. The time since you clocked out is counted as a break."
      className={accentBtn}
    >
      {isPending ? <Spinner className="h-4 w-4" /> : <LogIn className="h-4 w-4" />}
      Resume work
    </button>
  ) : isWorking && confirmOut ? (
    <div className="flex items-center gap-2">
      <button
        type="button"
        disabled={isPending}
        onClick={() => {
          setConfirmOut(false);
          void onPunchOut();
        }}
        className={redBtn}
      >
        <LogOut className="h-4 w-4" />
        Yes, clock out
      </button>
      <button type="button" onClick={() => setConfirmOut(false)} className={softBtn}>
        Keep working
      </button>
    </div>
  ) : (
    <button
      type="button"
      disabled={isPending}
      onClick={() => (isWorking ? setConfirmOut(true) : onPunchIn())}
      className={isWorking ? redBtn : accentBtn}
    >
      {isPending ? <Spinner className="h-4 w-4" /> : isWorking ? <LogOut className="h-4 w-4" /> : <LogIn className="h-4 w-4" />}
      {isWorking ? 'Web Clock-out' : 'Web Clock-in'}
    </button>
  );

  const placeText = place === 'Work From Home' ? 'working from home' : place === 'Remote' ? 'working remotely' : place === 'On Duty' ? 'on duty' : 'in office';
  const statusText = isOnBreak ? 'On break' : isWorking ? placeText[0].toUpperCase() + placeText.slice(1) : isDone ? 'Clocked out' : 'Not clocked in yet';
  const time = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

  const links: Array<{ key: string; label: string; icon: React.ElementType; onClick: () => void }> = [];
  if (onRegularize) links.push({ key: 'forgot', label: 'Forgot to clock in/out', icon: Clock3, onClick: onRegularize });
  if (policy && !isDone) {
    if (clockedIn && (place === 'Work From Home' || place === 'Remote')) links.push({ key: 'office', label: 'Switch to office', icon: Briefcase, onClick: () => void onChangeWorkMode('office') });
    if (policy.rules.wfh.enabled && place !== 'Work From Home') links.push({ key: 'wfh', label: 'Work From Home', icon: Home, onClick: () => workFrom('wfh') });
    if (policy.rules.remote.enabled && place !== 'Remote') links.push({ key: 'remote', label: clockedIn ? 'Work remotely' : 'Remote Clock-in', icon: MapPin, onClick: () => workFrom('remote') });
  }
  if (policy?.rules.on_duty.enabled && place !== 'On Duty') links.push({ key: 'duty', label: 'On Duty', icon: Briefcase, onClick: () => onRequest('on_duty') });
  if (policy?.rules.partial_day.enabled) links.push({ key: 'partial', label: 'Partial Day', icon: Timer, onClick: () => onRequest('partial_day') });
  if (onOpenPolicy) links.push({ key: 'policy', label: 'Attendance Policy', icon: FileText, onClick: onOpenPolicy });

  return (
    <PanelCard id="attendance-actions-card" label="Actions">
      <div className="flex flex-1 flex-col gap-5 sm:flex-row sm:justify-between">
        <div className="min-w-0">
          <p className="whitespace-nowrap leading-none text-slate-900">
            <span className="text-[32px] font-semibold tabular-nums tracking-tight">{h12}:{minutes}</span>
            <span className="ml-1 text-sm tabular-nums text-slate-500">:{seconds} {ampm}</span>
          </p>
          <p className="mt-1.5 text-xs text-slate-500">{dateFormatted}</p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {primary}
            {isOnBreak ? (
              <button type="button" disabled={isPending} onClick={() => onResumeBreak()} className={softBtn}>
                Resume Work
              </button>
            ) : (
              <div className="relative" ref={dropdownRef}>
                <button
                  type="button"
                  disabled={!isWorking || isPending}
                  onClick={() => setBreakDropdownOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={breakDropdownOpen}
                  className={`${softBtn} ${breakDropdownOpen ? 'bg-slate-200' : ''} disabled:opacity-40`}
                >
                  Break
                  <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${breakDropdownOpen ? 'rotate-180' : ''}`} />
                </button>
                {breakDropdownOpen && (
                  <div
                    role="menu"
                    aria-label="Select break"
                    className="absolute left-0 top-full z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] origin-top-left rounded-2xl bg-white p-1.5 shadow-2xl shadow-slate-900/25 ring-1 ring-slate-900/10 animate-in fade-in zoom-in-95"
                  >
                    <div className="px-2.5 pb-1 pt-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Select break</div>
                    {BREAK_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="menuitem"
                          onClick={() => handleSelectBreak(opt.id)}
                          className="group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none cursor-pointer"
                        >
                          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${opt.tint}`}>
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-[13px] font-semibold leading-tight text-slate-800">{opt.label}</span>
                            <span className="block text-[11px] leading-tight text-slate-400">{opt.hint}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <p className="mt-3 text-xs text-slate-600">
            <span className="font-medium text-slate-800">{statusText}</span>
            {today.punched_in_at && <> · in {time(today.punched_in_at)}</>}
            {today.punched_out_at && <> · out {time(today.punched_out_at)}</>}
          </p>
          {waiting && <p className="mt-1 text-xs text-amber-700">{KIND_LABEL[waiting.kind]} request {waiting.request_no} is waiting for approval.</p>}
        </div>

        <ul className="grid grid-cols-2 gap-x-4 sm:block sm:shrink-0">
          {links.map(({ key, label, icon: Icon, onClick }) => (
            <li key={key}>
              <button type="button" disabled={isPending} onClick={onClick} className="inline-flex min-h-[36px] items-center gap-2 text-left text-[13px] text-[color:var(--ac-main,#5B4CF8)] hover:underline disabled:opacity-50 cursor-pointer">
                <Icon className="h-4 w-4 shrink-0" />
                {label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </PanelCard>
  );
};
