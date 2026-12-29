import * as fs from 'fs';
import * as path from 'path';
import {
    AlignmentType,
    BorderStyle,
    Footer,
    Header,
    ImageRun,
    LevelFormat,
    Paragraph,
    ShadingType,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
    type INumberingOptions,
} from 'docx';

export interface HtmlAstNode {
    type: 'text' | 'element';
    tag?: string;
    attrs?: Record<string, string>;
    text?: string;
    children?: HtmlAstNode[];
}

const FALLBACK_TRANSPARENT_PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64',
);

const VOID_TAGS = new Set(['br', 'hr', 'img', 'input', 'meta', 'link']);

export function stripUnresolvedTokens(input: string | null | undefined): string {
    if (!input) return '';
    return input.replace(/\{\{[^}]+\}\}/g, '').replace(/\s{2,}/g, ' ').trim();
}

function decodeHtmlEntities(text: string): string {
    return text
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'");
}

function parseAttributes(raw: string): Record<string, string> {
    const attrs: Record<string, string> = {};
    const attrRegex = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
    let match: RegExpExecArray | null;
    while ((match = attrRegex.exec(raw)) !== null) {
        attrs[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
    }
    return attrs;
}

export function parseHtmlToAst(html: string): HtmlAstNode[] {
    const root: HtmlAstNode = { type: 'element', tag: 'root', children: [] };
    const stack: HtmlAstNode[] = [root];
    const tokenRegex = /(<\/?[^>]+>)|([^<]+)/g;
    let match: RegExpExecArray | null;

    while ((match = tokenRegex.exec(html)) !== null) {
        const tagToken = match[1];
        const textToken = match[2];

        if (textToken !== undefined) {
            const decoded = decodeHtmlEntities(textToken);
            if (decoded) {
                stack[stack.length - 1].children!.push({ type: 'text', text: decoded });
            }
            continue;
        }

        if (!tagToken) continue;

        if (tagToken.startsWith('<!--')) continue;

        if (tagToken.startsWith('</')) {
            const closeTag = tagToken.slice(2, -1).trim().toLowerCase();
            for (let i = stack.length - 1; i > 0; i--) {
                if (stack[i].tag === closeTag) {
                    stack.length = i;
                    break;
                }
            }
            continue;
        }

        const selfClosing = tagToken.endsWith('/>');
        const inner = tagToken.slice(1, selfClosing ? -2 : -1).trim();
        const spaceIdx = inner.search(/\s/);
        const tagName = (spaceIdx === -1 ? inner : inner.slice(0, spaceIdx)).toLowerCase();
        const attrs = spaceIdx === -1 ? {} : parseAttributes(inner.slice(spaceIdx + 1));

        const node: HtmlAstNode = {
            type: 'element',
            tag: tagName,
            attrs,
            children: [],
        };
        stack[stack.length - 1].children!.push(node);

        if (!selfClosing && !VOID_TAGS.has(tagName)) {
            stack.push(node);
        }
    }

    return root.children ?? [];
}

interface InlineStyle {
    bold?: boolean;
    italics?: boolean;
    underline?: boolean;
    color?: string;
}

function collectTextRuns(
    nodes: HtmlAstNode[],
    style: InlineStyle,
    fontFamily: string,
    fontSizeHalfPt: number,
): TextRun[] {
    const runs: TextRun[] = [];
    for (const node of nodes) {
        if (node.type === 'text') {
            const text = node.text ?? '';
            if (text) {
                runs.push(
                    new TextRun({
                        text,
                        font: fontFamily,
                        size: fontSizeHalfPt,
                        bold: style.bold,
                        italics: style.italics,
                        underline: style.underline ? {} : undefined,
                        color: style.color,
                    }),
                );
            }
            continue;
        }

        const tag = node.tag ?? '';
        if (tag === 'br') {
            runs.push(new TextRun({ break: 1, font: fontFamily, size: fontSizeHalfPt }));
            continue;
        }

        const nextStyle: InlineStyle = {
            ...style,
            bold: style.bold || tag === 'b' || tag === 'strong',
            italics: style.italics || tag === 'i' || tag === 'em',
            underline: style.underline || tag === 'u',
        };
        runs.push(...collectTextRuns(node.children ?? [], nextStyle, fontFamily, fontSizeHalfPt));
    }
    return runs;
}

function convertTableNode(
    node: HtmlAstNode,
    fontFamily: string,
    fontSizeHalfPt: number,
): Table | null {
    const rows: TableRow[] = [];
    const collectRows = (n: HtmlAstNode) => {
        if (n.tag === 'tr') {
            const cells: TableCell[] = [];
            for (const child of n.children ?? []) {
                if (child.tag === 'td' || child.tag === 'th') {
                    const isHeader = child.tag === 'th';
                    const runs = collectTextRuns(
                        child.children ?? [],
                        { bold: isHeader },
                        fontFamily,
                        fontSizeHalfPt,
                    );
                    cells.push(
                        new TableCell({
                            shading: isHeader
                                ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F1F5F9' }
                                : undefined,
                            borders: {
                                top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                                bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                                left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                                right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                            },
                            children: [
                                new Paragraph({
                                    spacing: { before: 40, after: 40 },
                                    children: runs.length > 0 ? runs : [new TextRun({ text: '' })],
                                }),
                            ],
                        }),
                    );
                }
            }
            if (cells.length > 0) {
                rows.push(new TableRow({ children: cells }));
            }
            return;
        }
        for (const c of n.children ?? []) {
            collectRows(c);
        }
    };
    collectRows(node);
    if (rows.length === 0) return null;
    return new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows,
    });
}

function parseNodeAlignment(
    attrs?: Record<string, string>,
): (typeof AlignmentType)[keyof typeof AlignmentType] | undefined {
    const style = attrs?.style;
    if (!style) return undefined;
    const m = style.match(/text-align\s*:\s*(left|center|right|justify)\b/i);
    if (!m) return undefined;
    const dir = m[1].toLowerCase();
    if (dir === 'center') return AlignmentType.CENTER;
    if (dir === 'right') return AlignmentType.RIGHT;
    if (dir === 'justify') return AlignmentType.JUSTIFIED;
    return AlignmentType.LEFT;
}

export function convertNodesToBlocks(
    nodes: HtmlAstNode[],
    _context: Record<string, unknown> = {},
    fontFamily = 'Calibri',
    fontSizeHalfPt = 21,
): Array<Paragraph | Table> {
    const blocks: Array<Paragraph | Table> = [];

    for (const node of nodes) {
        if (node.type === 'text') {
            const text = (node.text ?? '').trim();
            if (text) {
                blocks.push(
                    new Paragraph({
                        spacing: { after: 80 },
                        children: [new TextRun({ text, font: fontFamily, size: fontSizeHalfPt })],
                    }),
                );
            }
            continue;
        }

        const tag = node.tag ?? '';

        if (tag === 'table') {
            const tbl = convertTableNode(node, fontFamily, fontSizeHalfPt);
            if (tbl) blocks.push(tbl);
            continue;
        }

        if (tag === 'ul' || tag === 'ol') {
            const ordered = tag === 'ol';
            for (const li of node.children ?? []) {
                if (li.tag === 'li') {
                    const firstP = (li.children ?? []).find((c) => c.type === 'element' && c.tag === 'p');
                    const align = parseNodeAlignment(li.attrs) ?? parseNodeAlignment(firstP?.attrs);
                    const runs = collectTextRuns(li.children ?? [], {}, fontFamily, fontSizeHalfPt);
                    blocks.push(
                        new Paragraph({
                            alignment: align,
                            numbering: {
                                reference: ordered ? 'vernoxy-ordered' : 'vernoxy-bullet',
                                level: 0,
                            },
                            spacing: { after: 60 },
                            children: runs.length > 0 ? runs : [new TextRun({ text: '' })],
                        }),
                    );
                }
            }
            continue;
        }

        if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
            const headingSize =
                tag === 'h1' ? fontSizeHalfPt + 8 : tag === 'h2' ? fontSizeHalfPt + 5 : fontSizeHalfPt + 2;
            const align = parseNodeAlignment(node.attrs);
            const runs = collectTextRuns(node.children ?? [], { bold: true }, fontFamily, headingSize);
            blocks.push(
                new Paragraph({
                    alignment: align,
                    spacing: { before: 120, after: 80 },
                    children: runs,
                }),
            );
            continue;
        }

        if (tag === 'p' || tag === 'div' || tag === 'section' || tag === 'blockquote') {
            const hasBlockChild = (node.children ?? []).some(
                (c) =>
                    c.type === 'element' &&
                    ['p', 'div', 'ul', 'ol', 'table', 'h1', 'h2', 'h3', 'h4'].includes(c.tag ?? ''),
            );
            if (hasBlockChild) {
                blocks.push(...convertNodesToBlocks(node.children ?? [], _context, fontFamily, fontSizeHalfPt));
            } else {
                const align = parseNodeAlignment(node.attrs);
                const runs = collectTextRuns(node.children ?? [], {}, fontFamily, fontSizeHalfPt);
                if (runs.length > 0) {
                    blocks.push(
                        new Paragraph({
                            alignment: align,
                            spacing: { after: 80, line: 276 },
                            children: runs,
                        }),
                    );
                } else if (tag === 'p') {
                    blocks.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
                }
            }
            continue;
        }

        const runs = collectTextRuns([node], {}, fontFamily, fontSizeHalfPt);
        if (runs.length > 0) {
            blocks.push(
                new Paragraph({
                    spacing: { after: 80 },
                    children: runs,
                }),
            );
        }
    }

    return blocks;
}

export async function getVernoxyLogoPng(): Promise<Buffer> {
    const candidates = [
        path.resolve(process.cwd(), 'apps/web/public/logo.png'),
        path.resolve(process.cwd(), '../web/public/logo.png'),
        path.resolve(__dirname, '../../../../../apps/web/public/logo.png'),
        path.resolve(__dirname, '../../../../../../apps/web/public/logo.png'),
    ];

    for (const candidate of candidates) {
        try {
            if (fs.existsSync(candidate)) {
                return await fs.promises.readFile(candidate);
            }
        } catch {
            // try next candidate
        }
    }

    return FALLBACK_TRANSPARENT_PNG;
}

export async function buildVernoxyHeader(): Promise<Header> {
    const logoPng = await getVernoxyLogoPng();
    return new Header({
        children: [
            new Paragraph({
                spacing: { after: 80 },
                border: {
                    bottom: { style: BorderStyle.SINGLE, size: 12, color: '0284C7' },
                },
                children: [
                    new ImageRun({
                        data: logoPng,
                        transformation: { width: 120, height: 24 },
                        type: 'png',
                    }),
                ],
            }),
        ],
    });
}

export function buildVernoxyFooter(lines: string[]): Footer {
    return new Footer({
        children: lines.map(
            (line) =>
                new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 20, after: 20 },
                    children: [
                        new TextRun({
                            text: line,
                            font: 'Calibri',
                            size: 16,
                            color: '475569',
                        }),
                    ],
                }),
        ),
    });
}

export function getVernoxyNumberingConfig(): INumberingOptions {
    return {
        config: [
            {
                reference: 'vernoxy-bullet',
                levels: [
                    {
                        level: 0,
                        format: LevelFormat.BULLET,
                        text: '\u2022',
                        alignment: AlignmentType.LEFT,
                        style: {
                            paragraph: {
                                indent: { left: 420, hanging: 240 },
                            },
                        },
                    },
                ],
            },
            {
                reference: 'vernoxy-ordered',
                levels: [
                    {
                        level: 0,
                        format: LevelFormat.DECIMAL,
                        text: '%1.',
                        alignment: AlignmentType.LEFT,
                        style: {
                            paragraph: {
                                indent: { left: 420, hanging: 240 },
                            },
                        },
                    },
                ],
            },
        ],
    };
}
