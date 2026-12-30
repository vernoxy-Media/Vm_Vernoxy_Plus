import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LayoutGrid, ListTree, Search, type LucideIcon } from 'lucide-react';
import type { MeResponseDto } from '@vernoxy-pulse/api-client';
import { SETTINGS_MAIN_GROUPS, getSettingsSectionGroups } from '@/features/settings/settings.registry';
import { childIcon, type NavEntry } from './admin-nav';

interface PanelLink {
  name: string;
  path: string;
  icon: LucideIcon;
  active: boolean;
}

interface PanelGroup {
  key: string;
  title: string;
  icon: LucideIcon;
  links: PanelLink[];
}

const Group: React.FC<{ group: PanelGroup }> = ({ group }) => (
  <section aria-label={group.title} className="mb-4 break-inside-avoid">
    <h3 className="flex items-center gap-1.5 px-2 pb-1 text-[11px] font-bold uppercase tracking-[0.04em] text-[#5E6C84]">
      <group.icon className="h-3.5 w-3.5" /> {group.title}
    </h3>
    <ul>
      {group.links.map((l) => (
        <li key={l.path}>
          <Link
            to={l.path}
            aria-current={l.active ? 'page' : undefined}
            className={`flex min-h-9 items-center gap-2.5 rounded-[3px] px-2 py-1.5 text-[14px] focus-visible:outline-2 focus-visible:outline-[#4C9AFF] ${
              l.active ? 'bg-[color:var(--ac-50,#DEEBFF)] font-medium text-[color:var(--ac-main,#0052CC)]' : 'text-[#172B4D] hover:bg-[#F4F5F7]'
            }`}
          >
            <l.icon className="h-4 w-4 shrink-0 opacity-70" />
            <span className="min-w-0 truncate">{l.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  </section>
);

/** What the Admin menu of the top bar opens: every admin page, and every master list of the settings, with one search over both. */
export const AdminMenuPanel: React.FC<{ user: MeResponseDto; entries: NavEntry[] }> = ({ user, entries }) => {
  const { pathname, search } = useLocation();
  const [tab, setTab] = useState<'pages' | 'masters'>(pathname.startsWith('/admin/settings') ? 'masters' : 'pages');
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();

  const single = entries.filter((e) => !e.children);
  const pages: PanelGroup[] = entries
    .filter((e) => e.children)
    .map((e) => ({
      key: e.idKey,
      title: e.name,
      icon: e.icon,
      links: e.children!.map((c) => ({ name: c.name, path: c.path, icon: childIcon(c.idKey, e.icon), active: c.isActive(pathname, search) })),
    }));
  if (single.length > 0) {
    pages.push({
      key: 'more',
      title: 'More',
      icon: LayoutGrid,
      links: single.map((e) => ({ name: e.name, path: e.path, icon: e.icon, active: e.isActive(pathname, search) })),
    });
  }

  const sections = getSettingsSectionGroups(user);
  // Resetting test data stays on the Settings page: it is no master list
  const masters: PanelGroup[] = SETTINGS_MAIN_GROUPS.filter((g) => g.id !== 'Test data' && sections[g.id]?.length).map((g) => ({
    key: `master-${g.id}`,
    title: g.name,
    icon: g.icon,
    links: sections[g.id]!.map((s) => ({ name: s.label, path: s.path, icon: s.icon, active: pathname === s.path })),
  }));

  const matching = (groups: PanelGroup[], suffix = '') =>
    groups
      .map((g) => ({ ...g, title: g.title + suffix, links: g.title.toLowerCase().includes(needle) ? g.links : g.links.filter((l) => l.name.toLowerCase().includes(needle)) }))
      .filter((g) => g.links.length > 0);
  const shown = needle ? [...matching(pages), ...matching(masters, ' masters')] : tab === 'pages' ? pages : masters;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-2 border-b border-[#DFE1E6] p-3 sm:flex-row sm:items-center">
        <div role="group" aria-label="Show" className="flex rounded-[3px] bg-[#EBECF0] p-0.5">
          {([['pages', 'Admin pages', LayoutGrid], ['masters', 'Masters', ListTree]] as const).map(([key, label, Icon]) => {
            const on = !needle && tab === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setTab(key);
                  setQuery('');
                }}
                className={`flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[3px] px-3 text-[14px] font-medium transition-colors ${
                  on ? 'bg-white text-[color:var(--ac-main,#0052CC)] shadow-sm' : 'text-[#42526E] hover:text-[#172B4D]'
                }`}
              >
                <Icon className="h-4 w-4" /> {label}
              </button>
            );
          })}
        </div>
        <div className="relative sm:ml-auto sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5E6C84]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search admin and masters"
            aria-label="Search admin and masters"
            className="h-9 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] pl-8 pr-2 text-[14px] text-[#172B4D] placeholder:text-[#7A869A] focus:border-[color:var(--ac-400,#4C9AFF)] focus:bg-white focus:outline-none"
          />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-4">
        {shown.length === 0 ? (
          <p className="px-2 pb-6 pt-2 text-center text-[14px] text-[#5E6C84]">Nothing matches “{query.trim()}”.</p>
        ) : (
          <div className="gap-4 sm:columns-2 lg:columns-3">
            {shown.map((g) => (
              <Group key={g.key} group={g} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
