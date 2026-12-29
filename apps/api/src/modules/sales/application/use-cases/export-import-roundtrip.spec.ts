import { ExportUseCases } from './export.use-cases';
import { CsvSpreadsheetAdapter, ExcelJsSpreadsheetAdapter } from '../../../data-transfer/public-api';
import { buildHistory, parseDateParts } from '../../domain/services/import-history.service';

describe('Sales export -> import round-trip with DD/MM/YYYY dates', () => {
  it('exports dates as DD/MM/YYYY (and DD/MM/YYYY HH:mm in IST) and re-imports the exact same dates', async () => {
    const excelAdapter = new ExcelJsSpreadsheetAdapter();
    const csvAdapter = new CsvSpreadsheetAdapter();

    // 05/06/2026 14:30 IST = 2026-06-05T09:00:00Z
    const dateAdded = new Date('2026-06-05T09:00:00.000Z');
    // 31/12/2026 10:15 IST = 2026-12-31T04:45:00Z
    const followUpOn = new Date('2026-12-31T04:45:00.000Z');
    // 29/02/2028 (@db.Date stored at UTC midnight)
    const wonOn = new Date('2028-02-29T00:00:00.000Z');

    const repo = {
      companies: jest.fn(),
      leads: jest.fn().mockResolvedValue([
        {
          lead_id: 101,
          lead_code: 'LD-0101',
          company_code: 'CMP001',
          company_name: 'Acme Pvt Ltd',
          city: 'Surat',
          contact_name: 'Ramesh Patel',
          mobile: '9824012345',
          email: 'ramesh@acme.com',
          status: 'Converted',
          lead_source: 'LinkedIn',
          lead_by: 'Krishna Admin',
          service_fit: 'ERP',
          date_added: dateAdded,
          next_follow_up: followUpOn,
          conversations: 1,
          won_on: wonOn,
          lost_reason: null,
        },
      ]),
      followUps: jest.fn(),
      contacts: jest.fn(),
      addresses: jest.fn(),
      conversations: jest.fn(),
      companyIdsOfLeads: jest.fn().mockResolvedValue([1]),
    };

    const rights = { require: jest.fn().mockResolvedValue(undefined) };
    const leadsList = {
      execute: jest.fn().mockResolvedValue({ items: [{ lead_id: 101 }], total: 1 }),
    };
    const jobs = { create: jest.fn().mockResolvedValue(undefined) };

    const useCases = new ExportUseCases(
      repo as never,
      rights as never,
      {} as never,
      leadsList as never,
      {} as never,
      jobs as never,
      { xlsx: excelAdapter, csv: csvAdapter },
    );

    const exported = await useCases.export(
      'leads',
      { format: 'xlsx' },
      { emp_id: 7, is_admin: true } as never,
    );

    // Filename uses DD-MM-YYYY (no slashes)
    expect(exported.filename).toMatch(/^leads-\d{2}-\d{2}-\d{4}\.xlsx$/);

    // Read the exported workbook back
    const parsed = await excelAdapter.parseWorkbook(exported.buffer, 'xlsx');
    const leadRows = parsed.sheets.get('Leads') ?? [];
    expect(leadRows).toHaveLength(1);

    const row = leadRows[0].cells;
    expect(row.date_added).toBe('05/06/2026 14:30');
    expect(row.next_follow_up).toBe('31/12/2026 10:15');
    expect(row.won_on).toBe('29/02/2028');

    // Re-import the exported date values through buildHistory
    expect(parseDateParts(row.date_added)).toEqual({ y: 2026, m: 6, d: 5 });
    expect(parseDateParts(row.next_follow_up)).toEqual({ y: 2026, m: 12, d: 31 });
    expect(parseDateParts(row.won_on)).toEqual({ y: 2028, m: 2, d: 29 });

    const history = buildHistory(
      {
        leads: [
          {
            rowNumber: 2,
            cells: {
              company_key: 'CMP001',
              lead_source: row.lead_source,
              lead_by: row.lead_by,
              service_fit: row.service_fit,
              date_added: row.date_added,
              lead_status: 'Converted',
            },
          },
        ],
        won: [
          {
            rowNumber: 2,
            cells: {
              company_key: 'CMP001',
              won_on: row.won_on,
              win_note: 'Contract signed',
            },
          },
        ],
      },
      new Map([['CMP001', { row: 2 }]]),
      [{ emp_id: 7, name: 'Krishna Admin', email: 'krishna@vernoxy.com' }],
      new Date('2029-01-01T00:00:00.000Z'),
    );

    expect(history.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const plan = history.plans.get('CMP001')!;
    expect(plan.lead?.date_added?.toISOString()).toBe('2026-06-05T03:30:00.000Z'); // 05/06/2026 09:00 IST
    expect(plan.won?.won_on.toISOString()).toBe('2028-02-29T03:30:00.000Z'); // 29/02/2028 09:00 IST
  }, 30000);
});
