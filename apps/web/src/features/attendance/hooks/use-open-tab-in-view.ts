import { useEffect, useRef, type DependencyList } from 'react';

/** On a phone the open tab can be outside its scrolling row: brings it to the middle, without moving the page. */
export function useOpenTabInView<T extends HTMLElement>(deps: DependencyList) {
  const row = useRef<T>(null);
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const bring = () => {
      const tab = el.querySelector<HTMLElement>('[aria-current="page"], [aria-selected="true"]');
      if (tab) el.scrollLeft += tab.getBoundingClientRect().left - el.getBoundingClientRect().left - (el.clientWidth - tab.offsetWidth) / 2;
    };
    bring();
    const seen = new ResizeObserver(bring);
    seen.observe(el);
    return () => seen.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return row;
}
