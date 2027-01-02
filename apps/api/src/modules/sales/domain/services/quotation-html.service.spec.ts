import { UnauthorizedException } from '@nestjs/common';
import {
  buildPdfFileName,
  buildQuotationPdfHtml,
  extractMajorServiceTitles,
  renderRichQuotationHtml,
  sanitizeQuotationHtml,
} from './quotation-html.service';
import { QuotationPdfTokenService } from '../../infrastructure/pdf/quotation-pdf-token.service';
import { Quotation } from '../entities/quotation';

describe('quotation-html.service', () => {
  it('builds safe PDF filenames without unsafe characters', () => {
    expect(
      buildPdfFileName({
        company: 'Shiv / Pumps: Pvt* Ltd?',
        service: 'Custom Software / ERP',
        revision: 2,
      }),
    ).toBe('Quotation_Shiv_-_Pumps-_Pvt-_Ltd-_Custom_Software_-_ERP_Rev02');
  });

  it('sanitizes dangerous HTML tags and event handlers while keeping safe formatting and text-align', () => {
    const dirty =
      '<h2 style="text-align: center; color: red" onclick="alert(1)">Title</h2><p onclick="alert(1)" style="text-align: right">Hello <strong>World</strong> <u>underlined</u></p><script>steal()</script><img src="https://evil.com/x.png" onerror="x()"><iframe src="https://evil.com"></iframe>';
    const clean = sanitizeQuotationHtml(dirty);
    expect(clean).toBe(
      '<h2 style="text-align: center">Title</h2><p style="text-align: right">Hello <strong>World</strong> <u>underlined</u></p>',
    );
    expect(clean).not.toContain('script');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('evil.com');
    expect(clean).not.toContain('color: red');
  });

  it('extracts major service titles from both legacy bullets and rich HTML lists', () => {
    expect(
      extractMajorServiceTitles('● Web Apps\n● Mobile Apps\n● Cloud Ops'),
    ).toEqual(['Web Apps', 'Mobile Apps', 'Cloud Ops']);

    expect(
      extractMajorServiceTitles('<ul><li><p>Web Apps</p></li><li><p>Mobile Apps</p></li><li><p>Cloud Ops</p></li></ul>'),
    ).toEqual(['Web Apps', 'Mobile Apps', 'Cloud Ops']);
  });

  it('renders rich text with bold markers and line breaks inside full PDF HTML and respects per-quotation photos', () => {
    expect(renderRichQuotationHtml('**Vernoxy Media**\nLine 2')).toBe(
      '<strong>Vernoxy Media</strong><br />Line 2',
    );

    const sample: Quotation = {
      quotation_id: 1,
      offer_number: 'Vernoxy Media/Acme/ERP/1226/001/00',
      offer_sequence_month: '1226',
      offer_sequence_no: 1,
      revision: 0,
      root_quotation_id: 1,
      parent_quotation_id: null,
      quotation_date: '2026-12-25',
      valid_until: null,
      status: 'draft',
      template_id: 1,
      service_type: 'ERP',
      project_id: null,
      client_id: 10,
      lead_id: null,
      company_id: 100,
      kind_attn_client_name: 'John',
      kind_attn_company_name: 'Acme Corp',
      kind_attn_location: 'Surat, Gujarat',
      prepared_by_name: 'Krishna',
      title: 'Quotation For Acme ERP',
      gst_percent: 0,
      item_count: 1,
      numeric_total: 1000,
      created_at: new Date(),
      updated_at: null,
      contact_person: 'John',
      prepared_by_emp_id: 1,
      prepared_by_date: '2026-12-25',
      prepared_by_email: 'k@vernoxy.com',
      prepared_by_phone: '9054682018',
      about_us: 'About Vernoxy Media',
      major_services: '• ERP Solutions',
      system_overview: 'Overview text',
      key_highlights: '• Highlight 1',
      objective: 'Goal',
      terms_and_conditions: 'Terms',
      signature_block: '**Vernoxy Media**',
      items: [
        {
          item_id: 1,
          quotation_id: 1,
          sr_no: 1,
          service_name: 'Core ERP',
          description: 'Module A',
          key_features: '• Feature 1',
          unit: 'Each',
          amount: 1000,
          amount_note: null,
          sort_order: 1,
        },
      ],
      revisions: [],
    };

    const html = buildQuotationPdfHtml(sample, {
      logoDataUri: 'data:image/png;base64,LOGO',
      coverPhotoDataUri: 'data:image/jpeg;base64,COVER',
      aboutPhotoDataUri: 'data:image/jpeg;base64,ABOUT',
    });
    expect(html).toContain('Quotation_Acme_Corp_ERP_Rev00.pdf');
    expect(html).toContain('VERNOXY');
    expect(html).toContain('About Vernoxy Media');
    expect(html).toContain('Total (GST extra)');
    expect(html).toContain('data:image/png;base64,LOGO');
    expect(html).toContain('data:image/jpeg;base64,COVER');
    expect(html).toContain('data:image/jpeg;base64,ABOUT');

    expect(html).not.toContain('VALID UNTIL');
    expect(buildQuotationPdfHtml({ ...sample, valid_until: '2027-01-24' }, { logoDataUri: '' })).toContain('VALID UNTIL');

    const htmlRemoved = buildQuotationPdfHtml(sample, {
      logoDataUri: '',
      coverPhotoDataUri: undefined,
      aboutPhotoDataUri: undefined,
    });
    expect(htmlRemoved).not.toContain('<div class="q-watermark"');
    expect(htmlRemoved).not.toContain('<div class="q-cover-photo-wrap"');
    expect(htmlRemoved).not.toContain('<div class="q-about-photo-circle"');
  });
});

describe('QuotationPdfTokenService', () => {
  it('signs and verifies short-lived tokens and rejects tampered or expired tokens', () => {
    const svc = new QuotationPdfTokenService();
    const token = svc.sign({ ownerType: 'client', ownerId: 10, quotationId: 5, empId: 7 }, 60);
    const decoded = svc.verify(token);
    expect(decoded.ownerType).toBe('client');
    expect(decoded.ownerId).toBe(10);
    expect(decoded.quotationId).toBe(5);
    expect(decoded.empId).toBe(7);

    expect(() => svc.verify(`${token}x`)).toThrow(UnauthorizedException);

    const expired = svc.sign({ ownerType: 'lead', ownerId: 2, quotationId: 9, empId: 7 }, -5);
    expect(() => svc.verify(expired)).toThrow(UnauthorizedException);
  });
});
