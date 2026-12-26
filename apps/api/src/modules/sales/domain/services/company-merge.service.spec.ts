import { mergeCompanyFields } from './company-input.service';
import { companyNameCityKey, isSameNameAndCity } from './company-duplicate.service';
import { computeCompanyDiff, planCompanyMerge, SavedCompanySnapshot } from './company-merge.service';

const saved = (over: Partial<SavedCompanySnapshot> = {}): SavedCompanySnapshot => ({
  fields: mergeCompanyFields(null, {
    name: 'Acme Pvt Ltd',
    city: 'Surat',
    state: 'Gujarat',
    country: 'India',
    website: 'https://old.acme.com',
    website_quality: 'Average',
    pin: null,
  }),
  contacts: [
    {
      company_person_id: 1,
      person_id: 10,
      name: 'Ramesh Patel',
      designation: 'Director',
      mobile: '9824012345',
      email: 'ramesh@acme.com',
      is_primary: true,
    },
  ],
  ...over,
});

describe('company-duplicate.service', () => {
  it('treats same name in the same city as a match regardless of case/spaces', () => {
    expect(isSameNameAndCity('  Acme   Pvt Ltd ', 'Surat', 'acme pvt ltd', ' surat ')).toBe(true);
    expect(companyNameCityKey('Acme  Pvt Ltd', 'Surat')).toBe('acme pvt ltd|surat');
  });

  it('does not treat a branch with the same name in another city as the same company', () => {
    expect(isSameNameAndCity('Acme Pvt Ltd', 'Surat', 'Acme Pvt Ltd', 'Ahmedabad')).toBe(false);
    expect(companyNameCityKey('Acme Pvt Ltd', 'Surat')).not.toBe(companyNameCityKey('Acme Pvt Ltd', 'Ahmedabad'));
  });
});

describe('company-merge.service', () => {
  it('marks changed vs new fields and ignores blank incoming values', () => {
    const diffs = computeCompanyDiff(saved(), {
      fields: mergeCompanyFields(null, {
        name: 'Acme Pvt Ltd',
        city: 'Surat',
        website: 'https://new.acme.com',
        pin: '395007',
        state: '', // blank must not erase 'Gujarat'
      }),
      explicitKeys: new Set(['name', 'city', 'website', 'pin']),
      contact: { name: 'Suresh Shah', mobile: '9824099999', email: 'suresh@acme.com' },
    });

    expect(diffs).toEqual([
      { field: 'pin', label: 'PIN', saved: null, incoming: '395007', kind: 'new' },
      { field: 'website', label: 'Website', saved: 'https://old.acme.com', incoming: 'https://new.acme.com', kind: 'changed' },
      { field: 'contact', label: 'Contact', saved: null, incoming: 'Suresh Shah · 9824099999 · suresh@acme.com', kind: 'new' },
    ]);
  });

  it('returns empty diffs when nothing differs or adds new data', () => {
    const diffs = computeCompanyDiff(saved(), {
      fields: mergeCompanyFields(null, { name: 'Acme Pvt Ltd', city: 'Surat', website: 'https://old.acme.com' }),
      explicitKeys: new Set(['name', 'city', 'website']),
      contact: { name: 'Ramesh Patel', mobile: '+91 98240 12345', email: 'RAMESH@ACME.COM' },
    });
    expect(diffs).toEqual([]);
  });

  it('Update all replaces changed values, fills empty fields, and adds new contacts without deleting existing ones', () => {
    const plan = planCompanyMerge(
      saved(),
      {
        fields: mergeCompanyFields(null, { website: 'https://new.acme.com', pin: '395007', state: '' }),
        explicitKeys: new Set(['website', 'pin']),
        contact: { name: 'Suresh Shah', mobile: '9824099999', email: 'suresh@acme.com' },
      },
      'update_all',
    );

    expect(plan.companySet).toEqual({ pin: '395007', website: 'https://new.acme.com' });
    expect(plan.companyPrev).toEqual({ pin: null, website: 'https://old.acme.com' });
    expect(plan.contactsToAdd).toEqual([
      { name: 'Suresh Shah', designation: null, mobile: '9824099999', email: 'suresh@acme.com', is_primary: false },
    ]);
    expect(plan.changes).toHaveProperty('Website', { from: 'https://old.acme.com', to: 'https://new.acme.com' });
    expect(plan.changes).toHaveProperty('PIN', { from: null, to: '395007' });
  });

  it('Add new data only fills empty fields and adds new contacts while keeping every saved value', () => {
    const plan = planCompanyMerge(
      saved(),
      {
        fields: mergeCompanyFields(null, { website: 'https://new.acme.com', pin: '395007' }),
        explicitKeys: new Set(['website', 'pin']),
        contact: { name: 'Suresh Shah', mobile: '9824099999', email: 'suresh@acme.com' },
      },
      'add_new_only',
    );

    expect(plan.companySet).toEqual({ pin: '395007' });
    expect(plan.companySet.website).toBeUndefined();
    expect(plan.contactsToAdd).toHaveLength(1);
  });

  it('never adds the same contact, phone, or email twice', () => {
    const planUpdateAll = planCompanyMerge(
      saved(),
      {
        fields: {},
        explicitKeys: new Set(),
        contact: { name: 'Ramesh Patel', mobile: '+91 98240 12345', email: 'RAMESH@ACME.COM' },
        extraContacts: [
          { name: 'Duplicate Mobile', mobile: '9824012345', email: null },
          { name: 'Ramesh Patel', mobile: '9824012345', email: 'ramesh@acme.com' },
        ],
      },
      'update_all',
    );
    expect(planUpdateAll.contactsToAdd).toEqual([]);

    const planAddNew = planCompanyMerge(
      saved(),
      {
        fields: {},
        explicitKeys: new Set(),
        contact: { name: 'Ramesh Patel', mobile: '+91 98240 12345', email: 'RAMESH@ACME.COM' },
        extraContacts: [{ name: 'Duplicate Mobile', mobile: '9824012345', email: null }],
      },
      'add_new_only',
    );
    expect(planAddNew.contactsToAdd).toEqual([]);
    expect(planAddNew.contactUpdates).toEqual([]);
  });
});
