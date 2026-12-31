import { ConflictSalesError, FieldError, FieldValidationError, NotFoundSalesError } from '../../domain/errors/sales.errors';
import { fieldsIn, labelOf, MergeValues } from '../../domain/services/email.service';
import {
  CAPTION_MAX, cleanMessage, cleanValue, fillMessage, mediaKind, MESSAGE_MAX, OPTED_OUT_CODE, PAUSED_CODES, templateMediaProblem, TEMPLATE_TEXT_MAX, toProviderText, whatsappNumber, windowUntil,
} from '../../domain/services/whatsapp.service';
import { SalesActor } from '../ports/sales-access-policy.port';
import type { SalesCampaignRepositoryPort } from '../ports/sales-campaign.repository.port';
import type { SalesCampaignWorkRepositoryPort } from '../ports/sales-campaign-work.repository.port';
import type { SalesDocumentFilePort } from '../ports/sales-document.repository.port';
import type { SalesEmailTemplateRepositoryPort, SalesMailboxRepositoryPort } from '../ports/sales-email.port';
import type { Answer, OutgoingWhatsApp, SalesWhatsAppRepositoryPort, SalesWhatsAppTemplateRepositoryPort, WhatsAppFile, WhatsAppKeys, WhatsAppProblem, WhatsAppServerPort } from '../ports/sales-whatsapp.port';
import { openCampaignCompany, requireActiveCampaign } from './campaign-access';
import { WhatsAppAccountUseCases } from './whatsapp-account.use-cases';
import { readWhatsAppFile, whatsappDocument, whatsappDocumentProblem } from './whatsapp-template.use-cases';

export interface SendWhatsAppInput {
  request_key: string;
  contact_id?: number | null;
  to: string;
  template_id?: number | null;
  /** The value of every field in the template. */
  values?: Record<string, unknown>;
  /** Only without a template. */
  text?: string;
  document_id?: number | null;
}

/** WhatsApp messages from a campaign, sent from the one business number of the company. */
export class CampaignWhatsAppUseCases {
  constructor(
    private readonly campaigns: SalesCampaignRepositoryPort,
    private readonly work: SalesCampaignWorkRepositoryPort,
    private readonly messages: SalesWhatsAppRepositoryPort,
    private readonly templates: SalesWhatsAppTemplateRepositoryPort,
    private readonly documents: SalesEmailTemplateRepositoryPort,
    private readonly people: SalesMailboxRepositoryPort,
    private readonly files: SalesDocumentFilePort,
    private readonly account: WhatsAppAccountUseCases,
    private readonly server: WhatsAppServerPort,
  ) {}

  /** What the form needs: the contacts, the approved templates, and the chosen template with the real values. */
  async compose(campaignId: number, campaignCompanyId: number, q: { template_id?: number; contact_id?: number; to?: string }, actor: SalesActor) {
    const ctx = await openCampaignCompany(this.campaigns, campaignId, campaignCompanyId, actor);
    const [row, profile, contacts, from, me, templates] = await Promise.all([
      this.campaigns.getCampaignCompanyRow(campaignId, campaignCompanyId),
      this.work.companyProfile(ctx.company_id),
      this.work.companyContacts(ctx.company_id),
      this.account.sender(),
      this.people.employee(actor.emp_id),
      this.templates.list({ usable: true }),
    ]);
    const contact = q.contact_id ? contacts.find((c) => c.person_id === q.contact_id) : q.to === undefined ? (contacts.find((c) => whatsappNumber(c.mobile)) ?? contacts[0]) : undefined;
    if (q.contact_id && !contact) throw new FieldValidationError([{ field: 'contact_id', message: 'Choose a contact who works at this company.' }]);
    const template = q.template_id ? templates.find((t) => t.template_id === q.template_id) : undefined;
    if (q.template_id && !template) throw new NotFoundSalesError('This template is no longer available.', 'WHATSAPP_TEMPLATE_NOT_FOUND');

    const to = q.to ?? contact?.mobile ?? (q.contact_id ? null : row?.mobile) ?? '';
    const phone = whatsappNumber(to);
    const [person, replies, [document]] = await Promise.all([
      phone ? this.messages.person({ phone }) : { last_reply_at: null, opted_out_at: null },
      phone ? this.messages.lastReplies({ phone }, 3) : [],
      template?.document_id ? this.documents.documents([template.document_id]) : [],
    ]);
    const values: MergeValues = {
      CompanyName: ctx.company_name,
      ContactPersonName: contact?.name ?? ctx.contact_person,
      ContactPersonDesignation: contact?.designation ?? null,
      CompanyPhoneNumber: row?.mobile ?? contact?.mobile ?? null,
      CompanyWebsite: profile.website,
      EmployeeName: me.name,
      EmployeeEmail: me.email,
    };
    const attached = document ? whatsappDocument(document) : null;
    return {
      /** The number of the company, or null when WhatsApp is not connected. */
      from,
      company_mobile: row?.mobile ?? null,
      contacts: contacts.map(({ person_id, name, designation, mobile }) => ({ person_id, name, designation, mobile })),
      templates: templates.map(({ template_id, name, category, language }) => ({ template_id, name, category, language })),
      draft: {
        contact_id: contact?.person_id ?? null,
        to,
        /** Until then any text can be sent, because the customer wrote. */
        window_until: windowUntil(person.last_reply_at),
        opted_out: person.opted_out_at !== null,
        replies,
        template: template
          ? {
              template_id: template.template_id,
              body: template.body,
              media_kind: template.media_kind,
              fields: fieldsIn(template.body).map((key) => ({ key, label: labelOf(key), value: cleanValue(values[key as keyof MergeValues]) })),
              document: attached && attached.problem === null ? attached : null,
              /** The document of the template cannot be sent any more: another one of the same kind is needed. */
              left_out: attached && attached.problem !== null ? attached.name : null,
            }
          : null,
      },
    };
  }

  /** Sends one message. A refusal of WhatsApp is a result ("Failed"), not an error of this request. Later updates come through the webhook. */
  async send(campaignId: number, campaignCompanyId: number, input: SendWhatsAppInput, actor: SalesActor) {
    const ctx = await openCampaignCompany(this.campaigns, campaignId, campaignCompanyId, actor);
    const before = await this.repeated(campaignCompanyId, input.request_key, actor);
    if (before) return before;
    requireActiveCampaign(ctx, 'WhatsApp messages cannot be sent');

    const errors: FieldError[] = [];
    const to = whatsappNumber(input.to);
    if (!to) errors.push({ field: 'to', message: input.to.trim() ? 'Enter one full mobile number. Outside India start with + and the country code.' : 'Please fill this field.' });
    const [contacts, template, [document], person] = await Promise.all([
      input.contact_id ? this.work.companyContacts(ctx.company_id) : [],
      input.template_id ? this.templates.get(input.template_id) : null,
      input.document_id ? this.documents.documents([input.document_id]) : [],
      to ? this.messages.person({ phone: to }) : { last_reply_at: null, opted_out_at: null },
    ]);
    const contact = contacts.find((c) => c.person_id === input.contact_id);
    if (input.contact_id && !contact) errors.push({ field: 'contact_id', message: 'Choose a contact who works at this company.' });
    if (input.document_id && !document) errors.push({ field: 'document_id', message: 'The document was not found. Choose another one.' });
    const fileProblem = document ? whatsappDocumentProblem(document) : null;
    if (fileProblem) errors.push({ field: 'document_id', message: `${document.name}: ${fileProblem}` });

    let body = '';
    let values: string[] = [];
    if (input.template_id) {
      if (!template?.is_active || template.approval_status !== 'Approved' || !template.provider_name) errors.push({ field: 'template_id', message: 'This template is no longer available. Choose another one.' });
      else {
        const given = Object.fromEntries(fieldsIn(template.body).map((k) => [k, cleanValue(typeof input.values?.[k] === 'string' ? (input.values[k] as string) : '')]));
        for (const [k, v] of Object.entries(given)) if (!v) errors.push({ field: `values.${k}`, message: 'Please fill this field.' });
        // In one pass, so a value that looks like a field stays text
        body = fillMessage(template.body, given);
        values = toProviderText(template.body).keys.map((k) => given[k]);
        if (body.length > TEMPLATE_TEXT_MAX) errors.push({ field: 'template_id', message: `The message is ${body.length} characters long; WhatsApp allows ${TEMPLATE_TEXT_MAX}. Shorten the values.` });
        if (!template.media_kind && document) errors.push({ field: 'document_id', message: 'This template has no place for a file. Choose another template, or remove the file.' });
        if (template.media_kind && !input.document_id) errors.push({ field: 'document_id', message: `This template needs ${KIND[template.media_kind]}.` });
        else if (template.media_kind && document && !fileProblem) {
          if (mediaKind(document.file_type) !== template.media_kind) errors.push({ field: 'document_id', message: `This template needs ${KIND[template.media_kind]}.` });
          else if (templateMediaProblem(document.file_name)) errors.push({ field: 'document_id', message: templateMediaProblem(document.file_name)! });
        }
      }
    } else {
      body = cleanMessage(input.text ?? '');
      const max = document ? CAPTION_MAX : MESSAGE_MAX;
      if (to && !windowUntil(person.last_reply_at)) {
        errors.push({ field: 'template_id', message: 'This person has not written to you in the last 24 hours, so WhatsApp accepts only an approved template. Choose one.' });
      } else if (!body && !input.document_id) errors.push({ field: 'text', message: 'Write a message or add a file.' });
      if (body.length > max) errors.push({ field: 'text', message: `Use at most ${max} characters${document ? ' with a file' : ''}.` });
    }
    if (errors.length > 0) throw new FieldValidationError(errors);
    if (person.opted_out_at) throw new ConflictSalesError('This person asked not to get WhatsApp messages from your company. They can write START to allow them again.', 'WHATSAPP_OPTED_OUT');

    const keys = await this.account.keys();
    const file = document ? await readWhatsAppFile(this.files, document) : null;
    const id = await this.messages.create({
      campaign_id: campaignId,
      campaign_company_id: campaignCompanyId,
      company_id: ctx.company_id,
      contact_id: contact?.person_id ?? null,
      contact_name: contact?.name ?? null,
      to_phone: to!,
      body,
      template_id: template?.template_id ?? null,
      template_name: template?.name ?? null,
      document_id: document?.document_id ?? null,
      version_id: document?.version_id ?? null,
      request_key: input.request_key,
      sent_by: actor.emp_id,
    });
    if (id === null) return (await this.repeated(campaignCompanyId, input.request_key, actor))!;

    const what = template ? { template: { name: template.provider_name!, language: template.language, values } } : { text: body };
    const own = { message_id: id, request_key: input.request_key };
    const r = await this.deliver(keys, file && { file, kind: mediaKind(document.file_type) }, { to: to!, reference: `${id}:${input.request_key}`, ...what });
    if ('ok' in r) {
      await this.messages.applyStatus({ ...own, provider_message_id: r.ok.id, status: 'Sent', at: new Date() });
      await this.messages.remember({ phone: to! });
    } else if (r.problem.kind === 'unknown') await this.messages.note(id, `${r.problem.message} The status appears here when WhatsApp reports it, so do not send it again right away.`);
    else {
      await this.messages.applyStatus({ ...own, status: 'Failed', at: new Date(), error: r.problem.message });
      if (r.problem.kind === 'login') await this.account.refused(r.problem.message);
      await this.learn(r.problem, to!, template?.template_id ?? null);
    }
    return (await this.messages.get(id))!;
  }

  async get(campaignId: number, campaignCompanyId: number, messageId: number, actor: SalesActor) {
    await openCampaignCompany(this.campaigns, campaignId, campaignCompanyId, actor);
    const m = await this.messages.get(messageId);
    if (!m || m.campaign_company_id !== campaignCompanyId) throw new NotFoundSalesError('This message was not found.', 'WHATSAPP_NOT_FOUND');
    return m;
  }

  /** Some refusals also tell something about the person or the template. */
  async learn(problem: Pick<WhatsAppProblem, 'code' | 'message'>, phone: string, templateId: number | null) {
    if (problem.code === OPTED_OUT_CODE) await this.messages.remember({ phone }, { opted_out: new Date() });
    if (templateId !== null && problem.code !== undefined && PAUSED_CODES.includes(problem.code)) await this.templates.setApproval(templateId, 'Paused', problem.message);
  }

  // ------------------------------------------------------------- helpers ----

  private async repeated(campaignCompanyId: number, requestKey: string, actor: SalesActor) {
    const found = await this.messages.byRequest(actor.emp_id, requestKey);
    if (!found) return null;
    if (found.campaign_company_id !== campaignCompanyId) throw new ConflictSalesError('This message was already used for another company. Open the form again.', 'WHATSAPP_REQUEST_REUSED');
    return this.messages.get(found.message_id);
  }

  private async deliver(keys: WhatsAppKeys, media: { file: WhatsAppFile; kind: 'image' | 'video' | 'document' } | null, m: { to: string; reference: string } & ({ template: { name: string; language: string; values: string[] } } | { text: string })): Promise<Answer<{ id: string }>> {
    try {
      const up = media ? await this.server.upload(keys, media.file) : null;
      // Without the file nothing was sent, so even "no answer" is a clear failure here
      if (up && 'problem' in up) return { problem: { ...up.problem, kind: up.problem.kind === 'unknown' ? 'offline' : up.problem.kind } };
      return await this.server.send(keys, { ...m, media: media && up ? { kind: media.kind, id: up.ok, file_name: media.file.file_name } : null } as OutgoingWhatsApp);
    } catch {
      return { problem: { kind: 'unknown', message: 'Something went wrong while sending.' } };
    }
  }
}

const KIND = { image: 'an image', video: 'a video', document: 'a PDF' } as const;
