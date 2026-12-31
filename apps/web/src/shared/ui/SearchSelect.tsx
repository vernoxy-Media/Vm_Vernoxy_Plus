import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { uiScale } from '@/shared/utils/ui-scale';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export type SearchSelectOption = string | { value: string; label: string };

export interface SearchSelectProps {
  value: string | null | undefined;
  onChange: (value: string) => void;
  options: SearchSelectOption[];
  id?: string;
  name?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  /** Shows an × to clear the value (and a "Clear" row in the list). */
  clearable?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  /** Classes for the trigger button (border, height, padding…). */
  buttonClassName?: string;
  className?: string;
  onBlur?: () => void;
  'aria-label'?: string;
  /**
   * Custom text for the trigger instead of the selected label / placeholder,
   * e.g. a Jira filter button: "Priority" → "Priority: High".
   */
  renderTrigger?: (selected: { value: string; label: string } | undefined) => React.ReactNode;
}

const norm = (o: SearchSelectOption) => (typeof o === 'string' ? { value: o, label: o } : o);

/**
 * A styled single-choice dropdown with a search box at the top of the list (replaces a native <select>).
 * Pick with the mouse, or type to filter and use ↑ ↓ Enter. Esc closes only the list.
 */
export const SearchSelect = React.forwardRef<HTMLButtonElement, SearchSelectProps>(
  (
    {
      value,
      onChange,
      options,
      id,
      name,
      placeholder = 'Select…',
      searchPlaceholder = 'Search…',
      clearable = false,
      disabled,
      invalid,
      buttonClassName = '',
      className = '',
      onBlur,
      'aria-label': ariaLabel,
      renderTrigger,
    },
    ref,
  ) => {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [active, setActive] = useState(0);
    const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number } | null>(null);

    const wrapRef = useRef<HTMLDivElement>(null);
    const btnRef = useRef<HTMLButtonElement | null>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const searchRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLUListElement>(null);
    const listId = useId();

    const all = useMemo(() => options.map(norm), [options]);
    const selected = all.find((o) => o.value === (value ?? ''));
    const showSearch = all.length > 6;

    const filtered = useMemo(() => {
      const q = query.trim().toLowerCase();
      if (!q) return all;
      const starts = all.filter((o) => o.label.toLowerCase().startsWith(q));
      const contains = all.filter((o) => !o.label.toLowerCase().startsWith(q) && o.label.toLowerCase().includes(q));
      return [...starts, ...contains];
    }, [all, query]);

    const setRefs = (el: HTMLButtonElement | null) => {
      btnRef.current = el;
      if (typeof ref === 'function') ref(el);
      else if (ref) (ref as React.MutableRefObject<HTMLButtonElement | null>).current = el;
    };

    // Fixed + portal, so a scrolling drawer or a rounded card never clips the list
    const place = () => {
      const el = wrapRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      const up = below < 260 && above > below;
      setPos({
        left: r.left,
        width: Math.max(r.width, 220 * uiScale()),
        top: up ? undefined : r.bottom + 6,
        bottom: up ? window.innerHeight - r.top + 6 : undefined,
        maxHeight: Math.min(340 * uiScale(), Math.max(180, up ? above : below)),
      });
    };

    useLayoutEffect(() => {
      if (!open) return;
      place();
      const onMove = (e: Event) => {
        // Scrolling inside the list itself must not move it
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
        if (wrapRef.current?.contains(t) || panelRef.current?.contains(t)) return;
        setOpen(false);
        onBlur?.();
      };
      document.addEventListener('mousedown', onDown);
      return () => document.removeEventListener('mousedown', onDown);
    }, [open, onBlur]);

    // Focus the search box (or the list) when opening
    useEffect(() => {
      if (!open) return;
      const t = requestAnimationFrame(() => (showSearch ? searchRef.current : listRef.current)?.focus());
      return () => cancelAnimationFrame(t);
    }, [open, showSearch]);

    useEffect(() => {
      if (!open) return;
      listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
    }, [active, open]);

    const openList = () => {
      if (disabled) return;
      setQuery('');
      setActive(Math.max(0, all.findIndex((o) => o.value === (value ?? ''))));
      setOpen(true);
    };

    const closeList = (refocus = true) => {
      setOpen(false);
      if (refocus) btnRef.current?.focus();
      onBlur?.();
    };

    const pick = (v: string) => {
      onChange(v);
      closeList();
    };

    const onListKey = (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (filtered.length === 0) return;
        setActive((i) => (e.key === 'ArrowDown' ? (i + 1) % filtered.length : (i - 1 + filtered.length) % filtered.length));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (filtered[active]) pick(filtered[active].value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation(); // close only the list, not a drawer around it
        closeList();
      } else if (e.key === 'Tab') {
        closeList(false);
      }
    };

    return (
      <div ref={wrapRef} className={`relative ${className}`}>
        <button
          ref={setRefs}
          id={id}
          name={name}
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-invalid={invalid ? true : undefined}
          aria-label={ariaLabel}
          onClick={() => (open ? closeList() : openList())}
          onKeyDown={(e) => {
            if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              e.preventDefault();
              openList();
            }
          }}
          className={`flex items-center text-left ${buttonClassName} ${open ? 'border-primary ring-4 ring-primary/15' : ''} pr-10 disabled:cursor-not-allowed disabled:opacity-60`}
        >
          {renderTrigger ? (
            <span className="min-w-0 flex-1 truncate">{renderTrigger(selected && selected.value !== '' ? selected : undefined)}</span>
          ) : (
            <span className={`min-w-0 flex-1 truncate ${selected || value ? 'text-slate-900' : 'text-slate-400'}`}>
              {selected?.label || value || placeholder}
            </span>
          )}
        </button>
        {clearable && value && !disabled ? (
          <button
            type="button"
            aria-label="Clear"
            onClick={() => onChange('')}
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-400 transition hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <ChevronDown
            className={`pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
            aria-hidden
          />
        )}

        {open &&
          pos &&
          createPortal(
            <div
              ref={panelRef}
              data-search-select-panel="true"
              style={{ position: 'fixed', left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}
              className="z-[70] flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10 ring-1 ring-slate-900/5 animate-in fade-in zoom-in-95 duration-100"
            >
              {showSearch && (
                <div className="border-b border-slate-100 p-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
                    <input
                      ref={searchRef}
                      type="text"
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        setActive(0);
                      }}
                      onKeyDown={onListKey}
                      placeholder={searchPlaceholder}
                      aria-label={searchPlaceholder}
                      aria-controls={listId}
                      aria-activedescendant={filtered[active] ? `${listId}-${active}` : undefined}
                      autoComplete="off"
                      className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-primary/15"
                    />
                  </div>
                </div>
              )}
              <ul
                ref={listRef}
                id={listId}
                role="listbox"
                tabIndex={-1}
                onKeyDown={showSearch ? undefined : onListKey}
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5 focus:outline-hidden"
              >
                {filtered.map((o, i) => {
                  const isSel = o.value === (value ?? '');
                  return (
                    <li
                      key={o.value}
                      id={`${listId}-${i}`}
                      data-index={i}
                      role="option"
                      aria-selected={isSel}
                      onMouseEnter={() => setActive(i)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => pick(o.value)}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                        i === active ? 'bg-primary/10 text-primary' : isSel ? 'text-primary' : 'text-slate-700'
                      }`}
                    >
                      <span className={`min-w-0 flex-1 truncate ${isSel ? 'font-semibold' : 'font-medium'}`}>{o.label}</span>
                      {isSel && <Check className="h-4 w-4 shrink-0 text-primary" />}
                    </li>
                  );
                })}
                {filtered.length === 0 && (
                  <li className="px-3 py-6 text-center text-sm text-slate-400">No match for “{query.trim()}”</li>
                )}
              </ul>
            </div>,
            document.body,
          )}
      </div>
    );
  },
);
SearchSelect.displayName = 'SearchSelect';
