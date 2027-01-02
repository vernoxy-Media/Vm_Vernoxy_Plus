import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';
import { uiScale } from '@/shared/utils/ui-scale';

/**
 * Places a dropdown list right under (or above) its field with `position: fixed`, and keeps it on screen. Draw the list
 * in a portal: then a scrolling dialog can neither clip it nor push it away from its field.
 */
export function useFloatingPanel(
  open: boolean,
  anchorRef: RefObject<HTMLElement | null>,
  panelRef: RefObject<HTMLElement | null>,
  { minWidth = 220, maxHeight = 300 }: { minWidth?: number; maxHeight?: number } = {},
): CSSProperties | null {
  const [style, setStyle] = useState<CSSProperties | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setStyle(null);
      return;
    }
    const place = () => {
      const el = anchorRef.current;
      if (!el) return;
      const scale = uiScale();
      const r = el.getBoundingClientRect();
      const width = Math.min(Math.max(r.width, minWidth * scale), window.innerWidth - 16);
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      const up = below < 240 * scale && above > below;
      setStyle({
        position: 'fixed',
        left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)),
        width,
        top: up ? undefined : r.bottom + 4,
        bottom: up ? window.innerHeight - r.top + 4 : undefined,
        maxHeight: Math.min(maxHeight * scale, Math.max(160, up ? above : below)),
      });
    };
    place();
    const onMove = (e: Event) => {
      // Scrolling inside the list itself must not move it
      if (e.target instanceof Node && panelRef.current?.contains(e.target)) return;
      place();
    };
    // Picking people makes the field taller, so the list has to follow it
    const grows = new ResizeObserver(place);
    if (anchorRef.current) grows.observe(anchorRef.current);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      grows.disconnect();
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open, anchorRef, panelRef, minWidth, maxHeight]);

  return style;
}
