import { Readable } from 'stream';
import { ImportUseCases } from './import.use-cases';
import { ForbiddenSalesError } from '../../domain/errors/sales.errors';
import { mergeCompanyFields } from '../../domain/services/company-input.service';
import type { SavedCompanySnapshot } from '../../domain/services/company-merge.service';
import { ExcelJsSpreadsheetAdapter } from '../../../data-transfer/infrastructure/spreadsheet/exceljs-spreadsheet.adapter';
import { CsvSpreadsheetAdapter } from '../../../data-transfer/infrastructure/spreadsheet/csv-spreadsheet.adapter';
import { DataTransferJob, FileInspectionService } from '../../../data-transfer/public-api';

describe('Sales import duplicate comparison and per-company merge', () => {
  const admin = { emp_id: 7, is_admin: true, is_sales: true };
  const readOnlyUser = { emp_id: 9, is_admin: false, is_sales: false };

  function makeSetup(opts: { csvText: string; existingSnapshots: Map<number, SavedCompanySnapshot> }) {
    const csvAdapter = new CsvSpreadsheetAdapter();
    const excelAdapter = new ExcelJsSpreadsheetAdapter();
    const fileBuf = Buffer.from(opts.csvText, 'utf8');

    const storedJobs = new Map<string, DataTransferJob>();
    const jobs = {
      create: jest.fn(async (j: DataTransferJob) => {
        storedJobs.set(j.jobId, j);
        return j;
      }),
      findById: jest.fn(async (id: string) => storedJobs.get(id) ?? null),
      update: jest.fn(async (j: DataTransferJob) => {
        storedJobs.set(j.jobId, j);
      }),
      updateStatus: jest.fn(async () => undefined),
      updateProgress: jest.fn(async () => undefined),
    };

    const storage = {
      put: jest.fn(async () => undefined),
      openReadStream: jest.fn(async () => Readable.from([fileBuf])),
    };

    const byNameCity = new Map();
    for (const [id, snap] of opts.existingSnapshots.entries()) {
      const key = `${snap.fields.name.toLowerCase()}|${(snap.fields.city ?? '').toLowerCase()}`;
      byNameCity.set(key, {
        company_id: id,
        company_code: `COM-000${id}`,
        name: snap.fields.name,
        city: snap.fields.city,
        matched_by: 'name_city' as const,
      });
    }

    const repo = {
      loadLookups: jest.fn(async () => ({
        industries: new Map([
          ['unclassified', { id: 1, name: 'Unclassified' }],
          ['manufacturing', { id: 2, name: 'Manufacturing' }],
          ['it', { id: 3, name: 'IT' }],
        ]),
        nature_of_business: new Map(),
        designation: new Map(),
        gidc_names: new Map(),
        gidc_areas: new Map(),
        lead_sources: new Map(),
        service_fits: new Map(),
        users: [],
        default_industry_id: 1,
        default_customer_type_id: 1,
        new_stage_id: 1,
      })),
      findExisting: jest.fn(async () => ({
        by_name_city: byNameCity,
        by_mobile: new Map(),
        by_email: new Map(),
      })),
      loadExistingSnapshots: jest.fn(async () => opts.existingSnapshots),
      createBatch: jest.fn(async () => 42),
      commitChunk: jest.fn(async ({ rows }: { rows: Array<{ row_number: number; company: { website?: string | null } }> }) =>
        rows.map((r, idx) => ({
          row_number: r.row_number,
          company_id: 100 + idx,
          company_code: `COM-010${idx}`,
          lead_id: null,
          lead_code: null,
        })),
      ),
      updateEmptyFields: jest.fn(async () => []),
      mergeCompanies: jest.fn(async ({ rows }: { rows: Array<{ row_number: number; company_id: number; mode: string; plan: { companySet: Record<string, unknown>; contactsToAdd: unknown[]; changes: Record<string, unknown> } }> }) =>
        rows.map((r) => ({ row_number: r.row_number, company_id: r.company_id, changed_fields: Object.keys(r.plan.changes) })),
      ),
      getBatchByJob: jest.fn(async () => ({
        batch_id: 42,
        can_undo_until: new Date(Date.now() + 3600_000),
      })),
      employeeNames: jest.fn(async () => new Map()),
      listAdminIds: jest.fn(async () => [7]),
    };

    const uc = new ImportUseCases(
      repo as never,
      {} as never,
      jobs as never,
      storage as never,
      new FileInspectionService(),
      { xlsx: excelAdapter, csv: csvAdapter },
      { xlsx: excelAdapter, csv: csvAdapter },
      { notifyAdmins: jest.fn(async () => undefined) } as never,
    );

    return { uc, repo };
  }

  it('shows diffs for several matching companies in one import and applies per-company choices', async () => {
    const snapshots = new Map<number, SavedCompanySnapshot>([
      [
        1,
        {
          fields: mergeCompanyFields(null, { name: 'Alpha Corp', city: 'Surat', website: 'https://old.alpha.com', pin: null }),
          contacts: [],
        },
      ],
      [
        2,
        {
          fields: mergeCompanyFields(null, { name: 'Beta Corp', city: 'Vadodara', website: 'https://old.beta.com', pin: null }),
          contacts: [],
        },
      ],
    ]);

    const csvText = [
      'Company Name,City,Website,PIN',
      'Alpha Corp,Surat,https://new.alpha.com,395007',
      'Beta Corp,Vadodara,https://new.beta.com,390001',
    ].join('\n');

    const { uc, repo } = makeSetup({ csvText, existingSnapshots: snapshots });
    const uploaded = await uc.upload(Buffer.from(csvText, 'utf8'), 'test.csv', admin);

    expect(uploaded.can_edit).toBe(true);
    expect(uploaded.existing).toHaveLength(2);
    expect(uploaded.existing[0].diffs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'website', kind: 'changed', saved: 'https://old.alpha.com', incoming: 'https://new.alpha.com' }),
        expect.objectContaining({ field: 'pin', kind: 'new', saved: null, incoming: '395007' }),
      ]),
    );

    // Row 2 = update_all, Row 3 = add_new_only
    const result = await uc.confirm(uploaded.job_id, admin, new Date(), {
      existing_actions: { '2': 'update_all', '3': 'add_new_only' },
    });

    expect(repo.mergeCompanies).toHaveBeenCalledTimes(1);
    const mergedArg = repo.mergeCompanies.mock.calls[0][0];
    expect(mergedArg.rows[0].mode).toBe('update_all');
    expect(mergedArg.rows[0].plan.companySet).toEqual({ pin: '395007', website: 'https://new.alpha.com' });
    expect(mergedArg.rows[1].mode).toBe('add_new_only');
    expect(mergedArg.rows[1].plan.companySet).toEqual({ pin: '390001' });
    expect(result.companies_updated).toBe(2);
  });

  it('does not offer update options and rejects merge when user lacks edit permission', async () => {
    const snapshots = new Map<number, SavedCompanySnapshot>([
      [1, { fields: mergeCompanyFields(null, { name: 'Alpha Corp', city: 'Surat', pin: null }), contacts: [] }],
    ]);
    const csvText = 'Company Name,City,PIN\nAlpha Corp,Surat,395007';
    const { uc } = makeSetup({ csvText, existingSnapshots: snapshots });

    const uploaded = await uc.upload(Buffer.from(csvText, 'utf8'), 'test.csv', readOnlyUser);
    expect(uploaded.can_edit).toBe(false);

    await expect(
      uc.confirm(uploaded.job_id, readOnlyUser, new Date(), {
        existing_actions: { '2': 'update_all' },
      }),
    ).rejects.toBeInstanceOf(ForbiddenSalesError);
  });

  it('allows two rows with the same Company Key and Company Name when other columns differ and combines them into one company', async () => {
    const csvText = [
      'Company Key,Company Name,City,Contact Person,Mobile,Website',
      'CMP01,Delta Corp,Surat,Ramesh,9824011111,',
      'CMP01,Delta Corp,Surat,Suresh,9824022222,https://delta.example.com',
    ].join('\n');

    const { uc, repo } = makeSetup({ csvText, existingSnapshots: new Map() });
    const uploaded = await uc.upload(Buffer.from(csvText, 'utf8'), 'combined.csv', admin);

    expect(uploaded.errors).toEqual([]);
    expect(uploaded.summary).toMatchObject({
      total: 2,
      ready: 1,
      existing_with_new_data: 0,
      exact_duplicates: 0,
      with_errors: 0,
    });

    const result = await uc.confirm(uploaded.job_id, admin);
    expect(repo.commitChunk).toHaveBeenCalledTimes(1);
    expect(repo.commitChunk.mock.calls[0][0].rows).toHaveLength(1);
    expect(repo.commitChunk.mock.calls[0][0].rows[0].company.website).toBe('https://delta.example.com');
    expect(result.companies_created).toBe(1);
  });

  it('skips identical rows (exact duplicates in file and in DB) without creating or updating', async () => {
    const snapshots = new Map<number, SavedCompanySnapshot>([
      [
        1,
        {
          fields: mergeCompanyFields(null, { name: 'Alpha Corp', city: 'Surat', website: 'https://alpha.com' }),
          contacts: [],
          addresses: [],
        },
      ],
    ]);
    const csvText = [
      'Company Key,Company Name,City,Website',
      'CMP01,Alpha Corp,Surat,https://alpha.com',
      'CMP02,Gamma Corp,Rajkot,https://gamma.com',
      'CMP02,Gamma Corp,Rajkot,https://gamma.com',
    ].join('\n');

    const { uc, repo } = makeSetup({ csvText, existingSnapshots: snapshots });
    const uploaded = await uc.upload(Buffer.from(csvText, 'utf8'), 'exact-dups.csv', admin);

    expect(uploaded.errors).toEqual([]);
    expect(uploaded.existing).toHaveLength(0);
    expect(uploaded.summary).toMatchObject({
      total: 3,
      ready: 1,
      existing_with_new_data: 0,
      exact_duplicates: 2,
      with_errors: 0,
    });

    const result = await uc.confirm(uploaded.job_id, admin);
    expect(result.companies_created).toBe(1);
    expect(result.companies_updated).toBe(0);
    expect(result.skipped_existing).toBe(2);
    expect(repo.mergeCompanies).not.toHaveBeenCalled();
    expect(result.row_results.filter((r) => r.status === 'skipped')).toHaveLength(2);
  });

  it('rejects same Company Key with a different Company Name as an error', async () => {
    const csvText = [
      'Company Key,Company Name,City',
      'CMP01,Alpha Corp,Surat',
      'CMP01,Other Corp,Surat',
    ].join('\n');

    const { uc } = makeSetup({ csvText, existingSnapshots: new Map() });
    const uploaded = await uc.upload(Buffer.from(csvText, 'utf8'), 'bad-key.csv', admin);

    expect(uploaded.summary.with_errors).toBe(1);
    expect(uploaded.errors[0]).toMatchObject({
      row: 3,
      field: 'Company Key',
    });
    expect(uploaded.errors[0].problem).toContain('different company');
  });

  it('handles many existing rows mixed with new ones and supports Import all, Import new only, and field choices', async () => {
    const snapshots = new Map<number, SavedCompanySnapshot>([
      [
        1,
        {
          fields: mergeCompanyFields(null, { name: 'Alpha Corp', city: 'Surat', industry: 'Manufacturing', pin: null }),
          contacts: [{ company_person_id: 10, person_id: 10, name: 'Ramesh', designation: null, mobile: '9824011111', email: null, is_primary: true }],
          addresses: [],
        },
      ],
      [
        2,
        {
          fields: mergeCompanyFields(null, { name: 'Beta Corp', city: 'Vadodara', industry: 'IT', website: 'https://beta.com' }),
          contacts: [],
          addresses: [],
        },
      ],
    ]);

    const csvText = [
      'Company Key,Company Name,City,Industry,PIN,Contact Person,Mobile,Website',
      'K1,Alpha Corp,Surat,IT,395007,Suresh,9824099999,',
      'K2,Beta Corp,Vadodara,IT,,,,https://beta.com',
      'K3,NewCo One,Rajkot,Manufacturing,360001,Kiran,9824055555,https://new1.com',
      'K4,NewCo Two,Ahmedabad,IT,380001,Meera,9824066666,https://new2.com',
    ].join('\n');

    // 1) "Import all" with default field_choices (keep saved Industry on Alpha Corp)
    const setupAll = makeSetup({ csvText, existingSnapshots: snapshots });
    const up1 = await setupAll.uc.upload(Buffer.from(csvText, 'utf8'), 'mixed.csv', admin);
    expect(up1.summary).toMatchObject({
      total: 4,
      ready: 2,
      existing_with_new_data: 1,
      exact_duplicates: 1,
      with_errors: 0,
    });
    expect(up1.existing).toHaveLength(1);
    expect(up1.existing[0].diffs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'industry', kind: 'changed', saved: 'Manufacturing', incoming: 'IT' }),
        expect.objectContaining({ field: 'pin', kind: 'new', saved: null, incoming: '395007' }),
      ]),
    );

    const resAll = await setupAll.uc.confirm(up1.job_id, admin, new Date(), {
      existing_actions: { '2': 'add_new_only' },
      field_choices: { '2': { industry: 'keep_saved' } },
    });
    expect(resAll.companies_created).toBe(2);
    expect(resAll.companies_updated).toBe(1);
    expect(resAll.skipped_existing).toBe(1);
    const mergedPlan = setupAll.repo.mergeCompanies.mock.calls[0][0].rows[0].plan;
    expect(mergedPlan.companySet).toEqual({ pin: '395007' });
    expect(mergedPlan.contactsToAdd).toHaveLength(1);

    // 2) "Import all" with user choosing 'use_new' for Industry
    const setupUseNew = makeSetup({ csvText, existingSnapshots: snapshots });
    const up2 = await setupUseNew.uc.upload(Buffer.from(csvText, 'utf8'), 'mixed.csv', admin);
    await setupUseNew.uc.confirm(up2.job_id, admin, new Date(), {
      existing_actions: { '2': 'add_new_only' },
      field_choices: { '2': { industry: 'use_new' } },
    });
    expect(setupUseNew.repo.mergeCompanies.mock.calls[0][0].rows[0].plan.companySet).toEqual({
      industry: 'IT',
      pin: '395007',
    });

    // 3) "Import new companies only" (existing_rows: 'skip')
    const setupNewOnly = makeSetup({ csvText, existingSnapshots: snapshots });
    const up3 = await setupNewOnly.uc.upload(Buffer.from(csvText, 'utf8'), 'mixed.csv', admin);
    const resNewOnly = await setupNewOnly.uc.confirm(up3.job_id, admin, new Date(), {
      existing_rows: 'skip',
    });
    expect(resNewOnly.companies_created).toBe(2);
    expect(resNewOnly.companies_updated).toBe(0);
    expect(setupNewOnly.repo.mergeCompanies).not.toHaveBeenCalled();

    // 4) "Cancel": upload only without confirm saves nothing
    const setupCancel = makeSetup({ csvText, existingSnapshots: snapshots });
    await setupCancel.uc.upload(Buffer.from(csvText, 'utf8'), 'mixed.csv', admin);
    expect(setupCancel.repo.commitChunk).not.toHaveBeenCalled();
    expect(setupCancel.repo.mergeCompanies).not.toHaveBeenCalled();
  });
});
