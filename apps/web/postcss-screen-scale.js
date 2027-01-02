/**
 * Turns every size in the built CSS (rem, and px above a hairline) into a multiple of `--u`, one unit that is 1px on a
 * desktop and a little less on a laptop (see "Screen scale" in src/index.css). The whole app scales together that way,
 * whether a class says `h-9` or `h-[36px]`, while vh/vw and positions measured in code stay true.
 * CSS `zoom` was not used because it shortens 100vh and moves menus that are placed from measured positions.
 */
const SKIP = /^(border(-(top|right|bottom|left|inline|block))?(-width)?|box-shadow|filter|backdrop-filter|-webkit-backdrop-filter|outline.*|text-decoration.*|text-underline-offset|background-image|content|transition.*|animation.*)$/;
const round = (n) => Number(n.toFixed(4));
const LENGTH = /(?<![\w.#-])(-?)(\d*\.?\d+)(rem|px)\b/g;
/** The design is drawn for a screen this wide. A laptop shows the same picture, scaled to its own width. */
const DESKTOP = 1920;
/** In a window narrower than this the app shows its tablet or phone layout, at normal size. */
const MIN_WINDOW = 768;
/**
 * Laptop screens by their width in CSS px, which is what the system's scaling leaves: 1920 at 150% is 1280, 2560 at 150% is
 * 1706, 1366 at 150% is 910. Every screen uses the step at or just below its own width.
 * `device-width` is the screen and not the window, so making the window narrower does not shrink the text.
 */
const STEPS = [910, 960, 1024, 1066, 1092, 1152, 1200, 1280, 1366, 1440, 1470, 1512, 1536, 1600, 1680, 1706, 1728, 1800, 1860];
/**
 * A MacBook has two real pixels for each CSS px and is 1024 to 1800 wide. Its text was too small at width / 1920, so it is
 * never drawn below 90%. CSS cannot ask for a Mac, so a Windows laptop at 200% or more gets this too. 1.78 and not 2,
 * so that the size does not jump when the browser is zoomed out to 90%.
 */
const RETINA = { from: 1024, scale: 0.9, dppx: 1.78 };
const WINDOWS = STEPS.map((from, i) => {
  const to = STEPS[i + 1] ?? DESKTOP;
  // Below 1280 only with the system's scaling on: an old 1024px screen at 100% has no room for the desktop picture
  const sharp = from < 1280 ? ' and (min-resolution: 1.2dppx)' : '';
  const notRetina = from >= RETINA.from && from / DESKTOP < RETINA.scale ? ` and (max-resolution: ${RETINA.dppx - 0.01}dppx)` : '';
  return {
    scale: Math.max(from / DESKTOP, 0.5),
    media: `screen and (pointer: fine) and (min-device-width: ${from}px) and (max-device-width: ${to - 0.02}px)${sharp}${notRetina}`,
  };
});
const retinaTo = STEPS.find((from) => from / DESKTOP >= RETINA.scale);
const LAPTOPS = [
  ...WINDOWS,
  {
    scale: RETINA.scale,
    media: `screen and (pointer: fine) and (min-device-width: ${RETINA.from}px) and (max-device-width: ${retinaTo - 0.02}px) and (min-resolution: ${RETINA.dppx}dppx)`,
  },
];
/** The window width at which a laptop reaches a breakpoint of the desktop layout. */
const reach = (px, scale) => Math.max(MIN_WINDOW, Math.ceil(px * scale));

/** The rules that set --ui-scale and --min-font, in place of `@laptop-scales` in index.css. */
const scaleCss = () =>
  [
    ...LAPTOPS.map((l) => `@media ${l.media} and (min-width: ${MIN_WINDOW}px) { :root { --ui-scale: ${round(l.scale)}; } }`),
    // At 100% system scaling a pixel is a real pixel, and text under 9 of them cannot be read
    `@media screen and (pointer: fine) and (min-device-width: 1280px) and (max-device-width: 1439.98px) and (max-resolution: 1.19dppx) and (min-width: ${MIN_WINDOW}px) { :root { --ui-scale: 0.75; } }`,
    '@media screen and (min-resolution: 1.2dppx) { :root { --min-font: 8px; } }',
    '@media screen and (min-resolution: 1.45dppx) { :root { --min-font: 7px; } }',
    '@media screen and (min-resolution: 1.7dppx) { :root { --min-font: 6px; } }',
    `@media ${LAPTOPS.at(-1).media} { :root { --min-font: 10px; } }`,
  ].join('\n');

/** A laptop also gets the layout (columns, labels) of the desktop, so breakpoints above a tablet are reached sooner there. */
const laptopMedia = (params) => {
  const min = /^\(min-width:\s*(\d+)px\)$/.exec(params);
  const below = /^not all and \(min-width:\s*(\d+)px\)$/.exec(params);
  const px = Number((min ?? below)?.[1]);
  if (!px || px <= MIN_WINDOW) return null;
  if (min) return [params, ...LAPTOPS.map((l) => `${l.media} and (min-width: ${reach(px, l.scale)}px)`)].join(', ');
  const under = `(max-width: ${px - 0.02}px)`;
  return [
    `(max-width: ${MIN_WINDOW - 0.02}px)`,
    `${under} and (pointer: coarse)`,
    `${under} and (pointer: none)`,
    `${under} and (min-device-width: ${DESKTOP}px)`,
    `${under} and (max-device-width: ${STEPS[0] - 0.02}px)`,
    `${under} and (max-device-width: 1279.98px) and (max-resolution: 1.19dppx)`,
    ...LAPTOPS.filter((l) => reach(px, l.scale) > MIN_WINDOW).map((l) => `${l.media} and (max-width: ${reach(px, l.scale) - 0.02}px)`),
  ].join(', ');
};

export default function screenScale() {
  return {
    postcssPlugin: 'screen-scale',
    OnceExit(root, { parse }) {
      root.walkAtRules('laptop-scales', (rule) => rule.replaceWith(parse(scaleCss()).nodes));
      root.walkAtRules('media', (rule) => {
        rule.params = laptopMedia(rule.params) ?? rule.params;
      });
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
          return prop === 'font-size' && !sign ? `max(min(${round(px)}px, var(--min-font)), ${scaled})` : scaled;
        });
      });
    },
  };
}
screenScale.postcss = true;
