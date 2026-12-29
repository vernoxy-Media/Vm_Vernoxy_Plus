import { Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { ImportLookups } from '../../application/ports/sales-import.repository.port';
import { SalesImportTemplatePort } from '../../application/ports/sales-import-template.port';
import { IMPORT_FIELDS, IMPORT_MAX_ROWS } from '../../domain/entities/import-fields';
import { WEBSITE_QUALITIES } from '../../domain/entities/sales-company';
import { CALL_STATUSES, CONVERSATION_TYPES, OUTCOMES } from '../../domain/services/activity-validator.service';

const INSTRUCTIONS: Array<[string, string]> = [
  ['How to fill this template', ''],
  ['Step 1 - Download & Fill', 'Keep Row 1 headers as they are. Columns marked with * (and highlighted in light red) are MANDATORY. Hover any column header to see its exact rule.'],
  ['Companies sheet', 'One row per company. Company Name * is mandatory. All other columns are optional unless a condition below applies.'],
  ['Company Key', 'Optional short ID (e.g. CMP001). Mandatory ONLY if you add rows for that company in the Contacts or Addresses sheets.'],
  ['Is GIDC / GIDC Name / Area', 'Is GIDC accepts Yes or No. If Is GIDC = Yes, then GIDC Name and GIDC Area/Phase become MANDATORY (pick from dropdown).'],
  ['Contact Person / Mobile / Email', 'Several contacts: separate the names, numbers and emails with a comma, in the same order (Rahul, Priya with 9825011101, 9825011102). A number without a name is saved as Unknown 1, Unknown 2. For a gap leave it empty between two commas (Rahul, , Priya). Mobile must be 10 digits. You see every pair before importing. Or add one row for each person in Contacts.'],
  ['PIN & Links', 'PIN must be 6 digits when Country is India (defaults to India). Website, Google Maps, LinkedIn, Instagram, Facebook, YouTube, GBP must be valid URLs.'],
  ['Lead fields (optional)', 'To also open a New lead, fill Lead Source, Lead By, and Service Fit TOGETHER. Service Fit allows multiple comma-separated values from Lists.'],
  ['Contacts sheet', 'Optional. Company Key * and Contact Name * are mandatory per row; at least Mobile (10 digits) or Email is required.'],
  ['Addresses sheet', 'Optional. Company Key * and Address Type * are mandatory per row; at least Full Address or City is required.'],
  ['Communications sheet', 'Optional. Log past Calls, Emails, Meetings, Visits or WhatsApp messages. Company Key *, Contact Name * (must match Contact Person in Companies or a row in Contacts), Date * (DD/MM/YYYY), Time * (HH:mm), and Type * are mandatory.'],
  ['Follow-ups sheet', 'Optional. Schedule or log Follow-ups. Company Key *, Contact Name * (must match Contact Person in Companies or a row in Contacts), Follow-up Date * (DD/MM/YYYY), Follow-up Time * (HH:mm), Type *, Assigned To *, and Status * (Pending/Completed/Cancelled) are mandatory.'],
  ['Date Added, Status', 'System-managed: any value entered here is ignored on import.'],
  ['Brochure', 'Cannot be imported via Excel. Upload it from the company page.'],
  ['Limits', `Up to ${IMPORT_MAX_ROWS} company rows and 5 MB per file.`],
];

const COLUMN_NOTES: Record<string, string> = {
  company_key: 'Optional (Mandatory if linking Contacts or Addresses rows). Example: CMP001.',
  name: 'MANDATORY. Company name (must be unique per City).',
  no_of_branches: 'Optional. Whole number (0 or more).',
  no_of_plants: 'Optional. Whole number (0 or more).',
  full_address: 'Optional. Street / plot address.',
  city: 'Optional. Free text.',
  state: 'Optional. Free text.',
  country: 'Optional. Defaults to India if blank.',
  pin: 'Optional. 6 digits required when Country is India.',
  google_maps_url: 'Optional. Valid URL (e.g. https://maps.google.com/...).',
  is_gidc: 'Optional. Choose Yes or No.',
  gidc_name: 'Conditional: MANDATORY if Is GIDC = Yes. Select from Lists dropdown.',
  gidc_area_phase: 'Conditional: MANDATORY if Is GIDC = Yes. Select from Lists dropdown.',
  contact_name: 'Optional. For several contacts, separate the names with a comma in the same order as the numbers (e.g. Rahul, Priya). A number without a name is saved as Unknown 1, Unknown 2.',
  designation: 'Optional. Select from Lists dropdown. For several contacts, one on each line in the same order.',
  mobile: 'Optional. 10-digit mobile number. For multiple numbers, separate with a comma (e.g. 9825011101, 9825011102) or use Contacts sheet.',
  email: 'Optional. Valid email address. For several contacts, separate with a comma in the same order as the names.',
  nature_of_business: 'Optional. Select from Lists dropdown.',
  industry: 'Optional (defaults to Unclassified). Select from Lists dropdown.',
  products_services: 'Optional. Free text.',
  estimated_employees: 'Optional. Whole number (0 or more).',
  estimated_turnover: 'Optional. Number (0 or more).',
  year_established: 'Optional. 4-digit year (1900 to current year).',
  existing_major_clients: 'Optional. Free text.',
  website: 'Optional. Valid URL.',
  website_quality: 'Optional. Select from Lists dropdown (defaults to No Website if Website is blank).',
  developed_by: 'Optional. Free text.',
  linkedin_url: 'Optional. Valid URL.',
  instagram_url: 'Optional. Valid URL.',
  facebook_url: 'Optional. Valid URL.',
  youtube_url: 'Optional. Valid URL.',
  google_business_profile_url: 'Optional. Valid URL.',
  lead_source: 'Conditional: Fill Lead Source + Lead By + Service Fit together to also create a Lead. Select from Lists.',
  lead_by: 'Conditional: Fill with Lead Source & Service Fit to create a Lead. Active Sales user/Admin name or email.',
  date_added: 'System-set (ignored on import).',
  service_fit: 'Conditional: Fill with Lead Source & Lead By to create a Lead. Multiple values allowed, comma-separated (see Lists).',
  status: 'System-set (ignored on import).',
};

const ADDRESS_TYPES = [
  'Branch Office',
  'Plant / Factory',
  'Warehouse',
  'Registered Office',
  'Corporate Office',
  'Billing Address',
  'Shipping Address',
  'Site Office',
] as const;

/** The list columns of the Lists sheet, and the Companies column each one feeds. */
const LISTS: Array<{ title: string; key: string; values: (l: ImportLookups) => string[] }> = [
  { title: 'Industry', key: 'industry', values: (l) => [...l.industries.values()].map((i) => i.name).sort() },
  { title: 'Nature of Business', key: 'nature_of_business', values: (l) => [...l.nature_of_business.values()].sort() },
  { title: 'Designation', key: 'designation', values: (l) => [...l.designation.values()].sort() },
  { title: 'GIDC Name', key: 'gidc_name', values: (l) => [...l.gidc_names.values()].sort() },
  { title: 'GIDC Area/Phase', key: 'gidc_area_phase', values: (l) => [...l.gidc_areas.values()].sort() },
  { title: 'Lead Source', key: 'lead_source', values: (l) => [...l.lead_sources.values()].map((s) => s.label).sort() },
  { title: 'Lead By', key: 'lead_by', values: (l) => l.users.map((u) => u.name).sort() },
  { title: 'Service Fit', key: 'service_fit', values: (l) => [...l.service_fits.values()].sort() },
  { title: 'Website Quality', key: 'website_quality', values: () => [...WEBSITE_QUALITIES] },
  { title: 'Is GIDC', key: 'is_gidc', values: () => ['Yes', 'No'] },
];
/** Service Fit takes several values, so it is listed but not forced as a dropdown. */
const NO_DROPDOWN = new Set(['service_fit']);

@Injectable()
export class ExcelJsSalesImportTemplateAdapter implements SalesImportTemplatePort {
  async build(format: 'xlsx' | 'csv', lookups: ImportLookups): Promise<Buffer> {
    if (format === 'csv') {
      return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(IMPORT_FIELDS.map((f) => f.header).join(',') + '\r\n', 'utf8')]);
    }
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Vernoxy Pulse';
    wb.created = new Date();

    const ws = wb.addWorksheet('Companies');
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    const companyColumns = [
      { key: 'company_key', header: 'Company Key', required: false },
      ...IMPORT_FIELDS.map((f) => ({ key: f.key, header: f.required ? `${f.header} *` : f.header, required: f.required === true })),
    ];
    companyColumns.forEach((f, i) => {
      const col = ws.getColumn(i + 1);
      col.header = f.header;
      col.width = Math.max(f.header.length + 4, 18);
      if (f.key === 'mobile' || f.key === 'pin') col.numFmt = '@';
    });
    const head = ws.getRow(1);
    head.font = { bold: true };
    head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    companyColumns.forEach((f, i) => {
      const cell = head.getCell(i + 1);
      if (f.required) {
        cell.font = { bold: true, color: { argb: 'FF9F1239' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE4E6' } };
      }
    });

    // Contacts sheet for multiple contacts / multiple numbers per company
    const wsContacts = wb.addWorksheet('Contacts');
    wsContacts.views = [{ state: 'frozen', ySplit: 1 }];
    const contactCols = [
      { key: 'company_key', header: 'Company Key *', width: 18, required: true, note: 'MANDATORY. Must match a Company Key on the Companies sheet.' },
      { key: 'contact_name', header: 'Contact Name *', width: 24, required: true, note: 'MANDATORY. Contact person full name (unique per company).' },
      { key: 'designation', header: 'Designation', width: 22, required: false, note: 'Optional. Select from Lists dropdown.' },
      { key: 'mobile', header: 'Mobile', width: 18, required: false, note: 'Conditional: 10-digit mobile (either Mobile or Email is required).' },
      { key: 'email', header: 'Email', width: 26, required: false, note: 'Conditional: Valid email (either Mobile or Email is required).' },
      { key: 'is_primary', header: 'Is Primary', width: 14, required: false, note: 'Optional. Yes or No (only one primary contact per company).' },
    ];
    contactCols.forEach((c, i) => {
      const col = wsContacts.getColumn(i + 1);
      col.header = c.header;
      col.width = c.width;
      if (c.key === 'mobile') col.numFmt = '@';
    });
    const contHead = wsContacts.getRow(1);
    contHead.font = { bold: true };
    contHead.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    contactCols.forEach((c, i) => {
      const cell = contHead.getCell(i + 1);
      if (c.required) {
        cell.font = { bold: true, color: { argb: 'FF9F1239' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE4E6' } };
      }
    });

    // Addresses sheet for multiple branch / plant / warehouse addresses per company
    const wsAddresses = wb.addWorksheet('Addresses');
    wsAddresses.views = [{ state: 'frozen', ySplit: 1 }];
    const addressCols = [
      { key: 'company_key', header: 'Company Key *', width: 18, required: true, note: 'MANDATORY. Must match a Company Key on the Companies sheet.' },
      { key: 'label', header: 'Address Type *', width: 22, required: true, note: 'MANDATORY. Choose e.g. Branch Office, Plant / Factory, Warehouse (max 60 chars).' },
      { key: 'full_address', header: 'Full Address', width: 34, required: false, note: 'Conditional: Enter Full Address or at least City.' },
      { key: 'city', header: 'City', width: 18, required: false, note: 'Conditional: Enter City or Full Address.' },
      { key: 'state', header: 'State', width: 18, required: false, note: 'Optional. Free text.' },
      { key: 'country', header: 'Country', width: 16, required: false, note: 'Optional. Defaults to India.' },
      { key: 'pin', header: 'PIN', width: 14, required: false, note: 'Optional. 6 digits required when Country is India.' },
      { key: 'google_maps_url', header: 'Google Maps', width: 28, required: false, note: 'Optional. Valid URL.' },
    ];
    addressCols.forEach((c, i) => {
      const col = wsAddresses.getColumn(i + 1);
      col.header = c.header;
      col.width = c.width;
      if (c.key === 'pin') col.numFmt = '@';
    });
    const addrHead = wsAddresses.getRow(1);
    addrHead.font = { bold: true };
    addrHead.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    addressCols.forEach((c, i) => {
      const cell = addrHead.getCell(i + 1);
      if (c.required) {
        cell.font = { bold: true, color: { argb: 'FF9F1239' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE4E6' } };
      }
    });

    // Communications sheet (Calls, Emails, Meetings, Visits, WhatsApp)
    const wsInteractions = wb.addWorksheet('Communications');
    wsInteractions.views = [{ state: 'frozen', ySplit: 1 }];
    const interactionCols = [
      { key: 'company_key', header: 'Company Key *', width: 18, required: true },
      { key: 'contact_name', header: 'Contact Name *', width: 22, required: true },
      { key: 'date', header: 'Date *', width: 14, required: true },
      { key: 'time', header: 'Time *', width: 12, required: true },
      { key: 'type', header: 'Type *', width: 16, required: true },
      { key: 'what_discussed', header: 'What Discussed', width: 34, required: false },
      { key: 'outcome', header: 'Outcome', width: 22, required: false },
      { key: 'call_status', header: 'Call Status', width: 16, required: false },
      { key: 'not_received_reason', header: 'Not Received Reason', width: 24, required: false },
      { key: 'call_duration', header: 'Call Duration (min)', width: 18, required: false },
      { key: 'done_by', header: 'Done By', width: 20, required: false },
    ];
    interactionCols.forEach((c, i) => {
      const col = wsInteractions.getColumn(i + 1);
      col.header = c.header;
      col.width = c.width;
      if (c.key === 'date' || c.key === 'time') col.numFmt = '@';
    });
    const intHead = wsInteractions.getRow(1);
    intHead.font = { bold: true };
    intHead.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    interactionCols.forEach((c, i) => {
      const cell = intHead.getCell(i + 1);
      if (c.required) {
        cell.font = { bold: true, color: { argb: 'FF9F1239' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE4E6' } };
      }
    });

    // Follow-ups sheet
    const wsFollowUps = wb.addWorksheet('Follow-ups');
    wsFollowUps.views = [{ state: 'frozen', ySplit: 1 }];
    const followUpCols = [
      { key: 'company_key', header: 'Company Key *', width: 18, required: true },
      { key: 'contact_name', header: 'Contact Name *', width: 22, required: true },
      { key: 'follow_up_date', header: 'Follow-up Date *', width: 18, required: true },
      { key: 'follow_up_time', header: 'Follow-up Time *', width: 18, required: true },
      { key: 'type', header: 'Type *', width: 16, required: true },
      { key: 'purpose', header: 'Purpose', width: 28, required: false },
      { key: 'assigned_to', header: 'Assigned To *', width: 22, required: true },
      { key: 'status', header: 'Status *', width: 16, required: true },
      { key: 'done_on_date', header: 'Done On Date', width: 16, required: false },
      { key: 'done_time', header: 'Done Time', width: 14, required: false },
      { key: 'outcome', header: 'Outcome', width: 22, required: false },
      { key: 'completion_note', header: 'Completion Note', width: 30, required: false },
      { key: 'cancel_reason', header: 'Cancel Reason', width: 26, required: false },
    ];
    followUpCols.forEach((c, i) => {
      const col = wsFollowUps.getColumn(i + 1);
      col.header = c.header;
      col.width = c.width;
      if (c.key.includes('date') || c.key.includes('time')) col.numFmt = '@';
    });
    const fuHead = wsFollowUps.getRow(1);
    fuHead.font = { bold: true };
    fuHead.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    followUpCols.forEach((c, i) => {
      const cell = fuHead.getCell(i + 1);
      if (c.required) {
        cell.font = { bold: true, color: { argb: 'FF9F1239' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE4E6' } };
      }
    });

    const lists = wb.addWorksheet('Lists');
    const allLists: Array<{ title: string; key: string; values: (l: ImportLookups) => string[] }> = [
      ...LISTS,
      { title: 'Address Type', key: 'address_type', values: () => [...ADDRESS_TYPES] },
      { title: 'Communication Type', key: 'comm_type', values: () => [...CONVERSATION_TYPES] },
      { title: 'Call Outcome', key: 'comm_outcome', values: () => [...OUTCOMES] },
      { title: 'Call Status', key: 'call_status', values: () => [...CALL_STATUSES] },
      { title: 'Follow-up Status', key: 'follow_up_status', values: () => ['Pending', 'Completed', 'Cancelled'] },
    ];
    const listRanges = new Map<string, string>();
    allLists.forEach((l, i) => {
      const values = l.values(lookups);
      lists.getCell(1, i + 1).value = l.title;
      lists.getCell(1, i + 1).font = { bold: true };
      lists.getColumn(i + 1).width = Math.max(l.title.length + 4, 22);
      values.forEach((v, r) => (lists.getCell(r + 2, i + 1).value = v));
      if (values.length === 0) return;
      const listLetter = lists.getColumn(i + 1).letter;
      const range = `Lists!$${listLetter}$2:$${listLetter}$${values.length + 1}`;
      listRanges.set(l.key, range);
      const target = companyColumns.findIndex((f) => f.key === l.key);
      if (target < 0 || NO_DROPDOWN.has(l.key)) return;
      const letter = ws.getColumn(target + 1).letter;
      for (let r = 2; r <= IMPORT_MAX_ROWS + 1; r++) {
        ws.getCell(`${letter}${r}`).dataValidation = { type: 'list', allowBlank: true, showErrorMessage: false, formulae: [range] };
      }
    });

    const designationRange = listRanges.get('designation');
    const yesNoRange = listRanges.get('is_gidc');
    const addressTypeRange = listRanges.get('address_type');
    const commTypeRange = listRanges.get('comm_type');
    const commOutcomeRange = listRanges.get('comm_outcome');
    const callStatusRange = listRanges.get('call_status');
    const leadByRange = listRanges.get('lead_by');
    const followUpStatusRange = listRanges.get('follow_up_status');
    for (let r = 2; r <= IMPORT_MAX_ROWS + 1; r++) {
      if (designationRange) wsContacts.getCell(`C${r}`).dataValidation = { type: 'list', allowBlank: true, showErrorMessage: false, formulae: [designationRange] };
      if (yesNoRange) wsContacts.getCell(`F${r}`).dataValidation = { type: 'list', allowBlank: true, showErrorMessage: false, formulae: [yesNoRange] };
      if (addressTypeRange) wsAddresses.getCell(`B${r}`).dataValidation = { type: 'list', allowBlank: true, showErrorMessage: false, formulae: [addressTypeRange] };
      if (commTypeRange) wsInteractions.getCell(`E${r}`).dataValidation = { type: 'list', allowBlank: true, showErrorMessage: false, formulae: [commTypeRange] };
      if (commOutcomeRange) wsInteractions.getCell(`G${r}`).dataValidation = { type: 'list', allowBlank: true, showErrorMessage: false, formulae: [commOutcomeRange] };
      if (callStatusRange) wsInteractions.getCell(`H${r}`).dataValidation = { type: 'list', allowBlank: true, showErrorMessage: false, formulae: [callStatusRange] };
      if (leadByRange) wsInteractions.getCell(`K${r}`).dataValidation = { type: 'list', allowBlank: true, showErrorMessage: false, formulae: [leadByRange] };
      if (commTypeRange) wsFollowUps.getCell(`E${r}`).dataValidation = { type: 'list', allowBlank: true, showErrorMessage: false, formulae: [commTypeRange] };
      if (leadByRange) wsFollowUps.getCell(`G${r}`).dataValidation = { type: 'list', allowBlank: true, showErrorMessage: false, formulae: [leadByRange] };
      if (followUpStatusRange) wsFollowUps.getCell(`H${r}`).dataValidation = { type: 'list', allowBlank: true, showErrorMessage: false, formulae: [followUpStatusRange] };
      if (commOutcomeRange) wsFollowUps.getCell(`K${r}`).dataValidation = { type: 'list', allowBlank: true, showErrorMessage: false, formulae: [commOutcomeRange] };
    }

    const ins = wb.addWorksheet('Instructions');
    INSTRUCTIONS.forEach((r) => ins.addRow(r));
    ins.addRow(['', '']);
    ins.addRow(['Column-by-Column Rules (Companies Sheet)', '']);
    companyColumns.forEach((f) => {
      if (COLUMN_NOTES[f.key]) ins.addRow([f.header, COLUMN_NOTES[f.key]]);
    });
    ins.getColumn(1).width = 30;
    ins.getColumn(2).width = 100;
    ins.getRow(1).font = { bold: true, size: 14 };

    return Buffer.from(await wb.xlsx.writeBuffer());
  }
}
