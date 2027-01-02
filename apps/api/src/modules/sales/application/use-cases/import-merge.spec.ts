import { Readable } from 'stream';
import { ImportUseCases } from './import.use-cases';
import { FieldValidationError, ForbiddenSalesError } from '../../domain/errors/sales.errors';
import { mergeCompanyFields } from '../../domain/services/company-input.service';
import {
  computeCompanyDiff,
  planCompanyMerge,
  type SavedCompanySnapshot,
} from '../../domain/services/company-merge.service';
import { PrismaSalesImportRepository } from '../../infrastructure/persistence/prisma-sales-import.repository';
import { ExcelJsSpreadsheetAdapter } from '../../../data-transfer/infrastructure/spreadsheet/exceljs-spreadsheet.adapter';
import { CsvSpreadsheetAdapter } from '../../../data-transfer/infrastructure/spreadsheet/csv-spreadsheet.adapter';
import { DataTransferJob, FileInspectionService } from '../../../data-transfer/public-api';

describe('Sales import duplicate comparison and per-company merge', () => {
  const admin = { emp_id: 7, is_admin: true, is_sales: true };
  const readOnlyUser = { emp_id: 9, is_admin: false, is_sales: false };

  function makeSetup(opts: { csvText: string; existingSnapshots: Map<number, SavedCompanySnapshot>; byMobile?: Map<string, unknown> }) {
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
        by_mobile: opts.byMobile ?? new Map(),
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

  describe('a saved company with the same mobile but another name', () => {
    const snapshots = () => new Map<number, SavedCompanySnapshot>([
      [1, {
        fields: mergeCompanyFields(null, { name: 'Nevatia Steel Pvt Ltd', city: 'Palghar', website: 'https://nevatia.com' }),
        contacts: [{ company_person_id: 10, person_id: 10, name: 'Partha Ghosh', designation: null, mobile: '9824011111', email: null, is_primary: true }],
      }],
    ]);
    const saved = { company_id: 1, company_code: 'COM-0001', name: 'Nevatia Steel Pvt Ltd', city: 'Palghar', matched_by: 'mobile' as const };
    const setup = (name: string) => {
      const csvText = `Company Name,City,Website,Contact Person,Mobile\n${name},Boisar,https://new.com,Partha Gosh,9824011111\nOther Co,Surat,,,`;
      return { csvText, ...makeSetup({ csvText, existingSnapshots: snapshots(), byMobile: new Map([['9824011111', saved]]) }) };
    };
    const open = async (name: string) => {
      const s = setup(name);
      return { ...s, up: await s.uc.upload(Buffer.from(s.csvText, 'utf8'), 'a.csv', admin) };
    };

    it('is shown as another company, with what they share, and is never changed without a choice', async () => {
      const { uc, repo, up } = await open('Management House');
      expect(up.existing[0]).toMatchObject({ name_differs: true, matched_by: 'mobile', matched_value: '9824011111', matched_company_name: 'Nevatia Steel Pvt Ltd' });
      const r = await uc.confirm(up.job_id, admin, new Date(), { existing_rows: 'update_all' });
      expect(repo.mergeCompanies).not.toHaveBeenCalled();
      expect(r.companies_created).toBe(1);
      expect(r.row_results.find((x) => x.row === 2)?.message).toBe('Not imported: Nevatia Steel Pvt Ltd (COM-0001) already has the same mobile number.');
    });

    it('becomes a new company when the user says so', async () => {
      const { uc, repo, up } = await open('Management House');
      const r = await uc.confirm(up.job_id, admin, new Date(), { existing_actions: { '2': 'create_new' } });
      expect(r).toMatchObject({ companies_created: 2, companies_updated: 0 });
      expect(repo.mergeCompanies).not.toHaveBeenCalled();
    });

    it('keeps the saved name on an update, unless the new name is chosen', async () => {
      const a = await open('Management House');
      await a.uc.confirm(a.up.job_id, admin, new Date(), { existing_actions: { '2': 'update_all' } });
      expect(a.repo.mergeCompanies.mock.calls[0][0].rows[0].plan.companySet).toEqual({ city: 'Boisar', website: 'https://new.com' });
      const b = await open('Management House');
      await b.uc.confirm(b.up.job_id, admin, new Date(), { existing_actions: { '2': 'update_all' }, field_choices: { '2': { name: 'use_new' } } });
      expect(b.repo.mergeCompanies.mock.calls[0][0].rows[0].plan.companySet).toMatchObject({ name: 'Management House' });
    });

    it('"Private Limited" and "Pvt Ltd" are one name; such a row cannot be made a second company', async () => {
      const { uc, up } = await open('NEVATIA STEEL PRIVATE LIMITED');
      expect(up.existing[0].name_differs).toBe(false);
      const r = await uc.confirm(up.job_id, admin, new Date(), { existing_actions: { '2': 'create_new' } });
      expect(r.companies_created).toBe(1);
    });
  });

  it('fixes the same problem in many rows at once, and keeps what was fixed before', async () => {
    const csvText = [
      'Company Name,City,Industry,Contact Person,Mobile',
      'A One,Surat,I.T.,Ravi,02525272',
      'B Two,Surat,i.t.,,',
      'C Three,Surat,IT,Meena,9824011111',
      'D Four,Surat,IT,Meena,9824011111',
    ].join('\n');
    const { uc, repo } = makeSetup({ csvText, existingSnapshots: new Map() });
    const up = await uc.upload(Buffer.from(csvText, 'utf8'), 'a.csv', admin);
    const group = (r: typeof up | Awaited<ReturnType<typeof uc.check>>, kind: string) => r.error_groups.find((g) => g.kind === kind)!;
    expect(up.summary.with_errors).toBe(3);

    const one = await uc.check(up.job_id, { fixes: [{ group: group(up, 'not_in_list').id, action: 'replace', from: 'I.T.', to: 'IT' }] }, admin);
    expect(one.summary).toMatchObject({ ready: 2, with_errors: 2 });
    const two = await uc.check(up.job_id, { fixes: [{ group: group(one, 'invalid').id, action: 'clear' }, { group: group(one, 'shared').id, action: 'separate' }] }, admin);
    expect(two.summary).toMatchObject({ ready: 4, with_errors: 0 });
    expect(two.error_groups).toEqual([]);
    await expect(uc.check(up.job_id, { fixes: [{ group: 'gone', action: 'clear' }] }, admin)).rejects.toBeInstanceOf(FieldValidationError);

    // All corrections can be taken back, and the import saves what the check showed
    const undone = await uc.check(up.job_id, { overrides: {}, separate_rows: [] }, admin);
    expect(undone.summary.with_errors).toBe(3);
    await uc.check(up.job_id, { overrides: two.edits.overrides, separate_rows: two.edits.separate_rows }, admin);
    expect((await uc.confirm(up.job_id, admin)).companies_created).toBe(4);
    expect(repo.mergeCompanies).not.toHaveBeenCalled();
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

  it('matches addresses by type+city and communications/follow-ups by contact+date+time+type, updating changed rows and avoiding duplicates', () => {
    const commDate = new Date('2026-10-15T05:00:00.000Z'); // 10:30 IST
    const fuDate = new Date('2026-10-20T09:00:00.000Z'); // 14:30 IST

    const saved: SavedCompanySnapshot = {
      fields: mergeCompanyFields(null, { name: 'Alpha Corp', city: 'Surat', website: 'https://old.com', pin: null }),
      contacts: [
        { company_person_id: 10, person_id: 100, name: 'Ramesh', designation: 'Manager', mobile: '9824011111', email: null, is_primary: true },
      ],
      addresses: [
        { address_id: 20, label: 'Branch', full_address: 'Old Plot 1', city: 'Surat', state: 'Gujarat', country: 'India', pin: '395001', google_maps_url: null },
      ],
      communications: [
        {
          communication_id: 30,
          contact_person_name: 'Ramesh',
          type: 'Call',
          communication_date: commDate,
          what_discussed: 'Initial intro',
          outcome: 'Interested',
          call_status: 'Received',
          not_received_reason: null,
          call_duration_seconds: 120,
        },
      ],
      follow_ups: [
        {
          follow_up_id: 40,
          contact_person_name: 'Ramesh',
          follow_up_on: fuDate,
          type: 'Meeting',
          purpose: 'Demo',
          assigned_to: 7,
          status: 'Pending',
          done_on: null,
          outcome: null,
          what_happened: null,
          reason: null,
        },
      ],
    };

    const incoming = {
      fields: { name: 'Alpha Corp', city: 'Surat', website: '', pin: '395007' },
      explicitKeys: new Set(['name', 'city', 'pin']), // blank website not in explicitKeys
      extraAddresses: [
        // Matches existing Branch + Surat -> updates full_address & pin, blanks erase nothing
        { label: 'Branch', city: 'Surat', full_address: 'New Plot 99', state: '', pin: '395009' },
        // New address (different type + city)
        { label: 'Factory', city: 'Vapi', full_address: 'GIDC Phase 2', state: 'Gujarat', pin: '396195' },
      ],
      interactions: [
        // Matches existing communication -> updates outcome
        {
          contact_name: 'Ramesh',
          type: 'Call',
          at: commDate,
          what_discussed: 'Initial intro',
          outcome: 'Proposal Requested',
          call_status: 'Received',
          not_received_reason: null,
          call_duration_seconds: null,
          done_by_id: 7,
        },
        // New communication
        {
          contact_name: 'Ramesh',
          type: 'Email',
          at: new Date('2026-10-16T06:00:00.000Z'),
          what_discussed: 'Sent brochure',
          outcome: 'Neutral',
          call_status: null,
          not_received_reason: null,
          call_duration_seconds: null,
          done_by_id: 7,
        },
      ],
      follow_ups: [
        // Matches existing follow-up -> updates purpose & status
        {
          contact_name: 'Ramesh',
          follow_up_on: fuDate,
          type: 'Meeting',
          purpose: 'Technical Demo',
          assigned_to_id: 7,
          status: 'Completed' as const,
          done_on: new Date('2026-10-20T10:00:00.000Z'),
          outcome: 'Interested',
          what_happened: 'Liked the product',
          reason: null,
        },
        // New follow-up
        {
          contact_name: 'Ramesh',
          follow_up_on: new Date('2026-10-25T05:30:00.000Z'),
          type: 'Call',
          purpose: 'Pricing discussion',
          assigned_to_id: 7,
          status: 'Pending' as const,
          done_on: null,
          outcome: null,
          what_happened: null,
          reason: null,
        },
      ],
    };

    const diffs = computeCompanyDiff(saved, incoming);
    expect(diffs.some((d) => d.field === 'website')).toBe(false); // blank never erases
    expect(diffs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'pin', kind: 'new', incoming: '395007' }),
        expect.objectContaining({ field: 'address_field', kind: 'changed', saved: 'Old Plot 1', incoming: 'New Plot 99' }),
        expect.objectContaining({ field: 'address', kind: 'new' }),
        expect.objectContaining({ field: 'communication_field', kind: 'changed', saved: 'Interested', incoming: 'Proposal Requested' }),
        expect.objectContaining({ field: 'communication', kind: 'new' }),
        expect.objectContaining({ field: 'follow_up_field', kind: 'changed', saved: 'Demo', incoming: 'Technical Demo' }),
        expect.objectContaining({ field: 'follow_up', kind: 'new' }),
      ]),
    );

    const plan = planCompanyMerge(saved, incoming, 'update_all');
    expect(plan.companySet).toEqual({ pin: '395007' });
    expect(plan.addressUpdates).toEqual([
      {
        address_id: 20,
        set: { full_address: 'New Plot 99', pin: '395009' },
        prev: { full_address: 'Old Plot 1', pin: '395001' },
      },
    ]);
    expect(plan.addressesToAdd).toHaveLength(1);
    expect(plan.communicationUpdates).toEqual([
      {
        communication_id: 30,
        set: { outcome: 'Proposal Requested' },
        prev: { outcome: 'Interested' },
      },
    ]);
    expect(plan.communicationsToAdd).toHaveLength(1);
    expect(plan.followUpUpdates).toHaveLength(1);
    expect(plan.followUpUpdates[0].follow_up_id).toBe(40);
    expect(plan.followUpUpdates[0].set).toMatchObject({
      purpose: 'Technical Demo',
      status: 'Completed',
      outcome: 'Interested',
      what_happened: 'Liked the product',
    });
    expect(plan.followUpsToAdd).toHaveLength(1);

    // Re-importing the exact same data produces 0 diffs (no duplicates)
    const afterMerge: SavedCompanySnapshot = {
      fields: { ...saved.fields, pin: '395007' },
      contacts: saved.contacts,
      addresses: [
        { address_id: 20, label: 'Branch', full_address: 'New Plot 99', city: 'Surat', state: 'Gujarat', country: 'India', pin: '395009', google_maps_url: null },
        { address_id: 21, label: 'Factory', full_address: 'GIDC Phase 2', city: 'Vapi', state: 'Gujarat', country: 'India', pin: '396195', google_maps_url: null },
      ],
      communications: [
        { ...saved.communications![0], outcome: 'Proposal Requested' },
        {
          communication_id: 31,
          contact_person_name: 'Ramesh',
          type: 'Email',
          communication_date: new Date('2026-10-16T06:00:00.000Z'),
          what_discussed: 'Sent brochure',
          outcome: 'Neutral',
          call_status: null,
          not_received_reason: null,
          call_duration_seconds: null,
        },
      ],
      follow_ups: [
        {
          ...saved.follow_ups![0],
          purpose: 'Technical Demo',
          status: 'Completed',
          done_on: new Date('2026-10-20T10:00:00.000Z'),
          outcome: 'Interested',
          what_happened: 'Liked the product',
        },
        {
          follow_up_id: 41,
          contact_person_name: 'Ramesh',
          follow_up_on: new Date('2026-10-25T05:30:00.000Z'),
          type: 'Call',
          purpose: 'Pricing discussion',
          assigned_to: 7,
          status: 'Pending',
          done_on: null,
          outcome: null,
          what_happened: null,
          reason: null,
        },
      ],
    };
    expect(computeCompanyDiff(afterMerge, incoming)).toEqual([]);
  });

  it('reverts updated company/address/communication/follow-up fields and soft-deletes added rows on undo', async () => {
    const tx = {
      leads: { updateMany: jest.fn(async () => ({ count: 0 })) },
      company_persons: {
        findMany: jest.fn(async () => []),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      persons: { updateMany: jest.fn(async () => ({ count: 1 })) },
      companies: {
        updateMany: jest.fn(async () => ({ count: 0 })),
        findMany: jest.fn(async () => [{ company_id: 1, website: 'https://new.com' }]),
        update: jest.fn(async () => ({})),
      },
      company_addresses: {
        findUnique: jest.fn(async () => ({ address_id: 20, pin: '395009' })),
        update: jest.fn(async () => ({})),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      crm_communications: {
        findUnique: jest.fn(async () => ({ communication_id: 30, outcome: 'Proposal Requested' })),
        update: jest.fn(async () => ({})),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      crm_follow_ups: {
        findUnique: jest.fn(async () => ({ follow_up_id: 40, purpose: 'Technical Demo' })),
        update: jest.fn(async () => ({})),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      crm_import_batches: {
        findUniqueOrThrow: jest.fn(async () => ({
          companies_updated: [
            {
              company_id: 1,
              set: { website: 'https://new.com' },
              prev: { website: 'https://old.com' },
              added_company_person_ids: [101],
              added_person_ids: [201],
              address_updates: [{ address_id: 20, set: { pin: '395009' }, prev: { pin: '395001' } }],
              added_address_ids: [21],
              communication_updates: [{ communication_id: 30, set: { outcome: 'Proposal Requested' }, prev: { outcome: 'Interested' } }],
              added_communication_ids: [31],
              follow_up_updates: [{ follow_up_id: 40, set: { purpose: 'Technical Demo' }, prev: { purpose: 'Demo' } }],
              added_follow_up_ids: [41],
            },
          ],
        })),
        update: jest.fn(async () => ({})),
      },
      activity_logs: { createMany: jest.fn(async () => ({ count: 0 })) },
    };

    const prisma = { $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)) };
    const repo = new PrismaSalesImportRepository(prisma as never);

    await repo.undo({
      batch: {
        batch_id: 42,
        job_id: 'job-1',
        file_name: 'test.csv',
        imported_by: 7,
        imported_at: new Date(),
        can_undo_until: new Date(Date.now() + 3600_000),
        is_undone: false,
        undone_at: null,
        companies_created: [],
        leads_created: [],
        companies_updated: [1],
      },
      actor_emp_id: 7,
    });

    expect(tx.companies.update).toHaveBeenCalledWith({
      where: { company_id: 1 },
      data: { website: 'https://old.com', updated_by: 7 },
    });
    expect(tx.company_addresses.update).toHaveBeenCalledWith({
      where: { address_id: 20 },
      data: { pin: '395001', updated_by: 7 },
    });
    expect(tx.crm_communications.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { communication_id: 30 }, data: expect.objectContaining({ outcome: 'Interested' }) }),
    );
    expect(tx.crm_follow_ups.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { follow_up_id: 40 }, data: expect.objectContaining({ purpose: 'Demo' }) }),
    );
    expect(tx.company_addresses.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { address_id: { in: [21] }, deleted_at: null } }),
    );
    expect(tx.crm_communications.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { communication_id: { in: [31] }, deleted_at: null } }),
    );
    expect(tx.crm_follow_ups.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { follow_up_id: { in: [41] }, deleted_at: null } }),
    );
  });
});
