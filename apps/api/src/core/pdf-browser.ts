import * as fs from 'fs';
import * as path from 'path';

/**
 * Finds the Chromium that prints PDFs (quotations, employee documents, salary slips).
 *
 * A developer machine has Chrome or Edge. A hosted server has neither, so `scripts/install-pdf-browser.cjs` downloads a
 * headless Chromium into `apps/api/.pdf-browser` while the API is built, and it is found here.
 */
const SYSTEM_BROWSERS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

const BROWSER_FILES = new Set(['chrome-headless-shell', 'headless_shell', 'chrome-headless-shell.exe', 'headless_shell.exe']);

/** The downloaded browser inside `dir`, whatever version folder it is in. */
export function findDownloadedBrowser(dir: string, depth = 3): string | undefined {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return undefined;
  }
  const hit = entries.find((e) => e.isFile() && BROWSER_FILES.has(e.name));
  if (hit) return path.join(dir, hit.name);
  if (depth === 0) return undefined;
  for (const e of entries) {
    const found = e.isDirectory() ? findDownloadedBrowser(path.join(dir, e.name), depth - 1) : undefined;
    if (found) return found;
  }
  return undefined;
}

export function resolvePdfBrowser(): string | undefined {
  const configured = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROME_PATH,
  ].filter((p): p is string => Boolean(p));
  const existing = [...configured, ...SYSTEM_BROWSERS].find((p) => fs.existsSync(p));
  if (existing) return existing;
  // Run from apps/api (pnpm --filter) or from the repository root
  for (const dir of [path.resolve(process.cwd(), '.pdf-browser'), path.resolve(process.cwd(), 'apps/api/.pdf-browser')]) {
    const found = findDownloadedBrowser(dir);
    if (found) return found;
  }
  return undefined;
}
