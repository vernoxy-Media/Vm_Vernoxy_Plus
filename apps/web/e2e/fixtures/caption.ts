import type { Page } from '@playwright/test';

/** Set by scripts/watch-phase5c.ps1: slow, captioned run for a person watching the browser. */
export const WATCHING = Number(process.env.PW_SLOW_MO) > 0;

/** Shows the current step at the bottom of the page. Drawn with CSS so text locators never match it. */
export async function caption(page: Page, text: string) {
  if (!WATCHING) return;
  await page.evaluate((t) => {
    if (!document.getElementById('e2e-caption')) {
      const style = document.createElement('style');
      style.id = 'e2e-caption';
      style.textContent =
        'html::after{content:attr(data-e2e-caption);position:fixed;left:50%;bottom:16px;transform:translateX(-50%);' +
        'z-index:2147483647;pointer-events:none;width:max-content;max-width:90vw;padding:10px 18px;border-radius:6px;' +
        'background:#172B4D;color:#fff;font:600 16px sans-serif}';
      document.head.appendChild(style);
    }
    document.documentElement.setAttribute('data-e2e-caption', t);
  }, text);
  await page.waitForTimeout(1500);
}
