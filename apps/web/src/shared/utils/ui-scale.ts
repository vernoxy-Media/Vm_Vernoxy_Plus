/**
 * The app is drawn a little smaller on a laptop, so it shows as much as a desktop does (see "Screen scale" in index.css).
 * Sizes in classes follow by themselves. A size written in code follows only through these two.
 */

/** A length for an inline style: `u(64)` is 64px on a desktop and shrinks with everything else on a laptop. */
export const u = (n: number): string => `calc(${n} * var(--u))`;

/** The scale as a number, for scroll positions and other sums in real pixels. */
export const uiScale = (): number => Number(getComputedStyle(document.documentElement).getPropertyValue('--ui-scale')) || 1;
