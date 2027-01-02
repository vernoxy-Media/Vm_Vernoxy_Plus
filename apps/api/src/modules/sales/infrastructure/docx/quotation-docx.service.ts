import { Injectable, Logger, Optional } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import sharp from 'sharp';
import {
  AlignmentType,
  BorderStyle,
  convertMillimetersToTwip,
  Document,
  Footer,
  Header,
  HorizontalPositionAlign,
  HorizontalPositionRelativeFrom,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  TextWrappingType,
  UnderlineType,
  VerticalAlign,
  VerticalPositionAlign,
  VerticalPositionRelativeFrom,
  WidthType,
  type ISectionOptions,
} from 'docx';
import {
  convertNodesToBlocks,
  getVernoxyLogoPng,
  getVernoxyNumberingConfig,
  parseHtmlToAst,
  stripUnresolvedTokens,
} from '../../../../core/docx/html-to-docx';
import { Quotation } from '../../domain/entities/quotation';
import {
  extractMajorServiceTitles,
  formatIndianCurrency,
  formatPrintDate,
  renderRichQuotationHtml,
  stripPlaceholders,
} from '../../domain/services/quotation-html.service';
import { QuotationPdfService } from '../pdf/quotation-pdf.service';

function loadSalesAssetBuffer(fileName: string): Buffer | null {
  const candidates = [
    path.resolve(__dirname, `../../assets/${fileName}`),
    path.resolve(process.cwd(), `src/modules/sales/assets/${fileName}`),
    path.resolve(process.cwd(), `apps/api/src/modules/sales/assets/${fileName}`),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        return fs.readFileSync(p);
      }
    } catch {
      // ignore
    }
  }
  return null;
}

const FONT_FAMILY = 'Calibri';
const FONT_SIZE_HALF_PT = 21; // 10.5pt matching PDF

const NO_BORDER = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

const TABLE_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 4, color: '1F2937' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: '1F2937' },
  left: { style: BorderStyle.SINGLE, size: 4, color: '1F2937' },
  right: { style: BorderStyle.SINGLE, size: 4, color: '1F2937' },
};

function richTextToDocxBlocks(raw: string | null | undefined, fontSizePt = 10.5): Array<Paragraph | Table> {
  if (!raw?.trim()) return [];
  const html = stripUnresolvedTokens(renderRichQuotationHtml(raw));
  const ast = parseHtmlToAst(html);
  return convertNodesToBlocks(ast, {}, FONT_FAMILY, fontSizePt * 2);
}

function makeTableCell(
  children: Array<Paragraph | Table>,
  opts: {
    widthPct?: number;
    fill?: string;
    colSpan?: number;
    borders?: {
      top?: { style: (typeof BorderStyle)[keyof typeof BorderStyle]; size: number; color: string };
      bottom?: { style: (typeof BorderStyle)[keyof typeof BorderStyle]; size: number; color: string };
      left?: { style: (typeof BorderStyle)[keyof typeof BorderStyle]; size: number; color: string };
      right?: { style: (typeof BorderStyle)[keyof typeof BorderStyle]; size: number; color: string };
    };
  } = {},
): TableCell {
  return new TableCell({
    children: children.length > 0 ? children : [new Paragraph({ children: [] })],
    width: opts.widthPct ? { size: opts.widthPct, type: WidthType.PERCENTAGE } : undefined,
    columnSpan: opts.colSpan && opts.colSpan > 1 ? opts.colSpan : undefined,
    verticalAlign: VerticalAlign.TOP,
    shading: opts.fill ? { type: ShadingType.CLEAR, color: 'auto', fill: opts.fill } : undefined,
    margins: { top: 90, bottom: 90, left: 120, right: 120 },
    borders: opts.borders ?? TABLE_BORDERS,
  });
}

function makeCellParagraph(
  text: string,
  opts: {
    bold?: boolean;
    color?: string;
    sizePt?: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
  } = {},
): Paragraph {
  return new Paragraph({
    alignment: opts.align ?? AlignmentType.LEFT,
    spacing: { before: 0, after: 40, line: 280 },
    children: [
      new TextRun({
        text: stripUnresolvedTokens(text),
        font: FONT_FAMILY,
        size: (opts.sizePt ?? 10.5) * 2,
        bold: opts.bold,
        color: opts.color ?? '111827',
      }),
    ],
  });
}

type DocxImageAsset = { data: Buffer; type: 'png' | 'jpg' };

async function resolveQuotationImageAsset(
  customVal: string | null | undefined,
  defaultBuffer: Buffer | null,
  defaultType: 'png' | 'jpg',
): Promise<DocxImageAsset | null> {
  if (customVal === 'none') return null;
  if (customVal && customVal.startsWith('data:image/')) {
    const match = customVal.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i);
    if (match) {
      const rawBuf = Buffer.from(match[2], 'base64');
      const fmt = match[1].toLowerCase();
      if (fmt === 'png') return { data: rawBuf, type: 'png' };
      if (fmt === 'jpg' || fmt === 'jpeg') return { data: rawBuf, type: 'jpg' };
      if (fmt === 'webp') {
        const pngBuf = await sharp(rawBuf).png().toBuffer();
        return { data: pngBuf, type: 'png' };
      }
    }
  }
  return defaultBuffer ? { data: defaultBuffer, type: defaultType } : null;
}

async function buildWatermarkHeader(logoAsset: DocxImageAsset | null): Promise<Header> {
  if (!logoAsset) return new Header({ children: [] });
  try {
    const meta = await sharp(logoAsset.data).metadata();
    const { data, info } = await sharp(logoAsset.data)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    for (let i = 3; i < data.length; i += 4) {
      data[i] = Math.round(data[i] * 0.06);
    }
    const watermarkPng = await sharp(data, {
      raw: { width: info.width, height: info.height, channels: 4 },
    })
      .png()
      .toBuffer();

    const targetWidthPx = 415; // ~110mm at 96dpi matching PDF .q-watermark
    const ratio = (meta.height || 100) / (meta.width || 400);
    const targetHeightPx = Math.max(1, Math.round(targetWidthPx * ratio));

    return new Header({
      children: [
        new Paragraph({
          spacing: { before: 0, after: 0 },
          children: [
            new ImageRun({
              data: watermarkPng,
              type: 'png',
              transformation: { width: targetWidthPx, height: targetHeightPx },
              floating: {
                horizontalPosition: {
                  relative: HorizontalPositionRelativeFrom.PAGE,
                  align: HorizontalPositionAlign.CENTER,
                },
                verticalPosition: {
                  relative: VerticalPositionRelativeFrom.PAGE,
                  align: VerticalPositionAlign.CENTER,
                },
                behindDocument: true,
                allowOverlap: true,
                wrap: { type: TextWrappingType.NONE },
              },
            }),
          ],
        }),
      ],
    });
  } catch {
    return new Header({ children: [] });
  }
}

function buildFullBleedImageSection(pngBuffer: Buffer): ISectionOptions {
  return {
    properties: {
      page: {
        size: {
          width: convertMillimetersToTwip(210),
          height: convertMillimetersToTwip(297),
        },
        margin: {
          top: 0,
          bottom: 0,
          left: 0,
          right: 0,
          header: 0,
          footer: 0,
        },
      },
    },
    headers: { default: new Header({ children: [] }) },
    footers: { default: new Footer({ children: [] }) },
    children: [
      new Paragraph({
        spacing: { before: 0, after: 0 },
        children: [
          new ImageRun({
            data: pngBuffer,
            type: 'png',
            transformation: { width: 794, height: 1123 },
            floating: {
              horizontalPosition: {
                relative: HorizontalPositionRelativeFrom.PAGE,
                offset: 0,
              },
              verticalPosition: {
                relative: VerticalPositionRelativeFrom.PAGE,
                offset: 0,
              },
              behindDocument: true,
              allowOverlap: true,
              wrap: { type: TextWrappingType.NONE },
            },
          }),
        ],
      }),
    ],
  };
}

@Injectable()
export class QuotationDocxService {
  private readonly logger = new Logger(QuotationDocxService.name);

  constructor(
    @Optional() private readonly pdfService?: QuotationPdfService,
  ) {}

  async renderQuotationDocx(q: Quotation): Promise<Buffer> {
    const defaultLogoPng = await getVernoxyLogoPng();
    const defaultCoverBuf = loadSalesAssetBuffer('cover-photo.jpg');
    const defaultAboutBuf = loadSalesAssetBuffer('about-photo.jpg');

    const [logoAsset, coverAsset, aboutAsset] = await Promise.all([
      resolveQuotationImageAsset(q.logo_photo, defaultLogoPng, 'png'),
      resolveQuotationImageAsset(q.cover_photo, defaultCoverBuf, 'jpg'),
      resolveQuotationImageAsset(q.about_photo, defaultAboutBuf, 'jpg'),
    ]);

    let pageImages: { coverPng: Buffer; aboutPng?: Buffer } | null = null;
    if (this.pdfService) {
      try {
        pageImages = await this.pdfService.renderQuotationPageImages(q);
      } catch (err) {
        this.logger.warn(
          `Falling back to native DOCX cover/about layout: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    const cleanClientName = stripPlaceholders(q.kind_attn_client_name);
    const cleanCompanyName = stripPlaceholders(q.kind_attn_company_name);
    const cleanLocation = stripPlaceholders(q.kind_attn_location);
    const cleanContactPerson = stripPlaceholders(q.contact_person);
    const attnPerson = cleanClientName || cleanContactPerson;

    const hasNumericAmounts = q.items.some(
      (it) =>
        (it.amount !== null && it.amount !== undefined && !Number.isNaN(Number(it.amount))) ||
        Boolean(it.amount_note && /^\d+(\.\d+)?$/.test(it.amount_note.trim())),
    );
    const numericTotal = q.items.reduce((sum, it) => {
      if (it.amount !== null && it.amount !== undefined && !Number.isNaN(Number(it.amount))) {
        return sum + Number(it.amount);
      }
      const note = it.amount_note?.trim() ?? '';
      if (note && /^\d+(\.\d+)?$/.test(note)) {
        return sum + Number(note);
      }
      return sum;
    }, 0);
    const gstPercent = Number(q.gst_percent ?? 0);
    const gstAmount = Math.round(numericTotal * gstPercent) / 100;
    const grandTotal = Math.round((numericTotal + gstAmount) * 100) / 100;

    const sections: ISectionOptions[] = [];
    const hasAboutOrServices = Boolean(q.about_us?.trim() || q.major_services?.trim());

    if (pageImages?.coverPng) {
      sections.push(buildFullBleedImageSection(pageImages.coverPng));
    }

    if (hasAboutOrServices && pageImages?.aboutPng) {
      sections.push(buildFullBleedImageSection(pageImages.aboutPng));
    }

    const fallbackChildren: Array<Paragraph | Table> = [];
    const useNativeCover = !pageImages?.coverPng;
    const useNativeAbout = hasAboutOrServices && !pageImages?.aboutPng;

    const children: Array<Paragraph | Table> = fallbackChildren;

    const makeBrandBlock = () => [
      ...(logoAsset
        ? [
            new Paragraph({
              spacing: { after: 30 },
              children: [
                new ImageRun({
                  data: logoAsset.data,
                  transformation: { width: 165, height: 33 },
                  type: logoAsset.type,
                }),
              ],
            }),
          ]
        : []),
      new Paragraph({
        spacing: { after: 120 },
        border: {
          bottom: { style: BorderStyle.SINGLE, size: 18, color: '0284C7' },
        },
        children: [
          new TextRun({
            text: 'IDEA · EXECUTION · RESULT',
            font: FONT_FAMILY,
            size: 16,
            bold: true,
            color: '475569',
          }),
        ],
      }),
    ];

    // ---------------------------------------------------------
    // 1. COVER PAGE (fallback if Playwright screenshot unavailable)
    // ---------------------------------------------------------
    if (useNativeCover) {
    const coverHeroParagraphs: Paragraph[] = [
      ...makeBrandBlock(),
      new Paragraph({
        spacing: { before: 160, after: 30 },
        children: [
          new TextRun({
            text: 'BUDGETARY',
            font: FONT_FAMILY,
            size: 28,
            bold: true,
            color: '0284C7',
          }),
        ],
      }),
      new Paragraph({
        spacing: { after: 60 },
        children: [
          new TextRun({
            text: 'QUOTATION',
            font: FONT_FAMILY,
            size: 54,
            bold: true,
            color: '0F172A',
          }),
        ],
      }),
      new Paragraph({
        spacing: { after: 50 },
        border: {
          top: { style: BorderStyle.SINGLE, size: 18, color: '38BDF8' },
        },
        children: [
          new TextRun({
            text: 'FOR',
            font: FONT_FAMILY,
            size: 20,
            bold: true,
            color: '64748B',
          }),
        ],
      }),
      new Paragraph({
        spacing: { after: 180 },
        children: [
          new TextRun({
            text: stripUnresolvedTokens(q.title || q.service_type || ''),
            font: FONT_FAMILY,
            size: 28,
            bold: true,
            color: '111827',
          }),
        ],
      }),
    ];

    if (coverAsset) {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              cantSplit: true,
              children: [
                makeTableCell(coverHeroParagraphs, {
                  widthPct: 62,
                  borders: NO_BORDER,
                }),
                makeTableCell(
                  [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      children: [
                        new ImageRun({
                          data: coverAsset.data,
                          transformation: { width: 190, height: 190 },
                          type: coverAsset.type,
                        }),
                      ],
                    }),
                  ],
                  {
                    widthPct: 38,
                    borders: NO_BORDER,
                  },
                ),
              ],
            }),
          ],
        }),
      );
    } else {
      children.push(...coverHeroParagraphs);
    }

    // 4 Pillars Table
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              'ERP / CRM Solutions',
              'Web & App Development',
              'System Integration',
              'Business Optimization',
            ].map((pillar) =>
              makeTableCell(
                [
                  makeCellParagraph(pillar, {
                    bold: true,
                    sizePt: 9.5,
                    color: '0353A4',
                    align: AlignmentType.CENTER,
                  }),
                ],
                {
                  widthPct: 25,
                  fill: 'F0F9FF',
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 4, color: 'BAE6FD' },
                    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'BAE6FD' },
                    left: { style: BorderStyle.SINGLE, size: 4, color: 'BAE6FD' },
                    right: { style: BorderStyle.SINGLE, size: 4, color: 'BAE6FD' },
                  },
                },
              ),
            ),
          }),
        ],
      }),
      new Paragraph({ spacing: { after: 180 }, children: [] }),
    );

    // Kind Attn Banner (Navy + Cyan left accent matching PDF)
    const kindAttnParagraphs: Paragraph[] = [
      makeCellParagraph(`Kind Attn- ${attnPerson || 'Client'}`, {
        bold: true,
        sizePt: 11.5,
        color: 'E2E8F0',
      }),
    ];
    if (cleanCompanyName) {
      kindAttnParagraphs.push(
        makeCellParagraph(`M/s ${cleanCompanyName}`, {
          bold: true,
          sizePt: 13.5,
          color: 'FFFFFF',
        }),
      );
    }
    if (cleanLocation) {
      kindAttnParagraphs.push(
        makeCellParagraph(cleanLocation, {
          sizePt: 10.5,
          color: 'CBD5E1',
        }),
      );
    }

    children.push(
      new Table({
        width: { size: 78, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              makeTableCell(kindAttnParagraphs, {
                widthPct: 100,
                fill: '003566',
                borders: {
                  top: { style: BorderStyle.NONE, size: 0, color: '003566' },
                  bottom: { style: BorderStyle.NONE, size: 0, color: '003566' },
                  right: { style: BorderStyle.NONE, size: 0, color: '003566' },
                  left: { style: BorderStyle.SINGLE, size: 36, color: '00B4D8' },
                },
              }),
            ],
          }),
        ],
      }),
      new Paragraph({ spacing: { after: 160 }, children: [] }),
    );

    // Offer Number / Date / Revision Table
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            tableHeader: true,
            cantSplit: true,
            children: [
              makeTableCell([makeCellParagraph('OFFER NUMBER', { bold: true, sizePt: 10 })], {
                widthPct: 56,
                fill: 'D9D9D9',
              }),
              makeTableCell([makeCellParagraph('DATE', { bold: true, sizePt: 10 })], {
                widthPct: 24,
                fill: 'D9D9D9',
              }),
              makeTableCell([makeCellParagraph('REVISION', { bold: true, sizePt: 10 })], {
                widthPct: 20,
                fill: 'D9D9D9',
              }),
            ],
          }),
          new TableRow({
            cantSplit: true,
            children: [
              makeTableCell([makeCellParagraph(q.offer_number || '', { bold: true })], {
                widthPct: 56,
              }),
              makeTableCell([
                makeCellParagraph(formatPrintDate(q.quotation_date)),
                ...(q.valid_until ? [makeCellParagraph(`Valid until ${formatPrintDate(q.valid_until)}`, { bold: true })] : []),
              ], {
                widthPct: 24,
              }),
              makeTableCell([makeCellParagraph(String(q.revision ?? 0).padStart(2, '0'))], {
                widthPct: 20,
              }),
            ],
          }),
        ],
      }),
      new Paragraph({ spacing: { after: 220 }, children: [] }),
    );

    // Prepared By Table
    children.push(
      new Paragraph({
        spacing: { after: 80 },
        children: [
          new TextRun({
            text: 'Prepared By',
            font: FONT_FAMILY,
            size: 23,
            bold: true,
            color: '2F75B5',
          }),
        ],
      }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            tableHeader: true,
            cantSplit: true,
            children: [
              makeTableCell([makeCellParagraph('Name', { bold: true, sizePt: 10 })], {
                widthPct: 26,
                fill: 'D9D9D9',
              }),
              makeTableCell([makeCellParagraph('Date', { bold: true, sizePt: 10 })], {
                widthPct: 18,
                fill: 'D9D9D9',
              }),
              makeTableCell([makeCellParagraph('Email Address', { bold: true, sizePt: 10 })], {
                widthPct: 32,
                fill: 'D9D9D9',
              }),
              makeTableCell([makeCellParagraph('Contact Number', { bold: true, sizePt: 10 })], {
                widthPct: 24,
                fill: 'D9D9D9',
              }),
            ],
          }),
          new TableRow({
            cantSplit: true,
            children: [
              makeTableCell([makeCellParagraph(q.prepared_by_name || '')], { widthPct: 26 }),
              makeTableCell([makeCellParagraph(formatPrintDate(q.prepared_by_date))], {
                widthPct: 18,
              }),
              makeTableCell(
                [makeCellParagraph(q.prepared_by_email || 'vernoxymedia@gmail.com')],
                { widthPct: 32 },
              ),
              makeTableCell(
                [makeCellParagraph(q.prepared_by_phone || '+91 90546 82018')],
                { widthPct: 24 },
              ),
            ],
          }),
        ],
      }),
      new Paragraph({
        spacing: { before: 280 },
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            text: 'www.vernoxy.com   |   vernoxymedia@gmail.com   |   +91 9624150967 | +91 9054682018',
            font: FONT_FAMILY,
            size: 18,
            color: '475569',
          }),
        ],
      }),
      new Paragraph({ children: [new PageBreak()] }),
    );
    }

    // ---------------------------------------------------------
    // 2. ABOUT US & OUR MAJOR SERVICES (fallback if Playwright screenshot unavailable)
    // ---------------------------------------------------------
    if (useNativeAbout) {
      children.push(...makeBrandBlock());

      if (q.about_us?.trim()) {
        const aboutLeftBlocks: Array<Paragraph | Table> = [
          new Paragraph({
            keepNext: true,
            spacing: { before: 60, after: 60 },
            border: {
              bottom: { style: BorderStyle.SINGLE, size: 14, color: '38BDF8' },
            },
            children: [
              new TextRun({
                text: 'ABOUT ',
                font: FONT_FAMILY,
                size: 28,
                bold: true,
                color: '0F172A',
              }),
              new TextRun({
                text: 'US',
                font: FONT_FAMILY,
                size: 28,
                bold: true,
                color: '0284C7',
              }),
            ],
          }),
          ...richTextToDocxBlocks(q.about_us, 10),
        ];

        if (aboutAsset) {
          children.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: [
                new TableRow({
                  cantSplit: true,
                  children: [
                    makeTableCell(aboutLeftBlocks, {
                      widthPct: 62,
                      borders: NO_BORDER,
                    }),
                    makeTableCell(
                      [
                        new Paragraph({
                          alignment: AlignmentType.RIGHT,
                          children: [
                            new ImageRun({
                              data: aboutAsset.data,
                              transformation: { width: 175, height: 175 },
                              type: aboutAsset.type,
                            }),
                          ],
                        }),
                      ],
                      {
                        widthPct: 38,
                        borders: NO_BORDER,
                      },
                    ),
                  ],
                }),
              ],
            }),
          );
        } else {
          children.push(...aboutLeftBlocks);
        }
      }

      if (q.major_services?.trim()) {
        children.push(
          new Paragraph({
            keepNext: true,
            spacing: { before: 160, after: 100 },
            border: {
              bottom: { style: BorderStyle.SINGLE, size: 14, color: '38BDF8' },
            },
            children: [
              new TextRun({
                text: 'OUR MAJOR ',
                font: FONT_FAMILY,
                size: 28,
                bold: true,
                color: '0F172A',
              }),
              new TextRun({
                text: 'SERVICES',
                font: FONT_FAMILY,
                size: 28,
                bold: true,
                color: '0284C7',
              }),
            ],
          }),
        );

        const serviceTitles = extractMajorServiceTitles(q.major_services);
        if (serviceTitles.length > 0) {
          const cardBorder = {
            top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
          };
          const gridRows: TableRow[] = [];
          for (let i = 0; i < serviceTitles.length; i += 3) {
            const slice = serviceTitles.slice(i, i + 3);
            const rowCells: TableCell[] = [];
            for (let j = 0; j < 3; j++) {
              const title = slice[j];
              if (title) {
                rowCells.push(
                  makeTableCell(
                    [
                      makeCellParagraph(title, {
                        bold: true,
                        sizePt: 9.5,
                        color: '0F172A',
                      }),
                    ],
                    {
                      widthPct: 33,
                      fill: 'F8FAFC',
                      borders: cardBorder,
                    },
                  ),
                );
              } else {
                rowCells.push(makeTableCell([], { widthPct: 33, borders: NO_BORDER }));
              }
            }
            gridRows.push(new TableRow({ cantSplit: true, children: rowCells }));
          }
          children.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: gridRows,
            }),
          );
        } else {
          children.push(...richTextToDocxBlocks(q.major_services, 10.5));
        }
      }

      children.push(new Paragraph({ children: [new PageBreak()] }));
    }

    if (fallbackChildren.length > 0) {
      sections.push({
        properties: {
          page: {
            size: {
              width: convertMillimetersToTwip(210),
              height: convertMillimetersToTwip(297),
            },
            margin: {
              top: convertMillimetersToTwip(16),
              bottom: convertMillimetersToTwip(16),
              left: convertMillimetersToTwip(14),
              right: convertMillimetersToTwip(14),
              header: 0,
              footer: 0,
            },
          },
        },
        headers: { default: new Header({ children: [] }) },
        footers: { default: new Footer({ children: [] }) },
        children: fallbackChildren,
      });
    }

    // ---------------------------------------------------------
    // 3. PROJECT OVERVIEW, KEY HIGHLIGHTS & OBJECTIVE
    // ---------------------------------------------------------
    const contentChildren: Array<Paragraph | Table> = [];
    let hasContentSectionEmitted = false;

    const hasProjectOverview = Boolean(
      q.system_overview?.trim() || q.key_highlights?.trim() || q.objective?.trim(),
    );
    if (hasProjectOverview) {
      hasContentSectionEmitted = true;
      contentChildren.push(
        new Paragraph({
          keepNext: true,
          spacing: { before: 0, after: 210 },
          children: [
            new TextRun({
              text: stripUnresolvedTokens(q.title || ''),
              font: FONT_FAMILY,
              size: 26,
              bold: true,
              color: '2F75B5',
            }),
          ],
        }),
      );

      if (q.system_overview?.trim()) {
        contentChildren.push(
          new Paragraph({
            keepNext: true,
            spacing: { before: 0, after: 120 },
            children: [
              new TextRun({
                text: 'System Over View',
                font: FONT_FAMILY,
                size: 23,
                bold: true,
                color: '111827',
              }),
            ],
          }),
          ...richTextToDocxBlocks(q.system_overview, 10.5),
        );
      }

      if (q.key_highlights?.trim()) {
        contentChildren.push(
          new Paragraph({
            keepNext: true,
            spacing: { before: 220, after: 120 },
            children: [
              new TextRun({
                text: 'Key Highlights:',
                font: FONT_FAMILY,
                size: 23,
                bold: true,
                color: '111827',
              }),
            ],
          }),
          ...richTextToDocxBlocks(q.key_highlights, 10.5),
        );
      }

      if (q.objective?.trim()) {
        contentChildren.push(
          new Paragraph({
            keepNext: true,
            spacing: { before: 220, after: 120 },
            children: [
              new TextRun({
                text: 'Objective:',
                font: FONT_FAMILY,
                size: 23,
                bold: true,
                color: '111827',
              }),
            ],
          }),
          ...richTextToDocxBlocks(q.objective, 10.5),
        );
      }
    }

    // ---------------------------------------------------------
    // 4. COMMERCIAL TABLE (repeating header + non-splitting rows)
    // ---------------------------------------------------------
    if (q.items.length > 0) {
      if (hasContentSectionEmitted) {
        contentChildren.push(new Paragraph({ children: [new PageBreak()] }));
      }
      hasContentSectionEmitted = true;

      contentChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          keepNext: true,
          spacing: { before: 0, after: 210 },
          children: [
            new TextRun({
              text: 'Commercial',
              font: FONT_FAMILY,
              size: 26,
              bold: true,
              color: '111827',
            }),
          ],
        }),
      );

      const commercialRows: TableRow[] = [
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: [
            makeTableCell([makeCellParagraph('Sr. No', { bold: true })], {
              widthPct: 8,
              fill: 'D9D9D9',
            }),
            makeTableCell([makeCellParagraph('Service And Description', { bold: true })], {
              widthPct: 60,
              fill: 'D9D9D9',
            }),
            makeTableCell([makeCellParagraph('Unit', { bold: true })], {
              widthPct: 13,
              fill: 'D9D9D9',
            }),
            makeTableCell([makeCellParagraph('Amount in INR', { bold: true })], {
              widthPct: 19,
              fill: 'D9D9D9',
            }),
          ],
        }),
      ];

      for (const item of q.items) {
        const hasNum =
          item.amount !== null &&
          item.amount !== undefined &&
          !Number.isNaN(Number(item.amount));
        const amountText = hasNum
          ? `${formatIndianCurrency(Number(item.amount))}${
              item.amount_note ? ` (${item.amount_note})` : ''
            }`
          : item.amount_note || '';

        const serviceCellChildren: Array<Paragraph | Table> = [
          makeCellParagraph(item.service_name || '', { bold: true }),
        ];
        if (item.description?.trim()) {
          serviceCellChildren.push(...richTextToDocxBlocks(item.description, 10.5));
        }
        if (item.key_features?.trim()) {
          serviceCellChildren.push(makeCellParagraph('Key Features:', { bold: true }));
          serviceCellChildren.push(...richTextToDocxBlocks(item.key_features, 10.5));
        }

        commercialRows.push(
          new TableRow({
            cantSplit: true,
            children: [
              makeTableCell([makeCellParagraph(String(item.sr_no))], { widthPct: 8 }),
              makeTableCell(serviceCellChildren, { widthPct: 60 }),
              makeTableCell([makeCellParagraph(item.unit || '')], { widthPct: 13 }),
              makeTableCell(
                [
                  makeCellParagraph(amountText, {
                    bold: Boolean(hasNum || item.amount_note),
                  }),
                ],
                { widthPct: 19 },
              ),
            ],
          }),
        );
      }

      if (hasNumericAmounts) {
        if (gstPercent > 0) {
          commercialRows.push(
            new TableRow({
              cantSplit: true,
              children: [
                makeTableCell(
                  [makeCellParagraph('Sub Total', { bold: true, align: AlignmentType.RIGHT })],
                  { colSpan: 3 },
                ),
                makeTableCell(
                  [makeCellParagraph(formatIndianCurrency(numericTotal), { bold: true })],
                  { widthPct: 19 },
                ),
              ],
            }),
            new TableRow({
              cantSplit: true,
              children: [
                makeTableCell(
                  [
                    makeCellParagraph(`GST (${gstPercent}%)`, {
                      bold: true,
                      align: AlignmentType.RIGHT,
                    }),
                  ],
                  { colSpan: 3 },
                ),
                makeTableCell(
                  [makeCellParagraph(formatIndianCurrency(gstAmount), { bold: true })],
                  { widthPct: 19 },
                ),
              ],
            }),
            new TableRow({
              cantSplit: true,
              children: [
                makeTableCell(
                  [
                    makeCellParagraph('Total (Incl. GST)', {
                      bold: true,
                      align: AlignmentType.RIGHT,
                    }),
                  ],
                  { colSpan: 3 },
                ),
                makeTableCell(
                  [makeCellParagraph(formatIndianCurrency(grandTotal), { bold: true })],
                  { widthPct: 19 },
                ),
              ],
            }),
          );
        } else {
          commercialRows.push(
            new TableRow({
              cantSplit: true,
              children: [
                makeTableCell(
                  [
                    makeCellParagraph('Total (GST extra)', {
                      bold: true,
                      align: AlignmentType.RIGHT,
                    }),
                  ],
                  { colSpan: 3 },
                ),
                makeTableCell(
                  [makeCellParagraph(formatIndianCurrency(numericTotal), { bold: true })],
                  { widthPct: 19 },
                ),
              ],
            }),
          );
        }
      }

      contentChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          layout: TableLayoutType.AUTOFIT,
          rows: commercialRows,
        }),
      );
    }

    // ---------------------------------------------------------
    // 5. COMMERCIAL TERMS & CONDITIONS + SIGNATURE
    // ---------------------------------------------------------
    const hasTerms = Boolean(q.terms_and_conditions?.trim());
    const hasSignature = Boolean(q.signature_block?.trim());

    if (hasTerms || hasSignature) {
      if (hasContentSectionEmitted) {
        contentChildren.push(new Paragraph({ children: [new PageBreak()] }));
      }
      hasContentSectionEmitted = true;

      if (hasTerms) {
        contentChildren.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            keepNext: true,
            spacing: { before: 0, after: 240 },
            children: [
              new TextRun({
                text: 'COMMERCIAL TERMS & CONDITIONS',
                font: FONT_FAMILY,
                size: 25,
                bold: true,
                color: '2F75B5',
                underline: { type: UnderlineType.SINGLE },
              }),
            ],
          }),
          ...richTextToDocxBlocks(q.terms_and_conditions, 10.5),
        );
      }

      if (hasSignature) {
        contentChildren.push(
          new Paragraph({ spacing: { before: 360 }, children: [] }),
          ...richTextToDocxBlocks(q.signature_block, 10.5),
        );
      }
    }

    if (contentChildren.length > 0) {
      const watermarkHeader = await buildWatermarkHeader(logoAsset);
      sections.push({
        properties: {
          page: {
            size: {
              width: convertMillimetersToTwip(210),
              height: convertMillimetersToTwip(297),
            },
            margin: {
              top: convertMillimetersToTwip(16),
              bottom: convertMillimetersToTwip(16),
              left: convertMillimetersToTwip(14),
              right: convertMillimetersToTwip(14),
              header: 0,
              footer: 0,
            },
          },
        },
        headers: { default: watermarkHeader },
        footers: { default: new Footer({ children: [] }) },
        children: contentChildren,
      });
    }

    const doc = new Document({
      title: `Quotation ${q.offer_number}`,
      creator: 'Vernoxy Pulse',
      numbering: getVernoxyNumberingConfig(),
      features: {
        updateFields: true,
      },
      sections,
    });

    return Packer.toBuffer(doc);
  }
}
