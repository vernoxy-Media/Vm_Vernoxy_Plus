import { useLayoutEffect, useRef, useState } from 'react';
import { uiScale } from '@/shared/utils/ui-scale';

/**
 * Width of an element's content box, kept up to date as it resizes.
 * Layouts inside a drawer should follow the drawer, not the browser window, so media queries do not fit.
 * On a laptop the app is drawn smaller, so the answer is the width it would have on a desktop.
 */
export function useContainerWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(Math.round(el.getBoundingClientRect().width / uiScale()));
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width / uiScale())));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return [ref, width] as const;
}
