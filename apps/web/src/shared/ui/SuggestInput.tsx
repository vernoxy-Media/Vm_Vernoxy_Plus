import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { uiScale } from '@/shared/utils/ui-scale';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, CornerDownLeft } from 'lucide-react';

export interface SuggestInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'list'> {
  value: string | null | undefined;
  onChange: (value: string) => void;
  /** Suggestions shown in the list. The person can still type anything else. */
  options: string[];
  /** Classes for the input itself (border, height, padding…). */
  inputClassName?: string;
}

/**
 * A text input with a styled suggestion list (replaces the browser's <datalist> popup).
 * Click or focus to see every option, type to narrow it, pick with the mouse or ↑ ↓ Enter.
 * Free text is allowed: whatever is typed is the value.
 */
export const SuggestInput = React.forwardRef<HTMLInputElement, SuggestInputProps>(
  ({ value, onChange, options, inputClassName = '', className = '', onBlur, onKeyDown, onFocus, disabled, ...rest }, ref) => {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState<string | null>(null); // null = not typed since opening: show everything
    const [active, setActive] = useState(-1);
    const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number } | null>(null);

    const wrapRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const listRef = useRef<HTMLUListElement>(null);
    const listId = useId();
    const current = value ?? '';

    const setRefs = (el: HTMLInputElement | null) => {
      inputRef.current = el;
      if (typeof ref === 'function') ref(el);
      else if (ref) (ref as React.MutableRefObject<HTMLInputElement | null>).current = el;
    };

    const filtered = useMemo(() => {
      const q = (query ?? '').trim().toLowerCase();
      const unique = Array.from(new Set(options.filter(Boolean)));
      if (!q) return unique;
      const starts = unique.filter((o) => o.toLowerCase().startsWith(q));
      const contains = unique.filter((o) => !o.toLowerCase().startsWith(q) && o.toLowerCase().includes(q));
      return [...starts, ...contains];
    }, [options, query]);

    // Place the list under the input (or above it, near the bottom of the screen). Fixed + portal, so a
    // scrolling drawer or a rounded card never clips it.
    const place = () => {
      const el = wrapRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      const up = below < 220 && above > below;
      setPos({
        left: r.left,
        width: r.width,
        top: up ? undefined : r.bottom + 6,
        bottom: up ? window.innerHeight - r.top + 6 : undefined,
        maxHeight: Math.min(288 * uiScale(), Math.max(140, up ? above : below)),
      });
    };

    useLayoutEffect(() => {
      if (!open) return;
      place();
      const onMove = () => place();
      window.addEventListener('resize', onMove);
      window.addEventListener('scroll', onMove, true);
      return () => {
        window.removeEventListener('resize', onMove);
        window.removeEventListener('scroll', onMove, true);
      };
    }, [open]);

    // Close on a click outside the input and the list
    useEffect(() => {
      if (!open) return;
      const onDown = (e: MouseEvent) => {
        const t = e.target as Node;
        if (wrapRef.current?.contains(t) || listRef.current?.contains(t)) return;
        setOpen(false);
      };
      document.addEventListener('mousedown', onDown);
      return () => document.removeEventListener('mousedown', onDown);
    }, [open]);

    // Keep the highlighted option in view
    useEffect(() => {
      if (active < 0) return;
      listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
    }, [active]);

    const openList = () => {
      if (disabled) return;
      setQuery(null);
      setActive(Math.max(0, options.indexOf(current)));
      setOpen(true);
    };

    const pick = (v: string) => {
      onChange(v);
      setOpen(false);
      setQuery(null);
      inputRef.current?.focus();
    };

    const handleKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
      onKeyDown?.(e);
      if (e.defaultPrevented) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!open) return openList();
        if (filtered.length === 0) return;
        setActive((i) => (e.key === 'ArrowDown' ? (i + 1) % filtered.length : (i - 1 + filtered.length) % filtered.length));
      } else if (e.key === 'Enter' && open) {
        e.preventDefault(); // never submit the form from here
        if (active >= 0 && filtered[active]) pick(filtered[active]);
        else setOpen(false);
      } else if (e.key === 'Escape' && open) {
        e.stopPropagation(); // close only the list, not the drawer around it
        setOpen(false);
      } else if (e.key === 'Tab') {
        setOpen(false);
      }
    };

    const typed = (query ?? '').trim();
    const exact = filtered.some((o) => o.toLowerCase() === typed.toLowerCase());

    return (
      <div ref={wrapRef} className={`relative ${className}`}>
        <input
          {...rest}
          ref={setRefs}
          type="text"
          autoComplete="off"
          disabled={disabled}
          value={current}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
          onChange={(e) => {
            onChange(e.target.value);
            setQuery(e.target.value);
            setActive(e.target.value.trim() ? 0 : -1);
            if (!open) setOpen(true);
          }}
          onFocus={(e) => {
            onFocus?.(e);
            openList();
          }}
          onClick={() => !open && openList()}
          onBlur={onBlur}
          onKeyDown={handleKey}
          className={`${inputClassName} pr-10`}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          disabled={disabled}
          onMouseDown={(e) => {
            e.preventDefault();
            if (open) setOpen(false);
            else {
              inputRef.current?.focus();
              openList();
            }
          }}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-400 transition hover:text-slate-600"
        >
          <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
        </button>

        {open &&
          pos &&
          (filtered.length > 0 || typed) &&
          createPortal(
            <ul
              ref={listRef}
              id={listId}
              role="listbox"
              style={{ position: 'fixed', left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}
              className="z-[70] overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10 ring-1 ring-slate-900/5 animate-in fade-in zoom-in-95 duration-100"
              onMouseDown={(e) => e.preventDefault() /* keep focus in the input */}
            >
              {filtered.map((o, i) => {
                const selected = o === current;
                const hl = i === active;
                return (
                  <li
                    key={o}
                    id={`${listId}-${i}`}
                    data-index={i}
                    role="option"
                    aria-selected={selected}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(o)}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                      hl ? 'bg-primary/10 text-primary' : selected ? 'text-primary' : 'text-slate-700'
                    }`}
                  >
                    <span className={`min-w-0 flex-1 truncate ${selected ? 'font-semibold' : 'font-medium'}`}>{o}</span>
                    {selected && <Check className="h-4 w-4 shrink-0 text-primary" />}
                  </li>
                );
              })}
              {typed && !exact && (
                <li
                  role="option"
                  aria-selected={false}
                  onClick={() => pick(typed)}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-slate-500 hover:bg-slate-50 ${
                    filtered.length > 0 ? 'mt-1 border-t border-slate-100 pt-3' : ''
                  }`}
                >
                  <CornerDownLeft className="h-4 w-4 shrink-0 text-slate-400" />
                  <span className="min-w-0 truncate">
                    Use “<span className="font-semibold text-slate-800">{typed}</span>”
                  </span>
                </li>
              )}
            </ul>,
            document.body,
          )}
      </div>
    );
  },
);
SuggestInput.displayName = 'SuggestInput';
