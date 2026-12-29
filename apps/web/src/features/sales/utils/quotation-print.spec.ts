import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPdfFileName,
  formatIndianCurrency,
  formatPrintDate,
  renderRichQuotationHtml,
  sanitizeQuotationHtml,
  stripPlaceholders,
} from './quotation-print';

describe('quotation-print utilities', () => {
  it('formats amounts in Indian numbering style and dates as DD-MM-YYYY', () => {
    assert.equal(formatIndianCurrency(150000), '1,50,000');
    assert.equal(formatIndianCurrency(1250000.5), '12,50,000.5');
    assert.equal(formatPrintDate('2026-04-16'), '16-04-2026');
  });

  it('builds default PDF file name without illegal characters', () => {
    assert.equal(
      buildPdfFileName({ company: 'Acme / Corp', service: 'ERP System', revision: 2 }),
      'Quotation_Acme_-_Corp_ERP_System_Rev02',
    );
  });

  it('strips template placeholders without touching normal text', () => {
    assert.equal(stripPlaceholders('[{Client Name}]'), '');
    assert.equal(stripPlaceholders('Hello {Client Name}'), 'Hello');
    assert.equal(stripPlaceholders('Vernoxy Media'), 'Vernoxy Media');
  });

  it('sanitizes dangerous HTML while preserving headings, alignment, bold markers, and line breaks', () => {
    const dirty =
      'Hello <script>alert(1)</script><b onclick="evil()">World</b><h2 style="text-align: center; color: red">Heading</h2><iframe src="x"></iframe>';
    assert.equal(
      sanitizeQuotationHtml(dirty),
      'Hello <b>World</b><h2 style="text-align: center">Heading</h2>',
    );
    assert.equal(
      renderRichQuotationHtml('Line 1\n**Bold** & <img src=x onerror=alert(1)>'),
      'Line 1<br /><strong>Bold</strong> &amp; ',
    );
  });
});
