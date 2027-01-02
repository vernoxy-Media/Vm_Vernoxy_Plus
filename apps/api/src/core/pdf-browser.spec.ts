import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { findDownloadedBrowser } from './pdf-browser';

describe('findDownloadedBrowser', () => {
  let dir: string;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-browser-')); });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('finds the browser inside its version folders', () => {
    const folder = path.join(dir, 'chromium_headless_shell-1', 'chrome-linux');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'headless_shell'), '');
    expect(findDownloadedBrowser(dir)).toBe(path.join(folder, 'headless_shell'));
  });

  it('returns undefined for an empty or missing folder', () => {
    expect(findDownloadedBrowser(dir)).toBeUndefined();
    expect(findDownloadedBrowser(path.join(dir, 'none'))).toBeUndefined();
  });
});
