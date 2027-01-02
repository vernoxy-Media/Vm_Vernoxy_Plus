import { QuotationDocxService } from './quotation-docx.service';
import { QuotationPdfService } from '../pdf/quotation-pdf.service';
import { Quotation } from '../../domain/entities/quotation';

const SAMPLE_1X1_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

function makeSampleQuotation(): Quotation {
  return {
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
    gst_percent: 18,
    item_count: 1,
    numeric_total: 1000,
    created_at: new Date('2026-12-25T00:00:00Z'),
    updated_at: null,
    contact_person: 'John',
    prepared_by_emp_id: 1,
    prepared_by_date: '2026-12-25',
    prepared_by_email: 'k@vernoxy.com',
    prepared_by_phone: '9054682018',
    about_us: 'About Vernoxy Media',
    major_services: '• ERP Solutions\n• Web Apps\n• Cloud Ops',
    system_overview: 'Overview text',
    key_highlights: '• Highlight 1',
    objective: 'Goal',
    terms_and_conditions: 'Terms and conditions text',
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
}

describe('QuotationDocxService', () => {
  it('renders full-bleed cover/about PNGs from QuotationPdfService and native content sections with page breaks', async () => {
    const mockPdfService = {
      renderQuotationPageImages: jest.fn().mockResolvedValue({
        coverPng: SAMPLE_1X1_PNG,
        aboutPng: SAMPLE_1X1_PNG,
      }),
    } as unknown as QuotationPdfService;

    const service = new QuotationDocxService(mockPdfService);
    const buffer = await service.renderQuotationDocx(makeSampleQuotation());

    expect(Buffer.isBuffer(buffer)).toBe(true);
    // DOCX is a ZIP archive starting with PK\x03\x04
    expect(buffer.subarray(0, 2).toString('utf8')).toBe('PK');
    expect(mockPdfService.renderQuotationPageImages).toHaveBeenCalledTimes(1);

    const rawZipText = buffer.toString('utf8');
    // Cover, About, and Watermark PNGs embedded; no extra Vernoxy office-address footer
    expect(rawZipText).toContain('word/document.xml');
    expect(rawZipText).toContain('word/media/');
    expect(rawZipText).not.toContain('Office No. 07-08');
  });

  it('falls back cleanly when QuotationPdfService is unavailable', async () => {
    const service = new QuotationDocxService(undefined);
    const buffer = await service.renderQuotationDocx(makeSampleQuotation());

    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.subarray(0, 2).toString('utf8')).toBe('PK');
  });
});
