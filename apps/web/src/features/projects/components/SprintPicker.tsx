import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { uiScale } from '@/shared/utils/ui-scale';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, ChevronUp, Search } from 'lucide-react';
import type { SprintItem } from '../types';

const STATUS_META: Record<string, { label: string; group: string; lozenge: string; order: number }> = {
  active: { label: 'Active', group: 'Active sprint', lozenge: 'bg-[#DEEBFF] text-[#0747A6]', order: 0 },
  planned: { label: 'Planned', group: 'Future sprints', lozenge: 'bg-[#DFE1E6] text-[#42526E]', order: 1 },
  completed: { label: 'Completed', group: 'Completed sprints', lozenge: 'bg-[#E3FCEF] text-[#006644]', order: 2 },
};
const metaOf = (s: SprintItem) => STATUS_META[s.status] ?? STATUS_META.planned;

const DAY = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const DAY_YEAR = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
function dateRange(s: SprintItem): string {
  if (!s.start_date || !s.end_date) return '';
  const a = new Date(s.start_date);
  const b = new Date(s.end_date);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return '';
  return `${a.getFullYear() === b.getFullYear() ? DAY.format(a) : DAY_YEAR.format(a)} – ${DAY_YEAR.format(b)}`;
}

const Lozenge: React.FC<{ sprint: SprintItem }> = ({ sprint }) => (
  <span className={`shrink-0 rounded-[3px] px-1 py-px text-[11px] font-bold uppercase leading-4 ${metaOf(sprint).lozenge}`}>
    {metaOf(sprint).label}
  </span>
);

interface SprintPickerProps {
  sprints: SprintItem[];
  value: string;
  onChange: (sprintId: string) => void;
  'aria-label'?: string;
}

/**
 * Jira's sprint picker for reports: a subtle dropdown button showing the sprint and its status, opening a
 * list grouped into Active / Future / Completed sprints with dates. Keyboard: ↑ ↓ Enter Esc, type to search.
 */
export const SprintPicker: React.FC<SprintPickerProps> = ({ sprints, value, onChange, 'aria-label': ariaLabel = 'Sprint' }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const selected = sprints.find((s) => String(s.sprint_id) === value);
  const showSearch = sprints.length > 6;

  // Active first, then future sprints in plan order, then completed ones newest first
  const ordered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = sprints.filter((s) => !q || s.sprint_name.toLowerCase().includes(q));
    const byStatus = (st: string) => list.filter((s) => metaOf(s) === STATUS_META[st]);
    return [...byStatus('active'), ...byStatus('planned'), ...byStatus('completed').reverse()];
  }, [sprints, query]);

  const place = () => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom - 12;
    const up = below < 240 && r.top > below;
    const left = Math.min(r.left, window.innerWidth - 328 * uiScale() - 8);
    setPos({
      left: Math.max(8, left),
      top: up ? undefined : r.bottom + 4,
      bottom: up ? window.innerHeight - r.top + 4 : undefined,
      maxHeight: Math.min(400 * uiScale(), Math.max(200, up ? r.top - 12 : below)),
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    place();
    const onMove = (e: Event) => {
      if (panelRef.current && e.target instanceof Node && panelRef.current.contains(e.target)) return;
      place();
    };
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    const f = requestAnimationFrame(() => (showSearch ? searchRef.current : listRef.current)?.focus());
    return () => {
      document.removeEventListener('mousedown', onDown);
      cancelAnimationFrame(f);
    };
  }, [open, showSearch]);

  useEffect(() => {
    if (open) listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const openList = () => {
    setQuery('');
    setOpen(true);
  };
  // Highlight the chosen sprint each time the list opens
  useEffect(() => {
    if (open) setActive(Math.max(0, ordered.findIndex((s) => String(s.sprint_id) === value)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const close = () => {
    setOpen(false);
    btnRef.current?.focus();
  };
  const pick = (s: SprintItem) => {
    onChange(String(s.sprint_id));
    close();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!ordered.length) return;
      setActive((i) => (e.key === 'ArrowDown' ? (i + 1) % ordered.length : (i - 1 + ordered.length) % ordered.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (ordered[active]) pick(ordered[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation(); // close only the list, not the drawer around it
      close();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        disabled={sprints.length === 0}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            openList();
          }
        }}
        className={`inline-flex h-8 max-w-full items-center gap-2 rounded-[3px] px-3 text-[14px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4C9AFF] disabled:cursor-not-allowed disabled:opacity-50 ${
          open ? 'bg-[#DEEBFF] text-[#0747A6]' : 'bg-[#F4F5F7] text-[#42526E] hover:bg-[#EBECF0]'
        }`}
      >
        <span className="min-w-0 truncate">{selected ? selected.sprint_name : 'Select sprint'}</span>
        {selected && <Lozenge sprint={selected} />}
        {open ? <ChevronUp className="h-4 w-4 shrink-0" aria-hidden /> : <ChevronDown className="h-4 w-4 shrink-0" aria-hidden />}
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={panelRef}
            style={{ position: 'fixed', left: pos.left, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}
            className="z-[70] flex w-[328px] max-w-[calc(100vw-16px)] flex-col overflow-hidden rounded-[3px] bg-white shadow-[0_4px_8px_-2px_rgba(9,30,66,0.25),0_0_1px_rgba(9,30,66,0.31)]"
          >
            {showSearch && (
              <div className="p-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B778C]" aria-hidden />
                  <input
                    ref={searchRef}
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setActive(0);
                    }}
                    onKeyDown={onKey}
                    placeholder="Search sprints"
                    aria-label="Search sprints"
                    aria-controls={listId}
                    aria-activedescendant={ordered[active] ? `${listId}-${active}` : undefined}
                    autoComplete="off"
                    className="h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] pl-8 pr-2 text-[14px] text-[#172B4D] placeholder:text-[#7A869A] focus:border-[#4C9AFF] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            )}
            <ul
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label={ariaLabel}
              tabIndex={-1}
              onKeyDown={showSearch ? undefined : onKey}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1.5 focus:outline-none"
            >
              {ordered.map((s, i) => {
                const isSel = String(s.sprint_id) === value;
                const heading = i === 0 || metaOf(ordered[i - 1]) !== metaOf(s) ? metaOf(s).group : null;
                const dates = dateRange(s);
                return (
                  <React.Fragment key={s.sprint_id}>
                    {heading && (
                      <li role="presentation" className="px-4 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wide text-[#5E6C84] first:pt-1.5">
                        {heading}
                      </li>
                    )}
                    <li
                      id={`${listId}-${i}`}
                      data-index={i}
                      role="option"
                      aria-selected={isSel}
                      onMouseEnter={() => setActive(i)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => pick(s)}
                      className={`flex cursor-pointer items-center gap-3 border-l-2 px-[14px] py-2 ${
                        isSel ? 'border-[#0052CC] bg-[#DEEBFF]' : i === active ? 'border-[#0052CC] bg-[#F4F5F7]' : 'border-transparent'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className={`truncate text-[14px] ${isSel ? 'font-medium text-[#0747A6]' : 'text-[#172B4D]'}`}>{s.sprint_name}</div>
                        {dates && <div className="text-[12px] text-[#5E6C84]">{dates}</div>}
                      </div>
                      {isSel && <Check className="h-4 w-4 shrink-0 text-[#0052CC]" aria-hidden />}
                    </li>
                  </React.Fragment>
                );
              })}
              {ordered.length === 0 && <li className="px-4 py-6 text-center text-[14px] text-[#5E6C84]">No sprints match “{query.trim()}”</li>}
            </ul>
          </div>,
          document.body,
        )}
    </>
  );
};
