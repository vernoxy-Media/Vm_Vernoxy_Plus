import { useEffect, useState } from 'react';
import { roomFor } from '@/shared/utils/ui-scale';

/** True while the screen matches the media query, e.g. useMediaQuery('(max-width: 767px)'). */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => (typeof window === 'undefined' ? false : window.matchMedia(query).matches));

  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);

  return matches;
}

/** True while the window has room for a layout that needs `px` on a desktop (a laptop shows the desktop layout, see ui-scale.ts). */
export function useRoomFor(px: number): boolean {
  const [fits, setFits] = useState(() => (typeof window === 'undefined' ? false : roomFor(px)));

  useEffect(() => {
    const update = () => setFits(roomFor(px));
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [px]);

  return fits;
}
