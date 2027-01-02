import { CompanyFields } from '../entities/sales-company';
import { mergeCompanyFields } from './company-input.service';
import { SavedContactSnapshot, computeCompanyDiff, planCompanyMerge } from './company-merge.service';
import { mainAddressValue, numberedList, pairContacts } from './import-contacts.service';

const [n1, n2, n3, n4] = ['9824000001', '9824000002', '9824000003', '9824000004'];
const pairs = (v: Parameters<typeof pairContacts>[0]) => pairContacts(v).contacts.map((c) => [c.name, c.mobile]);

describe('pairing the names, numbers and emails of one row', () => {
  it('2 names and 4 numbers: the numbers without a name become Unknown', () => {
    const r = pairContacts({ contact_name: 'Rahul, Priya', mobile: [n1, n2, n3, n4].join(', ') });
    expect(r.contacts.map((c) => [c.name, c.mobile])).toEqual([['Rahul', n1], ['Priya', n2], ['Unknown 1', n3], ['Unknown 2', n4]]);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual(['2 contacts have no name and will be saved as Unknown 1, Unknown 2.']);
  });

  it('as many names as numbers, no names at all, and one name with two numbers', () => {
    expect(pairs({ contact_name: 'A, B', mobile: `${n1}, ${n2}` })).toEqual([['A', n1], ['B', n2]]);
    expect(pairs({ mobile: `${n1}, ${n2}` })).toEqual([['Unknown 1', n1], ['Unknown 2', n2]]);
    expect(pairs({ contact_name: 'A', mobile: `${n1}, ${n2}` })).toEqual([['A', n1], ['Unknown 1', n2]]);
  });

  it('keeps a name without a number, and says so', () => {
    const r = pairContacts({ contact_name: 'A, B, C', mobile: `${n1}, ${n2}` });
    expect(r.contacts[2]).toEqual({ name: 'C', designation: null, mobile: null, email: null });
    expect(r.warnings).toEqual(['C has no mobile number or email, so this contact will not be saved.']);
  });

  it('a gap keeps its place, a comma at the end does not', () => {
    expect(pairs({ contact_name: 'Rahul, , Priya', mobile: `${n1}, ${n2}, ${n3}` })).toEqual([['Rahul', n1], ['Unknown 1', n2], ['Priya', n3]]);
    expect(pairs({ contact_name: 'Rahul, N/A, Priya', mobile: `${n1}, ${n2}, ${n3}` })[1]).toEqual(['Unknown 1', n2]);
    expect(pairs({ contact_name: 'Rahul, Priya,', mobile: `${n1}, ${n2},` })).toEqual([['Rahul', n1], ['Priya', n2]]);
    expect(pairs({ contact_name: 'Rahul,\nPriya', mobile: `${n1},\n${n2}` })).toEqual([['Rahul', n1], ['Priya', n2]]);
  });

  it('reads lines, numbered lists and the usual ways to write a number', () => {
    expect(pairs({ contact_name: 'Rahul\nPriya', mobile: `+91 98240 00001 / 0${n2}` })).toEqual([['Rahul', n1], ['Priya', n2]]);
    expect(pairs({ contact_name: '1. Rahul, 2. Priya', mobile: `1.${n1}, 2.${n2}` })).toEqual([['Rahul', n1], ['Priya', n2]]);
    expect(pairs({ contact_name: '1. Shah, Rahul\n2. Priya', mobile: `1. ${n1}\n2. ${n2}` })).toEqual([['Shah, Rahul', n1], ['Priya', n2]]);
  });

  it('a wrong number is an error that says whose it is; the same number twice is one contact', () => {
    expect(pairContacts({ contact_name: 'A, B', mobile: `${n1}, 98240` }).errors).toEqual([{ field: 'Mobile', message: 'The mobile number must be 10 digits. (B: 98240)' }]);
    expect(pairs({ contact_name: 'A', mobile: `${n1}, ${n1}` })).toEqual([['A', n1]]);
    expect(pairs({ contact_name: 'A, B', mobile: `${n1}, ${n1}` })).toEqual([['A', n1], ['B', n1]]); // two people, one number
    expect(pairs({ contact_name: 'A, A', mobile: `${n1}, ${n2}` })).toEqual([['A', n1], ['A (2)', n2]]);
  });

  it('pairs emails in order, keeps all of them, and warns when the counts differ', () => {
    const same = pairContacts({ contact_name: 'A, B', mobile: `${n1}, ${n2}`, email: 'a@x.in, B@x.in' });
    expect(same.contacts.map((c) => c.email)).toEqual(['a@x.in', 'b@x.in']);
    expect(same.warnings).toEqual([]);
    const one = pairContacts({ contact_name: 'A, B', mobile: `${n1}, ${n2}`, email: 'b@x.in' });
    expect(one.warnings).toEqual(['There are 2 contacts but 1 email: check who each email belongs to.']);
    const more = pairContacts({ contact_name: 'A', mobile: n1, email: 'a@x.in, b@x.in' });
    expect(more.contacts[1]).toMatchObject({ name: 'Unknown 1', email: 'b@x.in' });
    expect(pairContacts({ contact_name: 'A, B', email: 'a@x.in, nope' }).errors[0].field).toBe('Email');
  });

  it('a comma inside a designation does not split it; lines do', () => {
    expect(pairContacts({ contact_name: 'A, B', mobile: `${n1}, ${n2}`, designation: 'Manager, Sales' }).contacts.map((c) => c.designation)).toEqual(['Manager, Sales', null]);
    expect(pairContacts({ contact_name: 'A, B', mobile: `${n1}, ${n2}`, designation: 'Director\nManager' }).contacts.map((c) => c.designation)).toEqual(['Director', 'Manager']);
  });

  it('an ordinary row stays as it was', () => {
    expect(pairContacts({ contact_name: 'Rahul Shah', mobile: n1, email: 'r@x.in', designation: 'Director' })).toEqual({
      contacts: [{ name: 'Rahul Shah', mobile: n1, email: 'r@x.in', designation: 'Director' }], errors: [], warnings: [],
    });
    expect(pairContacts({})).toEqual({ contacts: [], errors: [], warnings: [] });
  });
});

describe('an export comes back to the same people', () => {
  it('someone without a number does not take the number of the next one', () => {
    const cells = { contact_name: numberedList(['A', 'B', 'C'])!, mobile: numberedList([null, n1, n2])!, email: numberedList(['a@x.in', null, null])! };
    expect(cells.mobile).toBe(`2. ${n1}\n3. ${n2}`);
    expect(pairContacts(cells)).toEqual({
      contacts: [
        { name: 'A', designation: null, mobile: null, email: 'a@x.in' },
        { name: 'B', designation: null, mobile: n1, email: null },
        { name: 'C', designation: null, mobile: n2, email: null },
      ],
      errors: [], warnings: [],
    });
    expect(numberedList(['Surat'])).toBe('Surat');
    expect(numberedList([null, null])).toBeNull();
  });

  it('takes the main address out of a list of addresses and leaves typed text alone', () => {
    expect(mainAddressValue('full_address', '1. [Primary] Plot 5\nGIDC\n2. [Branch] Shop 2')).toBe('Plot 5\nGIDC');
    expect(mainAddressValue('full_address', '2. [Branch] Shop 2')).toBeUndefined();
    expect(mainAddressValue('full_address', '5. Shivam Estate')).toBe('5. Shivam Estate');
    expect(mainAddressValue('city', '1. Surat\n2. Vapi')).toBe('Surat');
    expect(mainAddressValue('pin', '2. 380001')).toBeUndefined();
    expect(mainAddressValue('city', 'Surat')).toBe('Surat');
  });
});

describe('a company that is already saved', () => {
  const fields = mergeCompanyFields(null, { name: 'Acme', city: 'Surat' }) as CompanyFields;
  const person = (id: number, name: string, mobile: string | null, email: string | null = null): SavedContactSnapshot =>
    ({ company_person_id: id, person_id: id, name, designation: null, mobile, email, is_primary: id === 1 });
  const incoming = (v: Parameters<typeof pairContacts>[0]) => {
    const [contact, ...extraContacts] = pairContacts(v).contacts;
    return { fields: {}, explicitKeys: new Set<string>(), contact, extraContacts };
  };

  it('never replaces a saved name with Unknown, in either mode', () => {
    const saved = { fields, contacts: [person(1, 'Rahul', n1), person(2, 'Priya', n2)] };
    const inc = incoming({ mobile: `${n1}, ${n2}` });
    expect(computeCompanyDiff(saved, inc)).toEqual([]);
    for (const mode of ['update_all', 'add_new_only'] as const) {
      expect(planCompanyMerge(saved, inc, mode)).toMatchObject({ contactUpdates: [], contactsToAdd: [] });
    }
  });

  it('a new number without a name is a new contact, not the Unknown 1 that is there', () => {
    const saved = { fields, contacts: [person(1, 'Rahul', n1), person(2, 'Unknown 1', n2)] };
    const plan = planCompanyMerge(saved, incoming({ contact_name: 'Rahul', mobile: `${n1}, ${n3}` }), 'update_all');
    expect(plan.contactUpdates).toEqual([]);
    expect(plan.contactsToAdd).toEqual([expect.objectContaining({ name: 'Unknown 2', mobile: n3 })]);
  });

  it('gives an Unknown its name when a file has it, even when only new data is added', () => {
    const saved = { fields, contacts: [person(1, 'Unknown 1', n1)] };
    const plan = planCompanyMerge(saved, incoming({ contact_name: 'Rahul', mobile: n1 }), 'add_new_only');
    expect(plan.contactUpdates[0].personSet).toEqual({ name: 'Rahul' });
  });

  it('a new number next to an email of somebody else does not rename that person', () => {
    const saved = { fields, contacts: [person(1, 'Priya', n1, 'priya@x.in')] };
    const plan = planCompanyMerge(saved, incoming({ contact_name: 'Priya', mobile: `${n1}, ${n2}`, email: ', priya@x.in' }), 'update_all');
    expect(plan.contactUpdates).toEqual([]);
    expect(plan.contactsToAdd).toEqual([expect.objectContaining({ name: 'Unknown 1', mobile: n2, email: null })]);
  });

  it('conversations of a nameless contact go to the person who has the number', () => {
    const saved = { fields, contacts: [person(1, 'Rahul', n1)], communications: [] };
    const talk = { contact_name: 'Unknown 1', type: 'Call', at: new Date('2026-12-01T05:00:00Z'), what_discussed: 'Intro', outcome: null, call_status: null, not_received_reason: null, call_duration_seconds: null, done_by_id: null };
    const plan = planCompanyMerge(saved, { ...incoming({ mobile: n1 }), interactions: [talk] }, 'update_all');
    expect(JSON.stringify(plan)).toContain('"contact_name":"Rahul"');
  });
});
