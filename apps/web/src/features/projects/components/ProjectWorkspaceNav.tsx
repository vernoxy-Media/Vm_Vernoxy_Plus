import React, { useEffect, useRef } from 'react';
import { SidebarHandle, useSidebarCollapsed } from '@/shared/layouts/SidebarHandle';

export interface WorkspaceNavItem {
  id: string;
  label: string;
  icon: React.ElementType;
  badge?: number;
}

export interface WorkspaceNavGroup {
  title: string;
  items: WorkspaceNavItem[];
}

interface ProjectWorkspaceNavProps {
  projectName: string;
  projectKey: string;
  subtitle?: string;
  groups: WorkspaceNavGroup[];
  activeId: string;
  onSelect: (id: string) => void;
}

export const ProjectTile: React.FC<{ name: string; className?: string }> = ({ name, className = 'h-8 w-8 text-[15px]' }) => (
  <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-[3px] bg-[#6554C0] font-bold text-white ${className}`}>
    {(name.trim()[0] || 'P').toUpperCase()}
  </span>
);

/**
 * Jira's project navigation: a menu on the left with grouped sections that folds to icons on large
 * screens, and a row of scrollable tabs on phones and tablets.
 */
export const ProjectWorkspaceNav: React.FC<ProjectWorkspaceNavProps> = ({ projectName, projectKey, subtitle, groups, activeId, onSelect }) => {
  const [collapsed, toggle] = useSidebarCollapsed('project');
  const tabs = useRef<HTMLDivElement>(null);

  // On a phone the open view may be far along the row of tabs
  useEffect(() => {
    const row = tabs.current;
    const on = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && on) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.clientWidth) / 2;
  }, [activeId]);

  return (
    <>
      <aside className={`relative hidden shrink-0 border-r border-[#DFE1E6] bg-white transition-[width] duration-200 lg:block ${collapsed ? 'w-14' : 'w-60'}`} aria-label="Project navigation">
        <SidebarHandle collapsed={collapsed} onToggle={toggle} />
        <div className="flex h-full flex-col gap-4 overflow-y-auto px-2 pb-4 pt-6 [scrollbar-width:thin]">
          <div className={`flex items-center gap-3 ${collapsed ? 'justify-center' : 'px-2 pr-4'}`}>
            <ProjectTile name={projectName} />
            <div className={collapsed ? 'sr-only' : 'min-w-0'}>
              <h2 className="truncate text-[14px] font-semibold leading-5 text-[#42526E]" title={projectName}>{projectName}</h2>
              <p className="truncate text-[12px] leading-4 text-[#5E6C84] first-letter:uppercase">{subtitle ? `${projectKey} · ${subtitle}` : projectKey}</p>
            </div>
          </div>

          {groups.map((group) => (
            <nav key={group.title} aria-label={group.title} className={collapsed ? 'border-t border-[#DFE1E6] pt-2' : ''}>
              {!collapsed && <p className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-[0.04em] text-[#5E6C84]">{group.title}</p>}
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const on = item.id === activeId;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => onSelect(item.id)}
                        aria-current={on ? 'page' : undefined}
                        aria-label={collapsed ? item.label : undefined}
                        title={collapsed ? item.label : undefined}
                        className={`relative flex h-9 w-full cursor-pointer items-center gap-3 rounded-[3px] text-left text-[14px] font-medium transition-colors ${collapsed ? 'justify-center' : 'px-3'} ${
                          on ? 'bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-main,#0052CC)]' : 'text-[#42526E] hover:bg-[rgba(9,30,66,0.06)]'
                        }`}
                      >
                        {on && <span aria-hidden className="absolute -left-2 bottom-2 top-2 w-1 rounded-r-[2px] bg-[color:var(--ac-main,#0052CC)]" />}
                        <Icon className="h-[18px] w-[18px] shrink-0" />
                        {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                        {!collapsed && Boolean(item.badge) && (
                          <span className={`rounded-full px-1.5 text-[12px] font-semibold ${on ? 'bg-white/70' : 'bg-[#DFE1E6] text-[#42526E]'}`}>{item.badge}</span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
          ))}
        </div>
      </aside>

      {/* Phones and tablets: tabs */}
      <nav className="shrink-0 border-b border-[#DFE1E6] bg-white lg:hidden" aria-label="Project navigation">
        <div ref={tabs} className="relative flex overflow-x-auto px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {groups.flatMap((g) => g.items).map((item) => {
            const Icon = item.icon;
            const on = item.id === activeId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                aria-current={on ? 'page' : undefined}
                className={`flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-[14px] font-medium transition-colors ${on ? 'border-[color:var(--ac-main,#0052CC)] text-[color:var(--ac-main,#0052CC)]' : 'border-transparent text-[#42526E] hover:bg-[rgba(9,30,66,0.04)]'}`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
                {Boolean(item.badge) && <span className="rounded-full bg-[#DFE1E6] px-1.5 text-[12px] font-semibold text-[#42526E]">{item.badge}</span>}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
