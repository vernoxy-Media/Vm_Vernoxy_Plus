import { CompanyFields } from '../entities/sales-company';
import { isUnknownName, nextUnknownName } from './import-contacts.service';
import { cleanText, nameKey, normalizeEmail, normalizeMobile } from './sales-normalization.service';

export type MergeMode = 'update_all' | 'add_new_only';
export type DiffKind = 'changed' | 'new';
export type FieldChoice = 'keep_saved' | 'use_new';

export interface CompanyDiffItem {
  field: string;
  /** Unique key for per-line fieldChoices when a field (e.g. contact_name) can appear multiple times. Defaults to `field`. */
  choice_key?: string;
  label: string;
  saved: string | null;
  incoming: string;
  kind: DiffKind;
}

export interface SavedAddressSnapshot {
  address_id: number;
  label: string;
  full_address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  pin: string | null;
  google_maps_url: string | null;
}

export interface IncomingAddressEntry {
  label?: string | null;
  full_address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  pin?: string | null;
  google_maps_url?: string | null;
}

export interface SavedContactSnapshot {
  company_person_id: number;
  person_id: number;
  name: string;
  designation: string | null;
  mobile: string | null;
  email: string | null;
  is_primary: boolean;
}

export interface IncomingContactEntry {
  name?: string | null;
  designation?: string | null;
  mobile?: string | null;
  email?: string | null;
}

export interface SavedCommunicationSnapshot {
  communication_id: number;
  contact_person_name: string | null;
  type: string;
  communication_date: Date;
  what_discussed: string;
  outcome: string | null;
  call_status: string | null;
  not_received_reason: string | null;
  call_duration_seconds: number | null;
}

export interface IncomingCommunicationEntry {
  contact_name: string;
  type: string;
  at: Date;
  what_discussed: string | null;
  outcome: string | null;
  call_status: string | null;
  not_received_reason: string | null;
  call_duration_seconds: number | null;
  done_by_id: number | null;
}

export interface SavedFollowUpSnapshot {
  follow_up_id: number;
  contact_person_name: string | null;
  follow_up_on: Date;
  type: string;
  purpose: string | null;
  assigned_to: number;
  status: string;
  done_on: Date | null;
  outcome: string | null;
  what_happened: string | null;
  reason: string | null;
}

export interface IncomingFollowUpEntry {
  contact_name: string;
  follow_up_on: Date;
  type: string;
  purpose: string | null;
  assigned_to_id: number;
  status: 'Pending' | 'Overdue' | 'Completed' | 'Cancelled';
  done_on: Date | null;
  outcome: string | null;
  what_happened: string | null;
  reason: string | null;
}

export interface IncomingCompanyData {
  fields: Partial<CompanyFields>;
  /** Keys explicitly present (non-blank) in the raw user/file input so defaults don't overwrite saved values. */
  explicitKeys?: ReadonlySet<string>;
  contact?: IncomingContactEntry | null;
  extraContacts?: IncomingContactEntry[];
  extraAddresses?: IncomingAddressEntry[];
  interactions?: IncomingCommunicationEntry[];
  follow_ups?: IncomingFollowUpEntry[];
}

export interface SavedCompanySnapshot {
  fields: CompanyFields;
  contacts: SavedContactSnapshot[];
  addresses?: SavedAddressSnapshot[];
  communications?: SavedCommunicationSnapshot[];
  follow_ups?: SavedFollowUpSnapshot[];
}

const COMPARED_FIELDS: Array<{ key: keyof CompanyFields; label: string }> = [
  { key: 'name', label: 'Company Name' },
  { key: 'no_of_branches', label: 'No. of Branches' },
  { key: 'no_of_plants', label: 'No. of Plants' },
  { key: 'full_address', label: 'Full Address' },
  { key: 'city', label: 'City' },
  { key: 'state', label: 'State' },
  { key: 'country', label: 'Country' },
  { key: 'pin', label: 'PIN' },
  { key: 'google_maps_url', label: 'Google Maps' },
  { key: 'is_gidc', label: 'Is GIDC' },
  { key: 'gidc_name', label: 'GIDC Name' },
  { key: 'gidc_area_phase', label: 'GIDC Area/Phase' },
  { key: 'nature_of_business', label: 'Nature of Business' },
  { key: 'industry', label: 'Industry' },
  { key: 'products_services', label: 'Products / Services' },
  { key: 'estimated_employees', label: 'Estimated Employees' },
  { key: 'estimated_turnover', label: 'Estimated Turnover' },
  { key: 'year_established', label: 'Year Established' },
  { key: 'existing_major_clients', label: 'Existing Major Clients' },
  { key: 'website', label: 'Website' },
  { key: 'website_quality', label: 'Website Quality' },
  { key: 'developed_by', label: 'Developed By' },
  { key: 'linkedin_url', label: 'LinkedIn' },
  { key: 'instagram_url', label: 'Instagram' },
  { key: 'facebook_url', label: 'Facebook' },
  { key: 'youtube_url', label: 'YouTube' },
  { key: 'google_business_profile_url', label: 'Google Business Profile' },
];

function isBlank(v: unknown): boolean {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
}

function formatVal(v: unknown): string | null {
  if (isBlank(v)) return null;
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  return String(v);
}

function formatIstDateTimeShort(d: Date): string {
  const ist = new Date(d.getTime() + 5.5 * 60 * 60 * 1000);
  const yyyy = ist.getUTCFullYear();
  const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(ist.getUTCDate()).padStart(2, '0');
  const hh = String(ist.getUTCHours()).padStart(2, '0');
  const mi = String(ist.getUTCMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}`;
}

function addrTypeCityKey(label: string | null | undefined, city: string | null | undefined): string {
  return `${(cleanText(label) ?? 'Additional Address').toLowerCase()}|${(cleanText(city) ?? '').toLowerCase()}`;
}

function activityMatchKey(contactName: string | null | undefined, at: Date, type: string | null | undefined): string {
  const minuteBucket = Math.floor(at.getTime() / 60_000);
  return `${nameKey(contactName)}|${minuteBucket}|${(cleanText(type) ?? '').toLowerCase()}`;
}

function effectiveCommWhat(c: {
  type: string;
  call_status: string | null;
  not_received_reason: string | null;
  what_discussed: string | null;
}): string | null {
  if (c.type === 'Call' && c.call_status === 'Not received') {
    return `Call not received: ${c.not_received_reason ?? ''}${c.what_discussed ? `. ${c.what_discussed}` : ''}`;
  }
  return cleanText(c.what_discussed);
}

const ADDRESS_COMPARED_FIELDS: Array<{ key: keyof IncomingAddressEntry; label: string }> = [
  { key: 'full_address', label: 'Full Address' },
  { key: 'state', label: 'State' },
  { key: 'country', label: 'Country' },
  { key: 'pin', label: 'PIN' },
  { key: 'google_maps_url', label: 'Google Maps' },
];

function findMatchingAddress(
  saved: SavedAddressSnapshot[],
  inc: IncomingAddressEntry,
): SavedAddressSnapshot | undefined {
  const key = addrTypeCityKey(inc.label, inc.city);
  return saved.find((a) => addrTypeCityKey(a.label, a.city) === key);
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (isBlank(a) && isBlank(b)) return true;
  if (isBlank(a) || isBlank(b)) return false;
  if (a instanceof Date || b instanceof Date) {
    const da = a instanceof Date ? a.getTime() : new Date(String(a)).getTime();
    const db = b instanceof Date ? b.getTime() : new Date(String(b)).getTime();
    return Math.floor(da / 60_000) === Math.floor(db / 60_000);
  }
  if (typeof a === 'boolean' || typeof b === 'boolean') return Boolean(a) === Boolean(b);
  if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b);
  return String(a).trim() === String(b).trim();
}

export function normalizeIncomingContacts(incoming: IncomingCompanyData): Array<{
  name: string | null;
  designation: string | null;
  mobile: string | null;
  email: string | null;
}> {
  const list: IncomingContactEntry[] = [];
  if (incoming.contact) list.push(incoming.contact);
  if (incoming.extraContacts) list.push(...incoming.extraContacts);

  const seen = new Set<string>();
  const out: Array<{ name: string | null; designation: string | null; mobile: string | null; email: string | null }> = [];
  for (const c of list) {
    const name = cleanText(c.name);
    const designation = cleanText(c.designation);
    const mobile = normalizeMobile(c.mobile);
    const email = normalizeEmail(c.email);
    if (!name && !mobile && !email) continue;
    const dedupeKey = `${nameKey(name)}|${mobile ?? ''}|${email ?? ''}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push({ name, designation, mobile, email });
  }
  return out;
}

function findMatchingContact(
  saved: SavedContactSnapshot[],
  inc: { name: string | null; mobile: string | null; email: string | null },
): SavedContactSnapshot | undefined {
  // Two people can share a number or an email: among them, the one with the same name comes first.
  const sameName = (s: SavedContactSnapshot) => Boolean(inc.name) && nameKey(s.name) === nameKey(inc.name);
  if (inc.mobile) {
    const byMob = saved.filter((s) => normalizeMobile(s.mobile) === inc.mobile);
    if (byMob.length > 0) return byMob.find(sameName) ?? byMob[0];
  }
  return saved.find(sameName) ?? (inc.email ? saved.find((s) => normalizeEmail(s.email) === inc.email) : undefined);
}

/**
 * "Unknown 1" of a file only means "no name given". When the company already has that number or email, the saved name
 * is kept; otherwise the contact gets the next free "Unknown N", so it is never taken for another nameless contact.
 * Conversations and follow-ups of the file that name the contact go along with it.
 */
export function resolveUnknownContacts(savedContacts: SavedContactSnapshot[], incoming: IncomingCompanyData): IncomingCompanyData {
  const all = [...(incoming.contact ? [incoming.contact] : []), ...(incoming.extraContacts ?? [])];
  if (!all.some((c) => isUnknownName(c.name))) return incoming;

  const taken = new Set([
    ...savedContacts.map((s) => nameKey(s.name)),
    ...all.filter((c) => !savedContacts.some((s) => nameKey(s.name) === nameKey(c.name))).map((c) => nameKey(c.name)),
  ]);
  const renamed = new Map<string, string>();
  const resolve = (c: IncomingContactEntry): IncomingContactEntry => {
    if (!isUnknownName(c.name)) return c;
    const mobile = normalizeMobile(c.mobile);
    const email = normalizeEmail(c.email);
    const byMobile = mobile ? savedContacts.find((s) => normalizeMobile(s.mobile) === mobile) : undefined;
    const byEmail = email ? savedContacts.find((s) => normalizeEmail(s.email) === email) : undefined;
    const known = byMobile ?? (mobile ? undefined : byEmail);
    let name = renamed.get(nameKey(c.name));
    if (!name) {
      if (known) name = known.name;
      else name = savedContacts.some((s) => nameKey(s.name) === nameKey(c.name)) ? nextUnknownName(taken) : (c.name as string);
      renamed.set(nameKey(c.name), name);
    }
    // A new number next to an email somebody else already has: the email stays with that person
    return { ...c, name, email: !known && byEmail ? null : c.email };
  };
  const nameOf = (name: string) => renamed.get(nameKey(name)) ?? name;
  return {
    ...incoming,
    contact: incoming.contact ? resolve(incoming.contact) : incoming.contact,
    extraContacts: incoming.extraContacts?.map(resolve),
    interactions: incoming.interactions?.map((i) => ({ ...i, contact_name: nameOf(i.contact_name) })),
    follow_ups: incoming.follow_ups?.map((f) => ({ ...f, contact_name: nameOf(f.contact_name) })),
  };
}

/**
 * Compares an incoming company + contacts against the saved record.
 * - Blank incoming values are ignored (Rule 1).
 * - Repeated contacts, phones, or emails are not reported as new (Rule 3).
 */
export function computeCompanyDiff(saved: SavedCompanySnapshot, data: IncomingCompanyData): CompanyDiffItem[] {
  const incoming = resolveUnknownContacts(saved.contacts, data);
  const diffs: CompanyDiffItem[] = [];

  for (const { key, label } of COMPARED_FIELDS) {
    if (incoming.explicitKeys && !incoming.explicitKeys.has(key)) continue;
    const incVal = incoming.fields[key];
    if (isBlank(incVal)) continue;

    const savedVal = saved.fields[key];
    if (valuesEqual(savedVal, incVal)) continue;

    diffs.push({
      field: key,
      label,
      saved: formatVal(savedVal),
      incoming: formatVal(incVal)!,
      kind: isBlank(savedVal) ? 'new' : 'changed',
    });
  }

  // Track existing phones and emails on the company so we never suggest adding a duplicate.
  const existingMobiles = new Set(
    saved.contacts.map((c) => normalizeMobile(c.mobile)).filter((x): x is string => Boolean(x)),
  );
  const existingEmails = new Set(
    saved.contacts.map((c) => normalizeEmail(c.email)).filter((x): x is string => Boolean(x)),
  );

  const incomingContacts = normalizeIncomingContacts(incoming);
  const matchedCounts = new Map<number, number>();
  for (const inc of incomingContacts) {
    const matched = findMatchingContact(saved.contacts, inc);
    if (matched) {
      const occ = matchedCounts.get(matched.company_person_id) ?? 0;
      matchedCounts.set(matched.company_person_id, occ + 1);
      const contactChoiceKey = (field: string) =>
        occ === 0
          ? `contact:${matched.company_person_id}:${field}`
          : `contact:${matched.company_person_id}:${occ}:${field}`;

      if (inc.name && nameKey(inc.name) !== nameKey(matched.name)) {
        diffs.push({
          field: 'contact_name',
          choice_key: contactChoiceKey('contact_name'),
          label: 'Contact Person',
          saved: matched.name,
          incoming: inc.name,
          kind: isUnknownName(matched.name) ? 'new' : 'changed',
        });
      }
      if (inc.designation && !valuesEqual(matched.designation, inc.designation)) {
        diffs.push({
          field: 'designation',
          choice_key: contactChoiceKey('designation'),
          label: 'Designation',
          saved: formatVal(matched.designation),
          incoming: inc.designation,
          kind: isBlank(matched.designation) ? 'new' : 'changed',
        });
      }
      if (inc.mobile && normalizeMobile(matched.mobile) !== inc.mobile && !existingMobiles.has(inc.mobile)) {
        diffs.push({
          field: 'mobile',
          choice_key: contactChoiceKey('mobile'),
          label: 'Mobile',
          saved: formatVal(matched.mobile),
          incoming: inc.mobile,
          kind: isBlank(matched.mobile) ? 'new' : 'changed',
        });
        existingMobiles.add(inc.mobile);
      }
      if (inc.email && normalizeEmail(matched.email) !== inc.email && !existingEmails.has(inc.email)) {
        diffs.push({
          field: 'email',
          choice_key: contactChoiceKey('email'),
          label: 'Email',
          saved: formatVal(matched.email),
          incoming: inc.email,
          kind: isBlank(matched.email) ? 'new' : 'changed',
        });
        existingEmails.add(inc.email);
      }
    } else {
      // Check if phone or email already exists elsewhere on the company
      const freshMobile = inc.mobile && !existingMobiles.has(inc.mobile) ? inc.mobile : null;
      const freshEmail = inc.email && !existingEmails.has(inc.email) ? inc.email : null;
      const hasFreshName = Boolean(inc.name && !saved.contacts.some((s) => nameKey(s.name) === nameKey(inc.name)));
      if (!freshMobile && !freshEmail && !hasFreshName) continue;

      const summary = [inc.name, freshMobile, freshEmail].filter(Boolean).join(' · ');
      if (summary) {
        diffs.push({
          field: 'contact',
          label: 'Contact',
          saved: null,
          incoming: summary,
          kind: 'new',
        });
        if (freshMobile) existingMobiles.add(freshMobile);
        if (freshEmail) existingEmails.add(freshEmail);
      }
    }
  }

  const normalizeAddrKey = (a: { full_address?: string | null; city?: string | null; pin?: string | null }) =>
    `${cleanText(a.full_address)?.toLowerCase() ?? ''}|${cleanText(a.city)?.toLowerCase() ?? ''}|${cleanText(a.pin)?.toLowerCase() ?? ''}`;

  const primaryAddrKey =
    saved.fields.full_address || saved.fields.city ? normalizeAddrKey(saved.fields) : null;
  const seenAddrTypeCity = new Set<string>();
  const savedAddresses = saved.addresses ?? [];

  for (const incAddr of incoming.extraAddresses ?? []) {
    const full = cleanText(incAddr.full_address);
    const city = cleanText(incAddr.city);
    const pin = cleanText(incAddr.pin);
    if (!full && !city) continue;

    const tcKey = addrTypeCityKey(incAddr.label, city);
    if (seenAddrTypeCity.has(tcKey)) continue;
    seenAddrTypeCity.add(tcKey);

    const matchedAddr = findMatchingAddress(savedAddresses, incAddr);
    if (matchedAddr) {
      for (const { key, label: fieldLabel } of ADDRESS_COMPARED_FIELDS) {
        const incVal = cleanText(incAddr[key]);
        if (isBlank(incVal)) continue;
        const savedVal = matchedAddr[key as keyof SavedAddressSnapshot];
        if (valuesEqual(savedVal, incVal)) continue;
        diffs.push({
          field: 'address_field',
          choice_key: `address:${matchedAddr.address_id}:${key}`,
          label: `${matchedAddr.label}${matchedAddr.city ? ` (${matchedAddr.city})` : ''} · ${fieldLabel}`,
          saved: formatVal(savedVal),
          incoming: incVal!,
          kind: isBlank(savedVal) ? 'new' : 'changed',
        });
      }
    } else {
      if (primaryAddrKey && normalizeAddrKey({ full_address: full, city, pin }) === primaryAddrKey) continue;
      const summary = [cleanText(incAddr.label) ?? 'Additional Address', full, city, pin].filter(Boolean).join(' · ');
      diffs.push({
        field: 'address',
        label: 'Address',
        saved: null,
        incoming: summary,
        kind: 'new',
      });
    }
  }

  // Communications: match by contact, date, time, and type
  const savedComms = saved.communications ?? [];
  const seenCommKeys = new Set<string>();
  for (const incComm of incoming.interactions ?? []) {
    const cKey = activityMatchKey(incComm.contact_name, incComm.at, incComm.type);
    if (seenCommKeys.has(cKey)) continue;
    seenCommKeys.add(cKey);

    const matched = savedComms.find((s) => activityMatchKey(s.contact_person_name, s.communication_date, s.type) === cKey);
    if (matched) {
      const notReceived = incComm.type === 'Call' && incComm.call_status === 'Not received';
      const incWhat = effectiveCommWhat(incComm);
      const commPairs: Array<{ field: string; label: string; savedVal: unknown; incVal: unknown }> = [
        { field: 'what_discussed', label: 'What Discussed', savedVal: matched.what_discussed, incVal: incWhat },
        { field: 'outcome', label: 'Outcome', savedVal: matched.outcome, incVal: notReceived ? null : cleanText(incComm.outcome) },
        { field: 'call_status', label: 'Call Status', savedVal: matched.call_status, incVal: cleanText(incComm.call_status) },
        { field: 'not_received_reason', label: 'Not Received Reason', savedVal: matched.not_received_reason, incVal: cleanText(incComm.not_received_reason) },
        { field: 'call_duration_seconds', label: 'Call Duration (sec)', savedVal: matched.call_duration_seconds, incVal: incComm.call_duration_seconds },
      ];
      for (const p of commPairs) {
        if (isBlank(p.incVal) || valuesEqual(p.savedVal, p.incVal)) continue;
        diffs.push({
          field: 'communication_field',
          choice_key: `comm:${matched.communication_id}:${p.field}`,
          label: `Communication (${matched.type} · ${matched.contact_person_name ?? ''} · ${formatIstDateTimeShort(matched.communication_date)}) · ${p.label}`,
          saved: formatVal(p.savedVal),
          incoming: formatVal(p.incVal)!,
          kind: isBlank(p.savedVal) ? 'new' : 'changed',
        });
      }
    } else {
      diffs.push({
        field: 'communication',
        label: 'Communication',
        saved: null,
        incoming: `${incComm.type} · ${incComm.contact_name} · ${formatIstDateTimeShort(incComm.at)}`,
        kind: 'new',
      });
    }
  }

  // Follow-ups: match by contact, date, time, and type
  const savedFollowUps = saved.follow_ups ?? [];
  const seenFuKeys = new Set<string>();
  for (const incFu of incoming.follow_ups ?? []) {
    const fKey = activityMatchKey(incFu.contact_name, incFu.follow_up_on, incFu.type);
    if (seenFuKeys.has(fKey)) continue;
    seenFuKeys.add(fKey);

    const matched = savedFollowUps.find((s) => activityMatchKey(s.contact_person_name, s.follow_up_on, s.type) === fKey);
    if (matched) {
      const fuPairs: Array<{ field: string; label: string; savedVal: unknown; incVal: unknown; fmt?: (v: unknown) => string | null }> = [
        { field: 'purpose', label: 'Purpose', savedVal: matched.purpose, incVal: cleanText(incFu.purpose) },
        { field: 'status', label: 'Status', savedVal: matched.status, incVal: incFu.status },
        { field: 'done_on', label: 'Done On', savedVal: matched.done_on, incVal: incFu.done_on, fmt: (v) => (v instanceof Date ? formatIstDateTimeShort(v) : formatVal(v)) },
        { field: 'outcome', label: 'Outcome', savedVal: matched.outcome, incVal: cleanText(incFu.outcome) },
        { field: 'what_happened', label: 'What Happened', savedVal: matched.what_happened, incVal: cleanText(incFu.what_happened) },
        { field: 'reason', label: 'Reason', savedVal: matched.reason, incVal: cleanText(incFu.reason) },
      ];
      for (const p of fuPairs) {
        if (isBlank(p.incVal) || valuesEqual(p.savedVal, p.incVal)) continue;
        diffs.push({
          field: 'follow_up_field',
          choice_key: `followup:${matched.follow_up_id}:${p.field}`,
          label: `Follow-up (${matched.type} · ${matched.contact_person_name ?? ''} · ${formatIstDateTimeShort(matched.follow_up_on)}) · ${p.label}`,
          saved: p.fmt ? p.fmt(p.savedVal) : formatVal(p.savedVal),
          incoming: (p.fmt ? p.fmt(p.incVal) : formatVal(p.incVal))!,
          kind: isBlank(p.savedVal) ? 'new' : 'changed',
        });
      }
    } else {
      diffs.push({
        field: 'follow_up',
        label: 'Follow-up',
        saved: null,
        incoming: `${incFu.type} · ${incFu.contact_name} · ${formatIstDateTimeShort(incFu.follow_up_on)} (${incFu.status})`,
        kind: 'new',
      });
    }
  }

  return diffs;
}

export interface MergePlan {
  companySet: Partial<CompanyFields>;
  companyPrev: Record<string, unknown>;
  contactUpdates: Array<{
    company_person_id: number;
    person_id: number;
    personSet: { name?: string; mobile?: string | null; email?: string | null };
    personPrev: { name?: string; mobile?: string | null; email?: string | null };
    designationSet?: string | null;
    designationPrev?: string | null;
  }>;
  contactsToAdd: Array<{
    name: string;
    designation: string | null;
    mobile: string | null;
    email: string | null;
    is_primary: boolean;
  }>;
  addressUpdates: Array<{
    address_id: number;
    set: Record<string, unknown>;
    prev: Record<string, unknown>;
  }>;
  addressesToAdd: Array<{
    label: string;
    full_address: string | null;
    city: string | null;
    state: string | null;
    country: string;
    pin: string | null;
    google_maps_url: string | null;
  }>;
  communicationUpdates: Array<{
    communication_id: number;
    set: Record<string, unknown>;
    prev: Record<string, unknown>;
  }>;
  communicationsToAdd: IncomingCommunicationEntry[];
  followUpUpdates: Array<{
    follow_up_id: number;
    set: Record<string, unknown>;
    prev: Record<string, unknown>;
  }>;
  followUpsToAdd: IncomingFollowUpEntry[];
  changes: Record<string, { from: unknown; to: unknown }>;
}

/**
 * Computes the exact database updates & additions for either 'update_all' or 'add_new_only'.
 * Enforces:
 * 1. Blank new values never erase saved values.
 * 2. Neither mode deletes existing contacts, phones, or addresses.
 * 3. Neither mode adds the same contact, phone, or email twice.
 */
export function planCompanyMerge(
  saved: SavedCompanySnapshot,
  data: IncomingCompanyData,
  mode: MergeMode,
  fieldChoices?: Record<string, FieldChoice>,
): MergePlan {
  const incoming = resolveUnknownContacts(saved.contacts, data);
  const companySet: Partial<CompanyFields> = {};
  const companyPrev: Record<string, unknown> = {};
  const changes: Record<string, { from: unknown; to: unknown }> = {};

  const shouldUseNew = (savedVal: unknown, choiceKey: string, fallbackField?: string): boolean => {
    if (isBlank(savedVal)) return true;
    const choice = fieldChoices?.[choiceKey] ?? (fallbackField ? fieldChoices?.[fallbackField] : undefined);
    if (choice === 'keep_saved') return false;
    if (mode === 'add_new_only' && choice !== 'use_new') return false;
    return true;
  };

  for (const { key, label } of COMPARED_FIELDS) {
    if (incoming.explicitKeys && !incoming.explicitKeys.has(key)) continue;
    const incVal = incoming.fields[key];
    if (isBlank(incVal)) continue;

    const savedVal = saved.fields[key];
    if (valuesEqual(savedVal, incVal)) continue;

    if (!shouldUseNew(savedVal, key)) continue;

    (companySet as Record<string, unknown>)[key] = incVal;
    companyPrev[key] = savedVal ?? null;
    changes[label] = { from: savedVal ?? null, to: incVal };
  }

  const existingMobiles = new Set(
    saved.contacts.map((c) => normalizeMobile(c.mobile)).filter((x): x is string => Boolean(x)),
  );
  const existingEmails = new Set(
    saved.contacts.map((c) => normalizeEmail(c.email)).filter((x): x is string => Boolean(x)),
  );
  const hasPrimary = saved.contacts.some((c) => c.is_primary);
  let assignedPrimary = hasPrimary;

  const contactUpdates: MergePlan['contactUpdates'] = [];
  const contactsToAdd: MergePlan['contactsToAdd'] = [];

  const matchedCounts = new Map<number, number>();
  for (const inc of normalizeIncomingContacts(incoming)) {
    const matched = findMatchingContact(saved.contacts, inc);
    if (matched) {
      const occ = matchedCounts.get(matched.company_person_id) ?? 0;
      matchedCounts.set(matched.company_person_id, occ + 1);
      const contactChoiceKey = (field: string) =>
        occ === 0
          ? `contact:${matched.company_person_id}:${field}`
          : `contact:${matched.company_person_id}:${occ}:${field}`;

      const personSet: { name?: string; mobile?: string | null; email?: string | null } = {};
      const personPrev: { name?: string; mobile?: string | null; email?: string | null } = {};

      if (inc.name && nameKey(inc.name) !== nameKey(matched.name)) {
        if (shouldUseNew(isUnknownName(matched.name) ? null : matched.name, contactChoiceKey('contact_name'), 'contact_name')) {
          personSet.name = inc.name;
          personPrev.name = matched.name;
          changes[`Contact (${matched.name}) Name`] = { from: matched.name, to: inc.name };
        }
      }
      if (inc.mobile && normalizeMobile(matched.mobile) !== inc.mobile && !existingMobiles.has(inc.mobile)) {
        if (shouldUseNew(matched.mobile, contactChoiceKey('mobile'), 'mobile')) {
          personSet.mobile = inc.mobile;
          personPrev.mobile = matched.mobile ?? null;
          existingMobiles.add(inc.mobile);
          changes[`Contact (${matched.name}) Mobile`] = { from: matched.mobile ?? null, to: inc.mobile };
        }
      }
      if (inc.email && normalizeEmail(matched.email) !== inc.email && !existingEmails.has(inc.email)) {
        if (shouldUseNew(matched.email, contactChoiceKey('email'), 'email')) {
          personSet.email = inc.email;
          personPrev.email = matched.email ?? null;
          existingEmails.add(inc.email);
          changes[`Contact (${matched.name}) Email`] = { from: matched.email ?? null, to: inc.email };
        }
      }

      let designationSet: string | null | undefined;
      let designationPrev: string | null | undefined;
      if (inc.designation && !valuesEqual(matched.designation, inc.designation)) {
        if (shouldUseNew(matched.designation, contactChoiceKey('designation'), 'designation')) {
          designationSet = inc.designation;
          designationPrev = matched.designation ?? null;
          changes[`Contact (${matched.name}) Designation`] = { from: matched.designation ?? null, to: inc.designation };
        }
      }

      if (Object.keys(personSet).length > 0 || designationSet !== undefined) {
        contactUpdates.push({
          company_person_id: matched.company_person_id,
          person_id: matched.person_id,
          personSet,
          personPrev,
          designationSet,
          designationPrev,
        });
      }
    } else {
      const freshMobile = inc.mobile && !existingMobiles.has(inc.mobile) ? inc.mobile : null;
      const freshEmail = inc.email && !existingEmails.has(inc.email) ? inc.email : null;
      const hasFreshName = Boolean(inc.name && !saved.contacts.some((s) => nameKey(s.name) === nameKey(inc.name)));
      if (!freshMobile && !freshEmail && !hasFreshName) continue;

      const contactName = inc.name ?? 'Primary Contact';
      const isPrimary = !assignedPrimary;
      assignedPrimary = true;
      contactsToAdd.push({
        name: contactName,
        designation: inc.designation,
        mobile: freshMobile,
        email: freshEmail,
        is_primary: isPrimary,
      });
      if (freshMobile) existingMobiles.add(freshMobile);
      if (freshEmail) existingEmails.add(freshEmail);
      changes[`Added Contact (${contactName})`] = {
        from: null,
        to: [contactName, freshMobile, freshEmail].filter(Boolean).join(' · '),
      };
    }
  }

  const addressUpdates: MergePlan['addressUpdates'] = [];
  const addressesToAdd: MergePlan['addressesToAdd'] = [];
  const normalizeAddrKey = (a: { full_address?: string | null; city?: string | null; pin?: string | null }) =>
    `${cleanText(a.full_address)?.toLowerCase() ?? ''}|${cleanText(a.city)?.toLowerCase() ?? ''}|${cleanText(a.pin)?.toLowerCase() ?? ''}`;
  const primaryAddrKey =
    saved.fields.full_address || saved.fields.city ? normalizeAddrKey(saved.fields) : null;
  const seenAddrTypeCity = new Set<string>();
  const savedAddresses = saved.addresses ?? [];

  for (const incAddr of incoming.extraAddresses ?? []) {
    const full = cleanText(incAddr.full_address);
    const city = cleanText(incAddr.city);
    const pin = cleanText(incAddr.pin);
    if (!full && !city) continue;
    const tcKey = addrTypeCityKey(incAddr.label, city);
    if (seenAddrTypeCity.has(tcKey)) continue;
    seenAddrTypeCity.add(tcKey);

    const matchedAddr = findMatchingAddress(savedAddresses, incAddr);
    if (matchedAddr) {
      const aSet: Record<string, unknown> = {};
      const aPrev: Record<string, unknown> = {};
      for (const { key, label: fieldLabel } of ADDRESS_COMPARED_FIELDS) {
        const incVal = cleanText(incAddr[key]);
        if (isBlank(incVal)) continue;
        const savedVal = matchedAddr[key as keyof SavedAddressSnapshot];
        if (valuesEqual(savedVal, incVal)) continue;
        if (!shouldUseNew(savedVal, `address:${matchedAddr.address_id}:${key}`, 'address_field')) continue;
        aSet[key] = incVal;
        aPrev[key] = savedVal ?? null;
        changes[`Address (${matchedAddr.label}${matchedAddr.city ? `, ${matchedAddr.city}` : ''}) ${fieldLabel}`] = {
          from: savedVal ?? null,
          to: incVal,
        };
      }
      if (Object.keys(aSet).length > 0) {
        addressUpdates.push({ address_id: matchedAddr.address_id, set: aSet, prev: aPrev });
      }
    } else {
      if (primaryAddrKey && normalizeAddrKey({ full_address: full, city, pin }) === primaryAddrKey) continue;
      const label = cleanText(incAddr.label) ?? 'Additional Address';
      addressesToAdd.push({
        label: label.slice(0, 60),
        full_address: full,
        city,
        state: cleanText(incAddr.state),
        country: cleanText(incAddr.country) ?? 'India',
        pin,
        google_maps_url: cleanText(incAddr.google_maps_url),
      });
      changes[`Added Address (${label})`] = {
        from: null,
        to: [full, city, pin].filter(Boolean).join(', '),
      };
    }
  }

  // Communications
  const communicationUpdates: MergePlan['communicationUpdates'] = [];
  const communicationsToAdd: IncomingCommunicationEntry[] = [];
  const savedComms = saved.communications ?? [];
  const seenCommKeys = new Set<string>();
  for (const incComm of incoming.interactions ?? []) {
    const cKey = activityMatchKey(incComm.contact_name, incComm.at, incComm.type);
    if (seenCommKeys.has(cKey)) continue;
    seenCommKeys.add(cKey);

    const matched = savedComms.find((s) => activityMatchKey(s.contact_person_name, s.communication_date, s.type) === cKey);
    if (matched) {
      const notReceived = incComm.type === 'Call' && incComm.call_status === 'Not received';
      const incWhat = effectiveCommWhat(incComm);
      const commPairs: Array<{ field: string; label: string; savedVal: unknown; incVal: unknown }> = [
        { field: 'what_discussed', label: 'What Discussed', savedVal: matched.what_discussed, incVal: incWhat },
        { field: 'outcome', label: 'Outcome', savedVal: matched.outcome, incVal: notReceived ? null : cleanText(incComm.outcome) },
        { field: 'call_status', label: 'Call Status', savedVal: matched.call_status, incVal: cleanText(incComm.call_status) },
        { field: 'not_received_reason', label: 'Not Received Reason', savedVal: matched.not_received_reason, incVal: cleanText(incComm.not_received_reason) },
        { field: 'call_duration_seconds', label: 'Call Duration (sec)', savedVal: matched.call_duration_seconds, incVal: incComm.call_duration_seconds },
      ];
      const cSet: Record<string, unknown> = {};
      const cPrev: Record<string, unknown> = {};
      for (const p of commPairs) {
        if (isBlank(p.incVal) || valuesEqual(p.savedVal, p.incVal)) continue;
        if (!shouldUseNew(p.savedVal, `comm:${matched.communication_id}:${p.field}`, 'communication_field')) continue;
        cSet[p.field] = p.incVal;
        cPrev[p.field] = p.savedVal ?? null;
        changes[`Communication (${matched.type} · ${matched.contact_person_name ?? ''} · ${formatIstDateTimeShort(matched.communication_date)}) ${p.label}`] = {
          from: p.savedVal ?? null,
          to: p.incVal,
        };
      }
      if (Object.keys(cSet).length > 0) {
        communicationUpdates.push({ communication_id: matched.communication_id, set: cSet, prev: cPrev });
      }
    } else {
      communicationsToAdd.push(incComm);
      changes[`Added Communication (${incComm.type} · ${incComm.contact_name} · ${formatIstDateTimeShort(incComm.at)})`] = {
        from: null,
        to: effectiveCommWhat(incComm) ?? incComm.type,
      };
    }
  }

  // Follow-ups
  const followUpUpdates: MergePlan['followUpUpdates'] = [];
  const followUpsToAdd: IncomingFollowUpEntry[] = [];
  const savedFollowUps = saved.follow_ups ?? [];
  const seenFuKeys = new Set<string>();
  for (const incFu of incoming.follow_ups ?? []) {
    const fKey = activityMatchKey(incFu.contact_name, incFu.follow_up_on, incFu.type);
    if (seenFuKeys.has(fKey)) continue;
    seenFuKeys.add(fKey);

    const matched = savedFollowUps.find((s) => activityMatchKey(s.contact_person_name, s.follow_up_on, s.type) === fKey);
    if (matched) {
      const fuPairs: Array<{ field: string; label: string; savedVal: unknown; incVal: unknown }> = [
        { field: 'purpose', label: 'Purpose', savedVal: matched.purpose, incVal: cleanText(incFu.purpose) },
        { field: 'status', label: 'Status', savedVal: matched.status, incVal: incFu.status },
        { field: 'done_on', label: 'Done On', savedVal: matched.done_on, incVal: incFu.done_on },
        { field: 'outcome', label: 'Outcome', savedVal: matched.outcome, incVal: cleanText(incFu.outcome) },
        { field: 'what_happened', label: 'What Happened', savedVal: matched.what_happened, incVal: cleanText(incFu.what_happened) },
        { field: 'reason', label: 'Reason', savedVal: matched.reason, incVal: cleanText(incFu.reason) },
      ];
      const fSet: Record<string, unknown> = {};
      const fPrev: Record<string, unknown> = {};
      for (const p of fuPairs) {
        if (isBlank(p.incVal) || valuesEqual(p.savedVal, p.incVal)) continue;
        if (!shouldUseNew(p.savedVal, `followup:${matched.follow_up_id}:${p.field}`, 'follow_up_field')) continue;
        fSet[p.field] = p.incVal;
        fPrev[p.field] = p.savedVal ?? null;
        changes[`Follow-up (${matched.type} · ${matched.contact_person_name ?? ''} · ${formatIstDateTimeShort(matched.follow_up_on)}) ${p.label}`] = {
          from: p.savedVal ?? null,
          to: p.incVal,
        };
      }
      if (Object.keys(fSet).length > 0) {
        followUpUpdates.push({ follow_up_id: matched.follow_up_id, set: fSet, prev: fPrev });
      }
    } else {
      followUpsToAdd.push(incFu);
      changes[`Added Follow-up (${incFu.type} · ${incFu.contact_name} · ${formatIstDateTimeShort(incFu.follow_up_on)})`] = {
        from: null,
        to: `${incFu.status}${incFu.purpose ? ` · ${incFu.purpose}` : ''}`,
      };
    }
  }

  return {
    companySet,
    companyPrev,
    contactUpdates,
    contactsToAdd,
    addressUpdates,
    addressesToAdd,
    communicationUpdates,
    communicationsToAdd,
    followUpUpdates,
    followUpsToAdd,
    changes,
  };
}

/**
 * Converts an IncomingCompanyData (from an earlier row in the same file) into a SavedCompanySnapshot
 * so computeCompanyDiff can detect whether a subsequent row is an exact duplicate or carries new data.
 */
export function incomingToSavedSnapshot(incoming: IncomingCompanyData): SavedCompanySnapshot {
  const fields: CompanyFields = {
    name: incoming.fields.name ?? '',
    no_of_branches: incoming.fields.no_of_branches ?? null,
    no_of_plants: incoming.fields.no_of_plants ?? null,
    full_address: incoming.fields.full_address ?? null,
    city: incoming.fields.city ?? null,
    state: incoming.fields.state ?? null,
    country: incoming.fields.country ?? null,
    pin: incoming.fields.pin ?? null,
    google_maps_url: incoming.fields.google_maps_url ?? null,
    is_gidc: incoming.fields.is_gidc ?? false,
    gidc_name: incoming.fields.gidc_name ?? null,
    gidc_area_phase: incoming.fields.gidc_area_phase ?? null,
    nature_of_business: incoming.fields.nature_of_business ?? null,
    industry: incoming.fields.industry ?? null,
    products_services: incoming.fields.products_services ?? null,
    estimated_employees: incoming.fields.estimated_employees ?? null,
    estimated_turnover: incoming.fields.estimated_turnover ?? null,
    year_established: incoming.fields.year_established ?? null,
    existing_major_clients: incoming.fields.existing_major_clients ?? null,
    website: incoming.fields.website ?? null,
    website_quality: incoming.fields.website_quality ?? null,
    developed_by: incoming.fields.developed_by ?? null,
    linkedin_url: incoming.fields.linkedin_url ?? null,
    instagram_url: incoming.fields.instagram_url ?? null,
    facebook_url: incoming.fields.facebook_url ?? null,
    youtube_url: incoming.fields.youtube_url ?? null,
    google_business_profile_url: incoming.fields.google_business_profile_url ?? null,
  };

  const contacts: SavedContactSnapshot[] = normalizeIncomingContacts(incoming).map((c, idx) => ({
    company_person_id: -(idx + 1),
    person_id: -(idx + 1),
    name: c.name ?? '',
    designation: c.designation,
    mobile: c.mobile,
    email: c.email,
    is_primary: idx === 0,
  }));

  const addresses: SavedAddressSnapshot[] = (incoming.extraAddresses ?? []).map((a, idx) => ({
    address_id: -(idx + 1),
    label: cleanText(a.label) ?? 'Additional Address',
    full_address: cleanText(a.full_address),
    city: cleanText(a.city),
    state: cleanText(a.state),
    country: cleanText(a.country),
    pin: cleanText(a.pin),
    google_maps_url: cleanText(a.google_maps_url),
  }));

  return { fields, contacts, addresses };
}

/**
 * Combines a subsequent row's IncomingCompanyData into the primary row's IncomingCompanyData
 * for the same company in the same file. Blank cells never erase earlier values.
 */
export function mergeIncomingData(target: IncomingCompanyData, addition: IncomingCompanyData): IncomingCompanyData {
  const fields: Partial<CompanyFields> = { ...target.fields };
  const explicitKeys = new Set<string>(target.explicitKeys ?? []);

  for (const { key } of COMPARED_FIELDS) {
    if (addition.explicitKeys && !addition.explicitKeys.has(key)) continue;
    const addVal = addition.fields[key];
    if (isBlank(addVal)) continue;

    if (!explicitKeys.has(key) || isBlank(fields[key])) {
      (fields as Record<string, unknown>)[key] = addVal;
      explicitKeys.add(key);
    }
  }

  const extraContacts: IncomingContactEntry[] = [...(target.extraContacts ?? [])];
  if (addition.contact) extraContacts.push(addition.contact);
  if (addition.extraContacts) extraContacts.push(...addition.extraContacts);

  const extraAddresses: IncomingAddressEntry[] = [...(target.extraAddresses ?? [])];
  const targetAddrKey = `${cleanText(fields.full_address)?.toLowerCase() ?? ''}|${cleanText(fields.city)?.toLowerCase() ?? ''}|${cleanText(fields.pin)?.toLowerCase() ?? ''}`;
  const addFull = cleanText(addition.fields.full_address);
  const addCity = cleanText(addition.fields.city);
  const addPin = cleanText(addition.fields.pin);
  if (addFull || addCity) {
    const addAddrKey = `${addFull?.toLowerCase() ?? ''}|${addCity?.toLowerCase() ?? ''}|${addPin?.toLowerCase() ?? ''}`;
    if (addAddrKey !== targetAddrKey) {
      extraAddresses.push({
        label: 'Additional Address',
        full_address: addFull,
        city: addCity,
        state: cleanText(addition.fields.state),
        country: cleanText(addition.fields.country),
        pin: addPin,
        google_maps_url: cleanText(addition.fields.google_maps_url),
      });
    }
  }
  if (addition.extraAddresses) extraAddresses.push(...addition.extraAddresses);

  return {
    fields,
    explicitKeys,
    contact: target.contact ?? addition.contact ?? null,
    extraContacts,
    extraAddresses,
  };
}
