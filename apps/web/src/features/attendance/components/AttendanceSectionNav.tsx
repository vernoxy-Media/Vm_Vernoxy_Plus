import React from 'react';
import { Link } from 'react-router-dom';
import { useOpenTabInView } from '../hooks/use-open-tab-in-view';
import { BarChart3, CalendarRange, CheckCircle2, ClipboardCheck, Clock, TimerOff, Users } from 'lucide-react';

export type AttendanceSection = 'me' | 'team' | 'approvals' | 'roster' | 'penalties' | 'analytics' | 'register';

/** The sub-pages of Attendance, the same on every one of them. A person sees only what they may open. */
export const AttendanceSectionNav: React.FC<{
  active: AttendanceSection;
  isAdmin: boolean;
  hasTeam: boolean;
  canApprove: boolean;
  waiting?: number;
}> = ({ active, isAdmin, hasTeam, canApprove, waiting }) => {
  const items: Array<{ id: AttendanceSection; label: string; to: string; icon: React.ElementType; show: boolean; count?: number }> = [
    { id: 'me', label: 'My Attendance', to: '/attendance', icon: Clock, show: true },
    { id: 'team', label: 'My Team', to: '/attendance?tab=team', icon: Users, show: hasTeam },
    { id: 'approvals', label: 'Approvals', to: '/attendance?tab=approvals', icon: CheckCircle2, show: canApprove, count: waiting },
    { id: 'roster', label: 'Shift Roster', to: '/attendance?tab=roster', icon: CalendarRange, show: isAdmin || hasTeam },
    { id: 'register', label: 'Attendance Register', to: '/attendance/register', icon: ClipboardCheck, show: isAdmin },
    { id: 'penalties', label: 'Penalties', to: '/attendance?tab=penalties', icon: TimerOff, show: isAdmin },
    { id: 'analytics', label: 'Analytics', to: '/attendance?tab=analytics', icon: BarChart3, show: isAdmin },
  ];
  const row = useOpenTabInView<HTMLDivElement>([active, isAdmin, hasTeam, canApprove]);
  return (
    <nav aria-label="Attendance sections" className="border-b border-slate-200">
      <div ref={row} className="-mb-px flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.filter((i) => i.show).map(({ id, label, to, icon: Icon, count }) => (
          <Link
            key={id}
            to={to}
            id={`attendance-tab-${id}`}
            aria-current={active === id ? 'page' : undefined}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-3 text-[13px] font-semibold transition-colors ${
              active === id ? 'border-[color:var(--ac-main,#5B4CF8)] text-[color:var(--ac-main,#5B4CF8)]' : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
            {Boolean(count) && <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">{count}</span>}
          </Link>
        ))}
      </div>
    </nav>
  );
};
