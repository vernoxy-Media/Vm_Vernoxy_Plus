import { applyErrorFixes, ErrorRowInput, groupRowErrors } from './import-error-groups.service';
import { companyNamesLookSame } from './company-duplicate.service';

const mapping = { company: 'name', ind: 'industry', mob: 'mobile', mail: 'email', desg: 'designation', fit: 'service_fit', gidc: 'is_gidc', web: 'website_quality' };
const allowed = { Industry: ['Engineering', 'Textile'], Designation: ['Director', 'Manager'], 'Service Fit': ['CRM', 'ERP'] };
const notInList = (field: string, value: string) => ({ field, message: `"${value}" is not in the list. Use a value from the Lists sheet of the template.`, code: 'NOT_IN_LIST' as const, value });
const MOBILE = 'The mobile number must be 10 digits.';
const row = (row_number: number, errors: ErrorRowInput['errors'], cells: Record<string, string>): ErrorRowInput => ({ row_number, company_name: `Co ${row_number}`, errors, cells });

describe('groupRowErrors', () => {
  it('puts the same problem of many rows together, the most common first, and keeps every row', () => {
    const rows = [
      ...Array.from({ length: 300 }, (_, i) => row(i + 2, [notInList('Industry', i < 200 ? 'Engg' : 'Textiles')], { ind: i < 200 ? 'Engg' : 'Textiles' })),
      row(400, [{ field: 'Mobile', message: MOBILE }], { mob: '02525-27' }),
    ];
    const groups = groupRowErrors(rows, mapping, allowed);
    expect(groups.map((g) => [g.title, g.rows.length, g.actions])).toEqual([
      ['Industry is not in the list', 300, ['replace', 'clear']],
      ['Mobile number is not 10 digits', 1, ['clear']],
    ]);
    expect(groups[0].values).toEqual([{ value: 'Engg', rows: 200 }, { value: 'Textiles', rows: 100 }]);
    expect(groups[0].allowed_values).toEqual(['Engineering', 'Textile']);
    expect(groups[1].rows[0]).toMatchObject({ row: 400, value: '02525-27' });
  });

  it('a second contact with a bad number is the same problem as a first one', () => {
    const groups = groupRowErrors([
      row(2, [{ field: 'Mobile', message: MOBILE }], { mob: '123' }),
      row(3, [{ field: 'Mobile', message: `${MOBILE} (Priya: 456)` }], { mob: '9824012345, 456' }),
    ], mapping, allowed);
    expect(groups).toHaveLength(1);
    expect(groups[0].rows.map((r) => r.row)).toEqual([2, 3]);
  });

  it('offers no fix for a missing company name or a problem of another sheet', () => {
    const groups = groupRowErrors([
      row(2, [{ field: 'Company Name', message: 'Please fill this field.' }], {}),
      row(3, [{ field: 'Contacts row 5: Mobile', message: MOBILE }], {}),
      row(4, [{ field: 'Contacts row 9: Mobile', message: MOBILE }], {}),
      row(5, [notInList('Lead Source', 'Fair')], {}),
    ], mapping, allowed);
    expect(groups.every((g) => g.actions.length === 0)).toBe(true);
    expect(groups.find((g) => g.field === 'Contacts sheet: Mobile')?.rows).toHaveLength(2);
    expect(groups.find((g) => g.kind === 'missing')?.title).toBe('Company Name is missing');
  });
});

describe('applyErrorFixes', () => {
  const fix = (rows: ErrorRowInput[], action: 'replace' | 'clear' | 'separate', extra: { from?: string; to?: string } = {}) =>
    applyErrorFixes(rows, mapping, allowed, [{ group: groupRowErrors(rows, mapping, allowed)[0].id, action, ...extra }]);

  it('replaces one wrong value in every row that has it, and only there', () => {
    const rows = [row(2, [notInList('Industry', 'Engg')], { ind: 'Engg' }), row(3, [notInList('Industry', 'engg')], { ind: 'engg ' }), row(4, [notInList('Industry', 'Cloth')], { ind: 'Cloth' })];
    expect(fix(rows, 'replace', { from: 'Engg', to: 'engineering' }).overrides).toEqual({ 2: { ind: 'Engineering' }, 3: { ind: 'Engineering' } });
  });

  it('a value outside the list, or a group that is gone, is refused', () => {
    const rows = [row(2, [notInList('Industry', 'Engg')], { ind: 'Engg' })];
    expect(fix(rows, 'replace', { from: 'Engg', to: 'Space' }).unknown).toHaveLength(1);
    expect(applyErrorFixes(rows, mapping, allowed, [{ group: 'nope', action: 'clear' }])).toMatchObject({ overrides: {}, unknown: [{ group: 'nope' }] });
  });

  it('leaves out only the bad number; the other contacts keep their own number', () => {
    const rows = [row(2, [{ field: 'Mobile', message: MOBILE }], { mob: '123, 9824012345' }), row(3, [{ field: 'Mobile', message: MOBILE }], { mob: '02525-27' })];
    expect(fix(rows, 'clear').overrides).toEqual({ 2: { mob: '2. 9824012345' }, 3: { mob: '' } });
  });

  it('works inside a cell with several values', () => {
    expect(fix([row(2, [notInList('Service Fit', 'SAP')], { fit: 'ERP, SAP' })], 'clear').overrides).toEqual({ 2: { fit: 'ERP' } });
    expect(fix([row(2, [notInList('Designation', 'Boss')], { desg: '1. Director\n2. Boss' })], 'replace', { from: 'Boss', to: 'Manager' }).overrides).toEqual({ 2: { desg: '1. Director\n2. Manager' } });
  });

  it('a contact without a name loses its designation; missing GIDC details make it not GIDC', () => {
    expect(fix([row(2, [{ field: 'Contact Person', message: 'Please fill this field.' }], { desg: 'Director' })], 'clear').overrides).toEqual({ 2: { desg: '' } });
    expect(fix([row(2, [{ field: 'GIDC Name', message: 'Please fill this field.' }], { gidc: 'Yes' })], 'clear').overrides).toEqual({ 2: { gidc: '' } });
  });

  it('two companies with one number can be imported separately, or the number left out', () => {
    const rows = [row(3, [{ field: 'Mobile', message: 'Row 2 has it', code: 'SHARED_IN_FILE', value: '9824012345' }], { mob: '+91 98240 12345 / 9824099999' })];
    expect(fix(rows, 'separate')).toMatchObject({ overrides: {}, separate_rows: [3] });
    expect(fix(rows, 'clear').overrides).toEqual({ 3: { mob: '2. 9824099999' } });
  });

  it('does not offer a fix when the wrong value is not in the company row', () => {
    const [g] = groupRowErrors([row(2, [notInList('Service Fit', 'SAP')], { fit: 'ERP,CRM' })], mapping, allowed);
    expect(g.actions).toEqual([]);
  });
});

describe('companyNamesLookSame', () => {
  it.each([
    ['NEVATIA STEEL & ALLOYS PVT. LTD.', 'Nevatia Steel and Alloys Private Limited', true],
    ['M/s ABC Industries', 'ABC Industries', true],
    ['NEVATIA STEEL & ALLOYS PVT. LTD.', 'MANAGEMENT HOUSE', false],
    ['Tata Steel', 'Tata Steel Wires', false],
    ['The Company Ltd', 'Co Pvt Ltd', false],
  ])('%s / %s: %s', (a, b, expected) => expect(companyNamesLookSame(a, b)).toBe(expected));
});
