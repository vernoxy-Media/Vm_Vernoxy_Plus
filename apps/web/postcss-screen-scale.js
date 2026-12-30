/**
 * Turns every size in the built CSS (rem, and px above a hairline) into a multiple of `--u`, one unit that is 1px on a
 * desktop and a little less on a laptop (see "Screen scale" in src/index.css). The whole app scales together that way,
 * whether a class says `h-9` or `h-[36px]`, while vh/vw, breakpoints and positions measured in code stay true.
 * CSS `zoom` was not used because it shortens 100vh and moves menus that are placed from measured positions.
 */
const SKIP = /^(border(-(top|right|bottom|left|inline|block))?(-width)?|box-shadow|filter|backdrop-filter|-webkit-backdrop-filter|outline.*|text-decoration.*|text-underline-offset|background-image|content|transition.*|animation.*)$/;
const LENGTH = /(?<![\w.#-])(-?)(\d*\.?\d+)(rem|px)\b/g;
/** No text gets smaller than this on a laptop, unless it was written smaller. */
const MIN_FONT = 10;

const round = (n) => Number(n.toFixed(4));

export default function screenScale() {
  return {
    postcssPlugin: 'screen-scale',
    OnceExit(root) {
      root.walkDecls((decl) => {
        const { prop, value } = decl;
        if (SKIP.test(prop) || value.includes('url(')) return;
        if (prop.startsWith('--') && !prop.startsWith('--tw-translate')) return;
        const inKeyframes = decl.parent?.parent?.type === 'atrule' && /keyframes$/.test(decl.parent.parent.name);
        if (inKeyframes) return;
        decl.value = value.replace(LENGTH, (all, sign, num, unit) => {
          const px = Number(num) * (unit === 'rem' ? 16 : 1);
          if (px === 0 || (unit === 'px' && px <= 2)) return all;
          const scaled = `calc(${sign}${round(px)} * var(--u))`;
          return prop === 'font-size' && !sign ? `max(${Math.min(px, MIN_FONT)}px, ${scaled})` : scaled;
        });
      });
    },
  };
}
screenScale.postcss = true;
