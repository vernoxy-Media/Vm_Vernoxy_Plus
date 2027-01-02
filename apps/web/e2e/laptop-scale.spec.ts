import path from 'node:path';
import { expect, test, type Browser } from '@playwright/test';
import { seedPeople, SHOTS, SLOW, type People } from './fixtures/attendance';

/**
 * Every laptop shows the app as a 1920px desktop does: the same things, in the same place, at the same relative size.
 * A page is measured on a 1920px screen first, and then on each laptop at that laptop's scale.
 * A MacBook is drawn at 90% at least, so it is compared with a desktop window of its own width / 0.9.
 */
test.setTimeout(240_000 * SLOW);

/**
 * Screen in real pixels and the system's scaling. `small`: a panel of 1366 real pixels cannot show desktop text at its exact
 * scale and stay readable, so there the text is a little bigger and things may shift; nothing may be missing or cut off.
 */
const LAPTOPS = [
  { name: 'windows-1920-at-150', w: 1920, h: 1080, dpr: 1.5 },
  { name: 'windows-1920-at-125', w: 1920, h: 1080, dpr: 1.25 },
  { name: 'windows-1920-at-175', w: 1920, h: 1080, dpr: 1.75 },
  { name: 'windows-1366-at-100', w: 1366, h: 768, dpr: 1, small: true },
  { name: 'windows-1366-at-150', w: 1366, h: 768, dpr: 1.5, small: true },
  { name: 'windows-2560-at-150', w: 2560, h: 1440, dpr: 1.5 },
  { name: 'macbook-air-13', w: 2880, h: 1800, dpr: 2, desktop: 1600 },
  { name: 'macbook-pro-14', w: 3024, h: 1964, dpr: 2, desktop: 1680 },
  { name: 'macbook-pro-16', w: 3456, h: 2234, dpr: 2 },
];
const PAGES = ['/dashboard', '/projects', '/issues', '/attendance', '/calendar', '/sales/dashboard', '/sales/campaigns', '/admin/employees', '/admin/settings/whatsapp-business'];

type Box = { key: string; x: number; y: number; w: number; h: number };

async function measure(browser: Browser, people: People, viewport: { width: number; height: number }, dpr: number, name: string, screen = viewport) {
  const context = await browser.newContext({ viewport, screen, deviceScaleFactor: dpr });
  const page = await context.newPage();
  await people.login(page, 'admin');
  const out: Record<string, { boxes: Box[]; extra: number; scale: number }> = {};
  for (const url of PAGES) {
    await page.goto(url);
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
    // Gone and still gone a moment later: a page can show its loader only after its code has arrived
    for (let quiet = 0; quiet < 3; quiet++) {
      await page.waitForTimeout(300);
      if (await page.locator('main .app-loader').count()) quiet = -1;
    }
    await page.waitForTimeout(500);
    out[url] = await page.evaluate(() => {
      const seen = new Map<string, number>();
      const boxes = [...document.querySelectorAll<HTMLElement>('header button, nav a, aside a, main h1, main h2, main h3, main button, main input, main svg[role="img"], main th')].flatMap((el) => {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return [];
        const label = `${el.tagName}:${(el.getAttribute('aria-label') || el.textContent || el.id).trim().slice(0, 40)}`;
        const n = (seen.get(label) ?? 0) + 1;
        seen.set(label, n);
        return [{ key: `${label}#${n}`, x: r.x, y: r.y + scrollY, w: r.width, h: r.height }];
      });
      return { boxes, extra: document.documentElement.scrollWidth - document.documentElement.clientWidth, scale: Number(getComputedStyle(document.documentElement).getPropertyValue('--ui-scale')) };
    });
    await page.screenshot({ path: path.join(SHOTS, `scale-${name}${url.replace(/\//g, '-')}.png`) });
  }
  await context.close();
  return out;
}

// One test per three laptops, so they can run side by side: --workers=3
test.describe.configure({ mode: 'parallel' });
for (const group of [LAPTOPS.slice(0, 3), LAPTOPS.slice(3, 6), LAPTOPS.slice(6)]) test(`the same picture as a desktop: ${group.map((l) => l.name).join(', ')}`, async ({ browser }) => {
  const people = await seedPeople(`scale${LAPTOPS.indexOf(group[0])}`, { admin: 'Scale Admin', manager: 'Scale Manager', emp: 'Scale Asha', emp2: 'Scale Ravi' });
  const desktops = new Map<number, Awaited<ReturnType<typeof measure>>>();
  await Promise.all([...new Set(group.map((l) => ('desktop' in l && l.desktop) || 1920))].map(async (width) => desktops.set(width, await measure(browser, people, { width, height: 950 }, 1, `desktop-${width}`, { width: 1920, height: 1080 }))));
  const problems: string[] = [];

  const check = async (l: (typeof LAPTOPS)[number]) => {
    const screen = { width: Math.floor(l.w / l.dpr), height: Math.floor((l.h / l.dpr) * 0.88) };
    const wide = 'desktop' in l && l.desktop ? l.desktop : 1920;
    const got = await measure(browser, people, screen, l.dpr, l.name);
    if (wide !== 1920) expect(got[PAGES[0]].scale, l.name).toBe(0.9);
    for (const url of PAGES) {
      const { boxes, extra, scale } = got[url];
      if (extra > 1) problems.push(`${l.name} ${url}: ${extra}px wider than the screen`);
      const mine = new Map(boxes.map((b) => [b.key, b]));
      const all = desktops.get(wide)![url].boxes;
      const missing = all.filter((b) => !mine.has(b.key)).map((b) => b.key);
      const moved = all.flatMap((b) => {
        const m = mine.get(b.key);
        if (!m) return [];
        const off = Math.max(Math.abs(m.x / screen.width - b.x / wide) * wide, Math.abs(m.w / scale - b.w));
        return off > 60 ? [`${b.key} by ${Math.round(off)}`] : [];
      });
      console.log(`${l.name} ${url} scale ${scale}: ${all.length} measured, ${missing.length} missing, ${moved.length} moved`);
      if (missing.length > all.length * 0.03) problems.push(`${l.name} ${url}: missing ${missing.slice(0, 6).join(' | ')}`);
      if (!('small' in l) && moved.length > all.length * 0.05) problems.push(`${l.name} ${url}: moved ${moved.slice(0, 6).join(' | ')}`);
    }
  };
  await Promise.all(group.map(check));
  expect(problems.join('\n')).toBe('');
});

test('a narrow window, a tablet and a phone keep their own size', async ({ browser }) => {
  const scaleOf = async (options: Parameters<Browser['newContext']>[0]) => {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    await page.goto('/login');
    const scale = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ui-scale').trim());
    await context.close();
    return Number(scale);
  };
  expect(await scaleOf({ viewport: { width: 960, height: 950 }, screen: { width: 1920, height: 1080 } })).toBe(1); // half a desktop
  expect(await scaleOf({ viewport: { width: 2560, height: 1300 }, screen: { width: 2560, height: 1440 } })).toBe(1);
  expect(await scaleOf({ viewport: { width: 1180, height: 820 }, screen: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })).toBe(1);
  expect(await scaleOf({ viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })).toBe(1);
  // Zooming in on a laptop makes the page narrower, not the screen: the text really gets bigger
  expect(await scaleOf({ viewport: { width: 1024, height: 500 }, screen: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 })).toBeCloseTo(0.667, 2);
});
