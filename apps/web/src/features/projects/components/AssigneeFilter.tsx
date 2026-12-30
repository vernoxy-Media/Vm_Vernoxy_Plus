import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, Users, X } from 'lucide-react';
import { JiraAvatar } from '@/shared/ui/JiraAvatar';
import type { AssigneeOption } from '../utils/assignee-filter';

interface AssigneeFilterProps {
  people: AssigneeOption[];
  /** 'all' or an employee id as text. */
  value: string;
  onChange: (value: string) => void;
}

const SHOWN = 4;

/**
 * Jira's assignee filter: the first few people as avatars, and a searchable list with everyone in the project
 * and how many issues each has. Picking a person shows only the issues assigned to them.
 */
export const AssigneeFilter: React.FC<AssigneeFilterProps> = ({ people, value, onChange }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = people.find((p) => String(p.emp_id) === value);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? people.filter((p) => p.name.toLowerCase().includes(q)) : people;
  }, [people, query]);

  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
    setQuery('');
    trigger.current?.focus();
  };

  // The picked person always shows among the avatars, also when they come later in the list
  const avatars = people.slice(0, SHOWN);
  if (selected && !avatars.includes(selected)) avatars[avatars.length - 1] = selected;

  return (
    <div ref={box} className="flex items-center gap-1 sm:relative" role="group" aria-label="Filter by assignee">
      <div className="hidden -space-x-1 sm:flex">
        {avatars.map((p) => {
          const on = p === selected;
          return (
            <button
              key={p.emp_id}
              type="button"
              aria-pressed={on}
              aria-label={`${p.name}, ${p.count} ${p.count === 1 ? 'issue' : 'issues'}`}
              title={`${p.name} · ${p.count} ${p.count === 1 ? 'issue' : 'issues'}`}
              onClick={() => onChange(on ? 'all' : String(p.emp_id))}
              className={`cursor-pointer rounded-full transition hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C9AFF] ${on ? 'z-10 ring-2 ring-[color:var(--ac-main,#0052CC)]' : ''}`}
            >
              <JiraAvatar name={p.name} id={p.emp_id} src={p.profile_picture} size={32} ring={!on} />
            </button>
          );
        })}
      </div>

      <button
        ref={trigger}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={selected ? `Assignee: ${selected.name}` : 'Assignee'}
        title={selected ? `Assignee: ${selected.name}` : `Everyone in this project (${people.length})`}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex h-8 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-[3px] border px-2.5 text-[14px] font-medium transition-colors sm:-ml-2 sm:h-8 sm:w-8 sm:rounded-full sm:border-0 sm:px-0 sm:text-[12px] sm:ring-2 sm:ring-white ${
          selected ? 'border-[#4C9AFF] bg-[#DEEBFF] text-[#0747A6] hover:bg-[#B3D4FF]' : 'border-[#DFE1E6] bg-white text-[#42526E] hover:bg-[#F4F5F7] sm:bg-[#EBECF0] sm:hover:bg-[#DFE1E6]'
        }`}
      >
        <span className="max-w-24 truncate sm:hidden">{selected ? `Assignee: ${selected.name}` : 'Assignee'}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 sm:hidden" />
        <span className="hidden sm:inline">{people.length > SHOWN ? `+${people.length - SHOWN}` : <Search className="h-3.5 w-3.5" />}</span>
      </button>
      {selected && (
        <button
          type="button"
          aria-label="Show everyone's issues"
          title="Show everyone's issues"
          onClick={() => onChange('all')}
          className="flex h-8 w-7 cursor-pointer items-center justify-center rounded-[3px] text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}

      {open && (
        <div className="absolute inset-x-0 top-9 z-40 sm:inset-x-auto sm:left-0 sm:top-full sm:mt-1 sm:w-[300px] rounded-[3px] bg-white shadow-[0_8px_16px_-4px_rgba(9,30,66,0.25),0_0_1px_rgba(9,30,66,0.31)]">
          <div className="relative border-b border-[#DFE1E6] p-2">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5E6C84]" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search people"
              aria-label="Search people"
              className="h-9 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] pl-7 pr-2 text-[14px] focus:border-[color:var(--ac-400,#4C9AFF)] focus:bg-white focus:outline-none"
            />
          </div>
          <ul role="listbox" aria-label="Assignee" className="max-h-72 overflow-y-auto py-1">
            {!query && (
              <li>
                <button type="button" role="option" aria-selected={!selected} onClick={() => pick('all')} className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-[14px] hover:bg-[#F4F5F7]">
                  <span className="flex h-6 w-6 items-center justify-center"><Users className="h-4 w-4 text-[#5E6C84]" /></span>
                  <span className="flex-1 font-medium text-[#172B4D]">Everyone</span>
                  {!selected && <Check className="h-4 w-4 text-[color:var(--ac-main,#0052CC)]" />}
                </button>
              </li>
            )}
            {matches.map((p) => (
              <li key={p.emp_id}>
                <button type="button" role="option" aria-selected={p === selected} onClick={() => pick(String(p.emp_id))} className={`flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-[14px] hover:bg-[#F4F5F7] ${p === selected ? 'bg-[#DEEBFF]' : ''}`}>
                  <JiraAvatar name={p.name} id={p.emp_id} src={p.profile_picture} size={24} />
                  <span className="min-w-0 flex-1 truncate text-[#172B4D]">{p.name}</span>
                  <span className="shrink-0 rounded-full bg-[#DFE1E6] px-1.5 py-px text-[11px] font-semibold text-[#42526E]">{p.count}</span>
                  {p === selected && <Check className="h-4 w-4 shrink-0 text-[color:var(--ac-main,#0052CC)]" />}
                </button>
              </li>
            ))}
            {matches.length === 0 && <li className="px-3 py-4 text-center text-[13px] text-[#5E6C84]">Nobody matches “{query}”.</li>}
          </ul>
        </div>
      )}
    </div>
  );
};
