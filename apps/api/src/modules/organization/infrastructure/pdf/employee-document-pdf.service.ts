import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { chromium, type Browser } from 'playwright-core';

const SYSTEM_BROWSER_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

function resolveExecutablePath(): string | undefined {
  const envCandidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROME_PATH,
  ].filter((p): p is string => Boolean(p));

  for (const p of [...envCandidates, ...SYSTEM_BROWSER_CANDIDATES]) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {
      // ignore
    }
  }
  return undefined;
}

@Injectable()
export class EmployeeDocumentPdfService implements OnModuleDestroy {
  private readonly logger = new Logger(EmployeeDocumentPdfService.name);
  private browserPromise: Promise<Browser> | null = null;
  private cachedWatermarkDataUri: string | null | undefined = undefined;

  getWatermarkDataUri(): string | null {
    if (this.cachedWatermarkDataUri !== undefined) {
      return this.cachedWatermarkDataUri;
    }

    const candidates = [
      path.resolve(process.cwd(), 'apps/web/public/vernoxy_watermark.png'),
      path.resolve(process.cwd(), '../web/public/vernoxy_watermark.png'),
      path.resolve(__dirname, '../../../../../../apps/web/public/vernoxy_watermark.png'),
      path.resolve(__dirname, '../../../../../../../apps/web/public/vernoxy_watermark.png'),
    ];

    for (const candidate of candidates) {
      try {
        if (fs.existsSync(candidate)) {
          const base64 = fs.readFileSync(candidate).toString('base64');
          this.cachedWatermarkDataUri = `data:image/png;base64,${base64}`;
          return this.cachedWatermarkDataUri;
        }
      } catch {
        // ignore read error and try next candidate
      }
    }

    this.logger.warn('vernoxy_watermark.png not found for PDF watermark embedding.');
    this.cachedWatermarkDataUri = null;
    return null;
  }

  injectWatermarkHtml(
    bodyHtml: string,
    fixed = false,
    includeWatermark = true,
  ): string {
    const dataUri = includeWatermark ? this.getWatermarkDataUri() : null;
    const pos = fixed ? 'fixed' : 'absolute';
    const watermarkTag =
      dataUri && !bodyHtml.includes('vernoxy_watermark')
        ? `<img src="${dataUri}" alt="" aria-hidden="true" style="position: ${pos}; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 170mm; max-width: 85%; height: auto; opacity: 0.6; pointer-events: none; z-index: 20; mix-blend-mode: multiply;" />`
        : '';

    const letterheadHeader = `
      <div style="display: flex; align-items: center; gap: 8px; padding: ${fixed ? '0' : '8mm'} 0 0 10mm;">
        <div style="flex-shrink: 0; text-align: center; width: 66mm;">
          <svg viewBox="0 0 360 72" style="width: 66mm; height: auto; max-height: 16mm; display: block;" xmlns="http://www.w3.org/2000/svg">
            <polygon points="6,10 24,10 42,54 58,10 74,10 48,64 34,64" fill="#2A3038" />
            <polygon points="6,10 24,10 38,44 26,50" fill="#1269BA" />
            <text x="76" y="56" font-family="Verdana, sans-serif" font-weight="700" font-size="44" letter-spacing="2" fill="#2A3038">ERN</text>
            <circle cx="196" cy="40" r="16" fill="none" stroke="#2A3038" stroke-width="5.5" />
            <polygon points="196,35 206,57 186,57" fill="#1269BA" />
            <text x="220" y="56" font-family="Verdana, sans-serif" font-weight="700" font-size="44" letter-spacing="2" fill="#2A3038">XY</text>
          </svg>
          <div style="font-size: 7.5pt; letter-spacing: 0.14em; color: #000000; margin-top: 2px; font-weight: 600;">
            IDEAS. EXECUTION. RESULTS.
          </div>
        </div>
        <div style="flex: 1; height: 3.5px; background: linear-gradient(90deg, #56B4E9 0%, #1269BA 100%); margin-top: -6px;"></div>
      </div>
    `;

    // In PDF mode (fixed=true), the footer is rendered via Playwright's footerTemplate inside the
    // reserved bottom page margin so body content (e.g. Terms & Conditions) never overlaps it.
    const letterheadFooter = fixed
      ? ''
      : `<div style="margin-top: auto; padding: 12px 25mm 10px 25mm; text-align: center; font-size: 9.5pt; color: #000000; line-height: 1.35; font-family: Verdana, sans-serif;">
          Office No. 07-08, Second Floor, KBC Complex, Dharampur<br/>
          Chokdi, Valsad, Gujarat 396001<br/>
          &#9742; 96241-50967
        </div>`;

    return `
      <div style="position: relative; ${fixed ? '' : 'min-height: 240mm; '}display: flex; flex-direction: column; font-family: Verdana, sans-serif; font-size: 11pt; color: #000000; background: #ffffff;">
        ${watermarkTag}
        <div style="position: relative; z-index: 1; flex: 1; display: flex; flex-direction: column;">
          ${letterheadHeader}
          <div style="flex: 1; padding: 5mm 25mm ${fixed ? '0' : '8mm'} 25mm;">${bodyHtml}</div>
          ${letterheadFooter}
        </div>
      </div>
    `;
  }

  private async getBrowser(): Promise<Browser> {
    if (!this.browserPromise) {
      const executablePath = resolveExecutablePath();
      this.browserPromise = chromium
        .launch({
          headless: true,
          ...(executablePath ? { executablePath } : {}),
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
          ],
        })
        .catch((err) => {
          this.browserPromise = null;
          throw err;
        });
    }
    return this.browserPromise;
  }

  async renderHtmlToPdf(
    title: string,
    bodyHtml: string,
    options?: { watermark?: boolean; letterhead?: boolean },
  ): Promise<Buffer> {
    const safeTitle = title.replace(/[<>&"']/g, '');
    const useLetterhead = Boolean(options?.letterhead || options?.watermark);
    const contentHtml = useLetterhead
      ? this.injectWatermarkHtml(bodyHtml, true, Boolean(options?.watermark))
      : bodyHtml;
    const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: ${useLetterhead ? '8mm 0 28mm 0' : '12mm 14mm'};
    }
    body {
      font-family: Verdana, sans-serif;
      font-size: 11pt;
      line-height: 1.5;
      color: #000000;
      background: #ffffff;
      margin: 0;
      padding: 0;
    }
    h1 { font-size: 18pt; font-weight: 700; color: #000000; margin: 0 0 8px 0; }
    h2 { font-size: 15pt; font-weight: 700; color: #000000; margin: 0 0 8px 0; }
    h3 { font-size: 12.5pt; font-weight: 700; color: #000000; margin: 0 0 6px 0; }
    h4 { font-size: 11pt; font-weight: 700; color: #000000; margin: 0 0 6px 0; }
    p { margin: 0 0 8px 0; }
    p:empty::before { content: '\\00a0'; }
    ul { list-style-type: disc; padding-left: 20px; margin: 0 0 8px 0; }
    ol { list-style-type: decimal; padding-left: 20px; margin: 0 0 8px 0; }
    li { margin-bottom: 3px; }
    li p { margin: 0; }
    table { border-collapse: collapse; width: 100%; margin: 10px 0; table-layout: fixed; }
    th, td { border: 1px solid #94a3b8; padding: 6px 10px; text-align: left; vertical-align: top; word-wrap: break-word; }
    th { background-color: #f1f5f9; font-weight: 700; }
    th p, td p { margin: 0; }
  </style>
</head>
<body>${contentHtml}</body>
</html>`;

    const browser = await this.getBrowser();
    const context = await browser.newContext({
      javaScriptEnabled: false,
      offline: true,
    });

    try {
      const page = await context.newPage();
      await page.route('**/*', (route) => {
        const url = route.request().url();
        if (url.startsWith('data:') || url === 'about:blank') {
          return route.continue();
        }
        this.logger.warn(`Blocked external PDF resource request: ${url}`);
        return route.abort();
      });

      await page.setContent(fullHtml, { waitUntil: 'load' });
      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        displayHeaderFooter: useLetterhead,
        headerTemplate: '<span></span>',
        footerTemplate: useLetterhead
          ? `<div style="width: 100%; padding: 0 25mm 6mm 25mm; text-align: center; font-size: 9.5pt; color: #000000; line-height: 1.35; font-family: Verdana, sans-serif; -webkit-print-color-adjust: exact;">
              Office No. 07-08, Second Floor, KBC Complex, Dharampur<br/>
              Chokdi, Valsad, Gujarat 396001<br/>
              &#9742; 96241-50967
            </div>`
          : '<span></span>',
        margin: useLetterhead
          ? { top: '8mm', right: '0mm', bottom: '28mm', left: '0mm' }
          : { top: '12mm', right: '14mm', bottom: '12mm', left: '14mm' },
      });
      return Buffer.from(pdfBytes);
    } finally {
      await context.close();
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.browserPromise) {
      try {
        const browser = await this.browserPromise;
        await browser.close();
      } catch {
        // ignore close errors during shutdown
      } finally {
        this.browserPromise = null;
      }
    }
  }
}
