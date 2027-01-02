/**
 * Downloads the headless Chromium that prints PDFs into apps/api/.pdf-browser (read by src/core/pdf-browser.ts).
 * Runs as part of `build`, but only on Render (which sets RENDER=true) or with INSTALL_PDF_BROWSER=true: a developer
 * machine uses its own Chrome or Edge. A failed download does not stop the release; only PDFs stay unavailable.
 */
const { spawnSync } = require('child_process');
const path = require('path');

if (process.env.RENDER !== 'true' && process.env.INSTALL_PDF_BROWSER !== 'true') process.exit(0);

const cli = path.join(path.dirname(require.resolve('playwright-core/package.json')), 'cli.js');
const res = spawnSync(process.execPath, [cli, 'install', '--only-shell', 'chromium'], {
  stdio: 'inherit',
  env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: path.resolve(__dirname, '..', '.pdf-browser') },
});
if (res.status !== 0) console.warn('WARNING: the PDF browser could not be installed. Quotation, document and salary slip PDFs will not work.');
