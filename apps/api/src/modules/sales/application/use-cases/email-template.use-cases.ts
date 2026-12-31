import { FieldError, FieldValidationError, ForbiddenSalesError, NotFoundSalesError } from '../../domain/errors/sales.errors';
import { channelProblem } from '../../domain/services/document-file.service';
import {
  BODY_MAX, cleanEmailHtml, EMAIL_TEMPLATE_CATEGORIES, EmailTemplateCategory, fillFields, hasText, MERGE_FIELDS, MergeValues, SUBJECT_MAX, unknownFields,
} from '../../domain/services/email.service';
import { SalesActor } from '../ports/sales-access-policy.port';
import type { EmailDocument, EmailTemplateData, EmailTemplateRow, SalesEmailTemplateRepositoryPort } from '../ports/sales-email.port';
import { canManageCampaigns } from './campaign-access';

export interface EmailTemplateInput {
  name?: string;
  category?: string;
  subject?: string;
  body_html?: string;
  document_ids?: number[];
  is_active?: boolean;
}

const REQUIRED = 'Please fill this field.';
const SAMPLE = Object.fromEntries(MERGE_FIELDS.map((f) => [f.key, f.sample])) as MergeValues;
export const MAX_ATTACHMENTS = 10;

/** Why a document cannot be attached to an email, or null. */
export const attachProblem = (d: EmailDocument): string | null =>
  !d.is_active ? 'It is inactive.' : d.available_for === 'WhatsApp' ? 'It is only for WhatsApp.' : channelProblem(d, 'Email');
export const publicDocument = (d: EmailDocument) => ({ document_id: d.document_id, name: d.name, file_name: d.file_name, file_size: d.file_size, file_type: d.file_type, problem: attachProblem(d) });

/** Email Template Master: kept by the Admin and the campaign managers. */
export class EmailTemplateUseCases {
  constructor(private readonly repo: SalesEmailTemplateRepositoryPort) {}

  private mustManage(actor: SalesActor) {
    if (!canManageCampaigns(actor)) throw new ForbiddenSalesError('Only the Admin and campaign managers can manage email templates.');
  }

  masters(actor: SalesActor) {
    this.mustManage(actor);
    return { categories: EMAIL_TEMPLATE_CATEGORIES, fields: MERGE_FIELDS.map(({ key, label }) => ({ key, label })) };
  }

  async list(q: { q?: string; category?: string; is_active?: boolean }, actor: SalesActor) {
    this.mustManage(actor);
    return { items: (await this.repo.list(q)).map(({ body_html: _b, ...t }) => t) };
  }

  async get(id: number, actor: SalesActor) {
    this.mustManage(actor);
    const t = await this.must(id);
    return { ...t, documents: (await this.repo.documents(t.document_ids)).map(publicDocument) };
  }

  /** How the template looks with sample values. Nothing is saved. */
  preview(input: { subject?: string; body_html?: string }, actor: SalesActor) {
    this.mustManage(actor);
    return { subject: fillFields(input.subject ?? '', SAMPLE, false), body_html: fillFields(cleanEmailHtml((input.body_html ?? '').slice(0, BODY_MAX)), SAMPLE, true) };
  }

  async create(input: EmailTemplateInput, actor: SalesActor) {
    this.mustManage(actor);
    const id = await this.repo.create(await this.validate(input), actor.emp_id);
    return this.get(id, actor);
  }

  async update(id: number, input: EmailTemplateInput, actor: SalesActor) {
    this.mustManage(actor);
    const now = await this.must(id);
    // Switching off must work even when an attached document has gone inactive since
    const onlyStatus = Object.entries(input).every(([k, v]) => k === 'is_active' || v === undefined);
    await this.repo.update(id, onlyStatus ? { ...now, is_active: input.is_active ?? now.is_active } : await this.validate(input, now), actor.emp_id);
    return this.get(id, actor);
  }

  private async must(id: number): Promise<EmailTemplateRow> {
    const t = await this.repo.get(id);
    if (!t) throw new NotFoundSalesError('This template was not found.', 'EMAIL_TEMPLATE_NOT_FOUND');
    return t;
  }

  private async validate(i: EmailTemplateInput, now?: EmailTemplateRow): Promise<EmailTemplateData> {
    const errors: FieldError[] = [];
    const d: EmailTemplateData = {
      name: (i.name ?? now?.name ?? '').trim().replace(/\s+/g, ' '),
      category: (i.category ?? now?.category ?? '') as EmailTemplateCategory,
      subject: (i.subject ?? now?.subject ?? '').trim().replace(/\s+/g, ' '),
      body_html: cleanEmailHtml(i.body_html ?? now?.body_html ?? ''),
      document_ids: [...new Set(i.document_ids ?? now?.document_ids ?? [])],
      is_active: i.is_active ?? now?.is_active ?? true,
    };
    if (!d.name) errors.push({ field: 'name', message: REQUIRED });
    else if (d.name.length > 150) errors.push({ field: 'name', message: 'Use at most 150 characters.' });
    else if (await this.repo.nameTaken(d.name, now?.template_id)) errors.push({ field: 'name', message: 'A template with this name exists. Use another name.' });
    if (!EMAIL_TEMPLATE_CATEGORIES.includes(d.category)) errors.push({ field: 'category', message: 'Choose a category from the list.' });
    errors.push(...contentErrors(d.subject, d.body_html));
    for (const [field, text] of [['subject', d.subject], ['body_html', d.body_html]]) {
      const wrong = unknownFields(text);
      if (wrong.length > 0) errors.push({ field, message: `This field does not exist: ${wrong.map((w) => `{{${w}}}`).join(', ')}. Choose one with "Insert field".` });
    }
    const docs = await this.repo.documents(d.document_ids);
    errors.push(...documentErrors(d.document_ids, docs));
    if (errors.length > 0) throw new FieldValidationError(errors);
    return d;
  }
}

export function contentErrors(subject: string, body: string): FieldError[] {
  const errors: FieldError[] = [];
  if (!subject) errors.push({ field: 'subject', message: REQUIRED });
  else if (subject.length > SUBJECT_MAX) errors.push({ field: 'subject', message: `Use at most ${SUBJECT_MAX} characters.` });
  if (!hasText(body)) errors.push({ field: 'body_html', message: REQUIRED });
  else if (body.length > BODY_MAX) errors.push({ field: 'body_html', message: 'This text is too long for an email.' });
  return errors;
}

export function documentErrors(ids: number[], docs: EmailDocument[]): FieldError[] {
  const field = 'document_ids';
  if (ids.length > MAX_ATTACHMENTS) return [{ field, message: `Attach at most ${MAX_ATTACHMENTS} documents.` }];
  if (docs.length !== ids.length) return [{ field, message: 'A document was not found. Remove it and choose again.' }];
  const wrong = docs.map((d) => ({ d, p: attachProblem(d) })).find((x) => x.p);
  if (wrong) return [{ field, message: `${wrong.d.name}: ${wrong.p}` }];
  const problem = channelProblem({ file_name: 'attachments.pdf', file_size: docs.reduce((n, d) => n + d.file_size, 0) }, 'Email');
  return problem ? [{ field, message: `All attachments together: ${problem}` }] : [];
}

