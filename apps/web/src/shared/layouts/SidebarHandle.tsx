import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/** Whether a left menu is folded, remembered in this browser. */
export function useSidebarCollapsed(name: 'app' | 'project'): [boolean, () => void] {
  const key = `pulse:sidebar-collapsed:${name}`;
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  });
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(key, next ? '1' : '0');
    } catch {
      /* private window: the choice lasts until the page closes */
    }
  };
  return [collapsed, toggle];
}

/** Jira's round button on the edge of a left menu that folds it away. */
export const SidebarHandle: React.FC<{ collapsed: boolean; onToggle: () => void }> = ({ collapsed, onToggle }) => {
  const Icon = collapsed ? ChevronRight : ChevronLeft;
  const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
  return (
    <button
      type="button"
      id="sidebar-collapse-button"
      onClick={onToggle}
      aria-label={label}
      title={label}
      className="absolute -right-3 top-5 z-10 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-white text-[#42526E] shadow-[0_0_0_1px_rgba(9,30,66,0.08),0_2px_4px_1px_rgba(9,30,66,0.12)] transition-colors hover:bg-[color:var(--ac-main,#0052CC)] hover:text-white"
    >
      <Icon className="h-4 w-4" />
    </button>
  );
};
