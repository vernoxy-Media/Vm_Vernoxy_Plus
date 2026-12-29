import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { chromium, type Browser } from 'playwright-core';
import { Quotation } from '../../domain/entities/quotation';
import {
  buildQuotationPdfHtml,
  type QuotationPdfAssets,
} from '../../domain/services/quotation-html.service';

const SYSTEM_BROWSER_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

function resolveAssetDataUri(fileName: string, mime: string, webFallback = false): string {
  const candidates = [
    path.resolve(__dirname, `../../assets/${fileName}`),
    path.resolve(process.cwd(), `src/modules/sales/assets/${fileName}`),
    path.resolve(process.cwd(), `apps/api/src/modules/sales/assets/${fileName}`),
    ...(webFallback
      ? [
          path.resolve(process.cwd(), `../web/src/assets/${fileName}`),
          path.resolve(process.cwd(), `apps/web/src/assets/${fileName}`),
        ]
      : []),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const b64 = fs.readFileSync(p).toString('base64');
        return `data:${mime};base64,${b64}`;
      }
    } catch {
      // try next path
    }
  }
  return '';
}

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
export class QuotationPdfService implements OnModuleDestroy {
  private readonly logger = new Logger(QuotationPdfService.name);
  private readonly assets: QuotationPdfAssets;
  private browserPromise: Promise<Browser> | null = null;

  constructor() {
    this.assets = {
      logoDataUri: resolveAssetDataUri('logo.png', 'image/png', true),
      coverPhotoDataUri: resolveAssetDataUri('cover-photo.jpg', 'image/jpeg'),
      aboutPhotoDataUri: resolveAssetDataUri('about-photo.jpg', 'image/jpeg'),
    };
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

  private resolveAssetsForQuotation(quotation: Quotation): QuotationPdfAssets {
    return {
      logoDataUri:
        quotation.logo_photo === 'none'
          ? ''
          : quotation.logo_photo || this.assets.logoDataUri,
      coverPhotoDataUri:
        quotation.cover_photo === 'none'
          ? undefined
          : quotation.cover_photo || this.assets.coverPhotoDataUri,
      aboutPhotoDataUri:
        quotation.about_photo === 'none'
          ? undefined
          : quotation.about_photo || this.assets.aboutPhotoDataUri,
    };
  }

  async renderQuotationPdf(quotation: Quotation): Promise<Buffer> {
    const resolvedAssets = this.resolveAssetsForQuotation(quotation);
    const html = buildQuotationPdfHtml(quotation, resolvedAssets);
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

      await page.setContent(html, { waitUntil: 'load' });
      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: {
          top: '16mm',
          right: '14mm',
          bottom: '16mm',
          left: '14mm',
        },
      });
      return Buffer.from(pdfBytes);
    } finally {
      await context.close();
    }
  }

  /**
   * Renders the full-bleed Cover Page and About/Services Page to high-DPI PNGs
   * so Word (.docx) exports match the PDF cover & about pages pixel-for-pixel.
   */
  async renderQuotationPageImages(
    quotation: Quotation,
  ): Promise<{ coverPng: Buffer; aboutPng?: Buffer }> {
    const resolvedAssets = this.resolveAssetsForQuotation(quotation);
    const html = buildQuotationPdfHtml(quotation, resolvedAssets);
    const browser = await this.getBrowser();
    const context = await browser.newContext({
      javaScriptEnabled: false,
      offline: true,
      viewport: { width: 794, height: 1123 },
      deviceScaleFactor: 2,
    });

    try {
      const page = await context.newPage();
      await page.route('**/*', (route) => {
        const url = route.request().url();
        if (url.startsWith('data:') || url === 'about:blank') {
          return route.continue();
        }
        this.logger.warn(`Blocked external quotation image resource request: ${url}`);
        return route.abort();
      });

      await page.setContent(html, { waitUntil: 'load' });

      const coverPng = Buffer.from(
        await page.locator('.q-cover-page').screenshot({ type: 'png' }),
      );

      let aboutPng: Buffer | undefined;
      const aboutLocator = page.locator('.q-about-page');
      if ((await aboutLocator.count()) > 0) {
        aboutPng = Buffer.from(await aboutLocator.screenshot({ type: 'png' }));
      }

      return { coverPng, aboutPng };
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
