import { ConflictSalesError, FieldError, FieldValidationError, ForbiddenSalesError, NotFoundSalesError } from '../../domain/errors/sales.errors';
import { channelProblem } from '../../domain/services/document-file.service';
import { MERGE_FIELDS, unknownFields } from '../../domain/services/email.service';
import {
  approvalFrom, approvalReason, cleanMessage, fillMessage, mediaKind, providerName, SAMPLE_VALUES, templateMediaProblem, templateTextProblem, toProviderText,
  WHATSAPP_LANGUAGES, WHATSAPP_TEMPLATE_CATEGORIES, WhatsAppTemplateCategory,
} from '../../domain/services/whatsapp.service';
import { SalesActor } from '../ports/sales-access-policy.port';
import type { SalesDocumentFilePort } from '../ports/sales-document.repository.port';
import type { EmailDocument, SalesEmailTemplateRepositoryPort } from '../ports/sales-email.port';
import type { SalesWhatsAppTemplateRepositoryPort, WhatsAppFile, WhatsAppServerPort, WhatsAppTemplateData, WhatsAppTemplateRow } from '../ports/sales-whatsapp.port';
import { canManageCampaigns } from './campaign-access';
import { WhatsAppAccountUseCases } from './whatsapp-account.use-cases';

export interface WhatsAppTemplateInput {
  name?: string;
  category?: string;
  language?: string;
  body?: string;
  document_id?: number | null;
  is_active?: boolean;
}

/** Why a document cannot be sent on WhatsApp, or null. */
export const whatsappDocumentProblem = (d: EmailDocument): string | null =>
  !d.is_active ? 'It is inactive.' : d.available_for === 'Email' ? 'It is only for email.' : channelProblem(d, 'WhatsApp');
export const whatsappDocument = (d: EmailDocument) => ({
  document_id: d.document_id, name: d.name, file_name: d.file_name, file_size: d.file_size, media_kind: mediaKind(d.file_type), problem: whatsappDocumentProblem(d),
});

export async function readWhatsAppFile(files: SalesDocumentFilePort, d: EmailDocument): Promise<WhatsAppFile> {
  const content = await files.read(d.file_url);
  if (!content) throw new FieldValidationError([{ field: 'document_id', message: `${d.name}: the file could not be read. Try again, or upload it again in the Document Catalogue.` }]);
  return { file_name: d.file_name, mime_type: d.mime_type, content };
}

/** WhatsApp Template Master: kept by the Admin and the campaign managers. Meta has to approve a template before it can be sent. */
export class WhatsAppTemplateUseCases {
  constructor(
    private readonly repo: SalesWhatsAppTemplateRepositoryPort,
    private readonly documents: SalesEmailTemplateRepositoryPort,
    private readonly files: SalesDocumentFilePort,
    private readonly account: WhatsAppAccountUseCases,
    private readonly server: WhatsAppServerPort,
  ) {}

  private mustManage(actor: SalesActor) {
    if (!canManageCampaigns(actor)) throw new ForbiddenSalesError('Only the Admin and campaign managers can manage WhatsApp templates.');
  }

  async masters(actor: SalesActor) {
    this.mustManage(actor);
    return {
      categories: WHATSAPP_TEMPLATE_CATEGORIES,
      languages: WHATSAPP_LANGUAGES,
      fields: MERGE_FIELDS.map(({ key, label, sample }) => ({ key, label, sample })),
      connected: (await this.account.sender()) !== null,
    };
  }

  async list(actor: SalesActor) {
    this.mustManage(actor);
    return { items: (await this.repo.list()).map(({ owner_emp_id: _o, ...t }) => t) };
  }

  async get(id: number, actor: SalesActor) {
    this.mustManage(actor);
    const { owner_emp_id: _o, ...t } = await this.must(id);
    const [document] = t.document_id ? await this.documents.documents([t.document_id]) : [];
    return { ...t, document: document ? whatsappDocument(document) : null, preview: fillMessage(t.body, SAMPLE_VALUES) };
  }

  async uses(id: number, actor: SalesActor) {
    this.mustManage(actor);
    await this.must(id);
    return { items: await this.repo.uses(id, actor.is_admin ? undefined : actor.emp_id) };
  }

  async create(input: WhatsAppTemplateInput, actor: SalesActor) {
    this.mustManage(actor);
    return this.get(await this.repo.create(await this.validate(input), actor.emp_id), actor);
  }

  async update(id: number, input: WhatsAppTemplateInput, actor: SalesActor) {
    this.mustManage(actor);
    const now = await this.must(id);
    // Switching off always works; everything else only while Meta does not hold the text
    if (Object.entries(input).every(([k, v]) => k === 'is_active' || v === undefined)) await this.repo.setActive(id, input.is_active ?? now.is_active, actor.emp_id);
    else if (!['Draft', 'Rejected'].includes(now.approval_status) || !(await this.repo.update(id, await this.validate(input, now), actor.emp_id))) {
      throw new ConflictSalesError('Meta is checking or has approved this text, so it cannot be changed. Make a copy and change that.', 'WHATSAPP_TEMPLATE_LOCKED');
    }
    return this.get(id, actor);
  }

  /** Sends the template to Meta for approval. The answer of Meta comes later, usually within a day. */
  async submit(id: number, actor: SalesActor) {
    this.mustManage(actor);
    const t = await this.must(id);
    if (!['Draft', 'Rejected'].includes(t.approval_status)) throw new ConflictSalesError('This template is already with Meta.', 'WHATSAPP_TEMPLATE_LOCKED');
    await this.validate({}, t); // the document may have changed since it was saved
    const keys = await this.account.keys();
    const [document] = t.document_id ? await this.documents.documents([t.document_id]) : [];
    const media = document && t.media_kind ? { kind: t.media_kind, file: await readWhatsAppFile(this.files, document) } : null;

    const name = providerName(t.name, Date.now());
    if (!(await this.repo.claim(id, name, actor.emp_id))) throw new ConflictSalesError('This template is already with Meta.', 'WHATSAPP_TEMPLATE_LOCKED');
    const { text, keys: fields } = toProviderText(t.body);
    let r: Awaited<ReturnType<WhatsAppServerPort['submitTemplate']>>;
    try {
      r = await this.server.submitTemplate(keys, { name, language: t.language, text, samples: fields.map((k) => fillMessage(`{{${k}}}`, SAMPLE_VALUES)), media });
    } catch (err) {
      await this.repo.setApproval(id, t.approval_status, t.approval_reason);
      throw err;
    }
    if ('problem' in r) {
      // The next try gets a new name, so a template that did arrive after all is not in the way
      await this.repo.setApproval(id, t.approval_status, r.problem.message);
      if (r.problem.kind === 'login') await this.account.refused(r.problem.message);
      throw new ConflictSalesError(r.problem.message, 'WHATSAPP_PROBLEM');
    }
    await this.repo.submitted(id, r.ok.id);
    // It is "Pending" already; writing that again could undo a decision that came in meanwhile
    if (approvalFrom(r.ok.status) !== 'Pending') await this.apply(id, r.ok.status, null);
    return this.get(id, actor);
  }

  /** Asks Meta for the state now, for example when an update was missed. */
  async refresh(id: number, actor: SalesActor) {
    this.mustManage(actor);
    const t = await this.must(id);
    if (!t.provider_id) throw new ConflictSalesError('This template was not sent to Meta yet.', 'WHATSAPP_TEMPLATE_NOT_SUBMITTED');
    const r = await this.server.templateStatus(await this.account.keys(), t.provider_id);
    if ('problem' in r) {
      if (r.problem.kind === 'login') await this.account.refused(r.problem.message);
      throw new ConflictSalesError(r.problem.message, 'WHATSAPP_PROBLEM');
    }
    await this.apply(id, r.ok.status, r.ok.reason);
    return this.get(id, actor);
  }

  private async apply(id: number, event: string, reason: string | null) {
    const status = approvalFrom(event);
    if (status) await this.repo.setApproval(id, status, approvalReason(event, reason));
  }

  private async must(id: number): Promise<WhatsAppTemplateRow> {
    const t = await this.repo.get(id);
    if (!t) throw new NotFoundSalesError('This template was not found.', 'WHATSAPP_TEMPLATE_NOT_FOUND');
    return t;
  }

  private async validate(i: WhatsAppTemplateInput, now?: WhatsAppTemplateRow): Promise<WhatsAppTemplateData> {
    const errors: FieldError[] = [];
    const d: WhatsAppTemplateData = {
      name: (i.name ?? now?.name ?? '').trim().replace(/\s+/g, ' '),
      category: (i.category ?? now?.category ?? '') as WhatsAppTemplateCategory,
      language: i.language ?? now?.language ?? 'en',
      body: cleanMessage(i.body ?? now?.body ?? ''),
      document_id: i.document_id === undefined ? (now?.document_id ?? null) : i.document_id,
      media_kind: null,
      is_active: i.is_active ?? now?.is_active ?? true,
    };
    if (!d.name) errors.push({ field: 'name', message: 'Please fill this field.' });
    else if (d.name.length > 150) errors.push({ field: 'name', message: 'Use at most 150 characters.' });
    else if (await this.repo.nameTaken(d.name, now?.template_id)) errors.push({ field: 'name', message: 'A template with this name exists. Use another name.' });
    if (!WHATSAPP_TEMPLATE_CATEGORIES.includes(d.category)) errors.push({ field: 'category', message: 'Choose a category from the list.' });
    if (!WHATSAPP_LANGUAGES.some((l) => l.code === d.language)) errors.push({ field: 'language', message: 'Choose a language from the list.' });
    const wrong = unknownFields(d.body);
    const problem = templateTextProblem(d.body) ?? (wrong.length > 0 ? `This field does not exist: ${wrong.map((w) => `{{${w}}}`).join(', ')}. Choose one with "Insert field".` : null);
    if (problem) errors.push({ field: 'body', message: problem });
    if (d.document_id !== null) {
      const [doc] = await this.documents.documents([d.document_id]);
      const bad = doc ? (whatsappDocumentProblem(doc) ?? templateMediaProblem(doc.file_name)) : 'The document was not found. Choose another one.';
      if (bad) errors.push({ field: 'document_id', message: doc ? `${doc.name}: ${bad}` : bad });
      else d.media_kind = mediaKind(doc.file_type);
    }
    if (errors.length > 0) throw new FieldValidationError(errors);
    return d;
  }
}
