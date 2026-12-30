import { ConflictSalesError, FieldError, FieldValidationError, NotFoundSalesError } from '../../domain/errors/sales.errors';
import { cleanEmailHtml, COPY_MAX, emailDocument, fieldsIn, fillFields, htmlToText, isEmailAddress, labelOf, MergeValues, newMessageId } from '../../domain/services/email.service';
import { SalesActor } from '../ports/sales-access-policy.port';
import type { SalesCampaignRepositoryPort } from '../ports/sales-campaign.repository.port';
import type { SalesCampaignWorkRepositoryPort } from '../ports/sales-campaign-work.repository.port';
import type { SalesDocumentFilePort } from '../ports/sales-document.repository.port';
import type { CampaignEmailRow, EmailDocument, EmailSender, MailServerPort, SalesCampaignEmailRepositoryPort, SalesEmailTemplateRepositoryPort, SalesMailboxRepositoryPort } from '../ports/sales-email.port';
import { openCampaignCompany, requireActiveCampaign } from './campaign-access';
import { contentErrors, documentErrors, publicDocument } from './email-template.use-cases';
import { MailboxUseCases } from './mailbox.use-cases';

export interface SendEmailInput {
  request_key: string;
  contact_id?: number | null;
  to: string;
  cc?: string[];
  bcc?: string[];
  template_id?: number | null;
  subject: string;
  body_html: string;
  document_ids?: number[];
}

/** Emails from a campaign: written from a template or by hand, sent from the employee's own mailbox, and kept in the history. */
export class CampaignEmailUseCases {
  constructor(
    private readonly campaigns: SalesCampaignRepositoryPort,
    private readonly work: SalesCampaignWorkRepositoryPort,
    private readonly emails: SalesCampaignEmailRepositoryPort,
    private readonly templates: SalesEmailTemplateRepositoryPort,
    private readonly people: SalesMailboxRepositoryPort,
    private readonly mailbox: MailboxUseCases,
    private readonly server: MailServerPort,
    private readonly files: SalesDocumentFilePort,
    private readonly dailyLimit: number,
  ) {}

  /** What the form needs: my mailbox, the contacts, the templates, and the chosen template with the real values filled in. */
  async compose(campaignId: number, campaignCompanyId: number, q: { template_id?: number; contact_id?: number }, actor: SalesActor) {
    const ctx = await openCampaignCompany(this.campaigns, campaignId, campaignCompanyId, actor);
    const [row, profile, contacts, box, me, templates] = await Promise.all([
      this.campaigns.getCampaignCompanyRow(campaignId, campaignCompanyId),
      this.work.companyProfile(ctx.company_id),
      this.work.companyContacts(ctx.company_id),
      this.mailbox.mine(actor.emp_id),
      this.people.employee(actor.emp_id),
      this.templates.list({ is_active: true }),
    ]);
    const contact = q.contact_id ? contacts.find((c) => c.person_id === q.contact_id) : contacts.find((c) => c.email) ?? contacts[0];
    if (q.contact_id && !contact) throw new FieldValidationError([{ field: 'contact_id', message: 'Choose a contact who works at this company.' }]);
    const template = q.template_id ? templates.find((t) => t.template_id === q.template_id) : undefined;
    if (q.template_id && !template) throw new NotFoundSalesError('This template is no longer available.', 'EMAIL_TEMPLATE_NOT_FOUND');

    const values: MergeValues = {
      CompanyName: ctx.company_name,
      ContactPersonName: contact?.name ?? ctx.contact_person,
      ContactPersonDesignation: contact?.designation ?? null,
      CompanyPhoneNumber: row?.mobile ?? contact?.mobile ?? null,
      CompanyWebsite: profile.website,
      EmployeeName: me.name,
      EmployeeEmail: box.email ?? me.email,
    };
    const documents = template ? (await this.templates.documents(template.document_ids)).map(publicDocument) : [];
    return {
      mailbox: { available: box.available, status: box.status, email: box.email },
      from_name: me.name,
      company_email: profile.email,
      contacts: contacts.map(({ person_id, name, designation, email }) => ({ person_id, name, designation, email })),
      templates: templates.map(({ template_id, name, category }) => ({ template_id, name, category })),
      draft: {
        contact_id: contact?.person_id ?? null,
        to: contact?.email ?? (q.contact_id ? null : profile.email) ?? '',
        subject: template ? fillFields(template.subject, values, false) : '',
        body_html: template ? fillFields(template.body_html, values, true) : '',
        documents: documents.filter((d) => d.problem === null),
        /** Documents of the template that cannot be sent any more. */
        left_out: documents.filter((d) => d.problem !== null).map((d) => d.name),
      },
    };
  }

  /**
   * Sends one email. The attempt is saved first and then marked Sent or Failed, so the history always shows what happened.
   * The answer is the saved email: a failure of the mail server is a result, not an error of this request.
   */
  async send(campaignId: number, campaignCompanyId: number, input: SendEmailInput, actor: SalesActor) {
    const ctx = await openCampaignCompany(this.campaigns, campaignId, campaignCompanyId, actor);
    // A repeated request (double click, lost connection) gets the first result
    const before = await this.repeated(campaignCompanyId, input.request_key, actor);
    if (before) return before;
    requireActiveCampaign(ctx, 'emails cannot be sent');

    const errors: FieldError[] = [];
    const to = input.to.trim();
    if (!to) errors.push({ field: 'to', message: 'Please fill this field.' });
    else if (!isEmailAddress(to)) errors.push({ field: 'to', message: 'Enter one full email address.' });
    const seen = new Set([to.toLowerCase()]);
    const copies = (field: 'cc' | 'bcc') => {
      const all = (input[field] ?? []).map((a) => a.trim()).filter(Boolean);
      const wrong = all.find((a) => !isEmailAddress(a));
      if (wrong) errors.push({ field, message: `"${wrong}" is not an email address.` });
      else if (all.length > COPY_MAX) errors.push({ field, message: `Use at most ${COPY_MAX} addresses.` });
      return all.filter((a) => !seen.has(a.toLowerCase()) && seen.add(a.toLowerCase()));
    };
    const cc = copies('cc');
    const bcc = copies('bcc');
    const subject = input.subject.trim().replace(/\s+/g, ' ');
    const body = cleanEmailHtml(input.body_html);
    errors.push(...contentErrors(subject, body));
    for (const [field, text] of [['subject', subject], ['body_html', body]]) {
      const open = fieldsIn(text);
      if (open.length > 0) errors.push({ field, message: `Write a value for or remove: ${open.map(labelOf).join(', ')}.` });
    }
    const ids = [...new Set(input.document_ids ?? [])];
    const [documents, contacts, template] = await Promise.all([
      this.templates.documents(ids),
      input.contact_id ? this.work.companyContacts(ctx.company_id) : [],
      input.template_id ? this.templates.get(input.template_id) : null,
    ]);
    errors.push(...documentErrors(ids, documents));
    const contact = contacts.find((c) => c.person_id === input.contact_id);
    if (input.contact_id && !contact) errors.push({ field: 'contact_id', message: 'Choose a contact who works at this company.' });
    if (input.template_id && !template?.is_active) errors.push({ field: 'template_id', message: 'This template is no longer available. Choose another one.' });
    if (errors.length > 0) throw new FieldValidationError(errors);

    const [login, me, today] = await Promise.all([this.mailbox.login(actor.emp_id), this.people.employee(actor.emp_id), this.emails.countLastDay(actor.emp_id)]);
    if (today >= this.dailyLimit) {
      throw new ConflictSalesError(`You have sent ${today} emails in the last 24 hours, which is the limit. Try again later.`, 'EMAIL_DAILY_LIMIT');
    }
    const attachments = await this.read(documents);

    const message_id = newMessageId(login.email);
    const id = await this.emails.create({
      campaign_id: campaignId,
      campaign_company_id: campaignCompanyId,
      company_id: ctx.company_id,
      contact_id: contact?.person_id ?? null,
      contact_name: contact?.name ?? null,
      from_email: login.email,
      to_email: to,
      cc,
      bcc,
      subject,
      body_html: body,
      template_id: template?.template_id ?? null,
      template_name: template?.name ?? null,
      message_id,
      request_key: input.request_key,
      sent_by: actor.emp_id,
      documents: documents.map(({ document_id, version_id }) => ({ document_id, version_id })),
    });
    if (id === null) return (await this.repeated(campaignCompanyId, input.request_key, actor))!;

    const problem = await this.deliver(login, me, { to, cc, bcc, subject, body, message_id, attachments });
    if (!problem) await this.emails.markSent(id, `Email to ${to}: ${subject}`);
    else {
      await this.emails.markFailed(id, problem.message);
      if (problem.kind === 'login') await this.mailbox.refused(actor.emp_id, problem.message);
    }
    return (await this.emails.get(id))!;
  }

  async list(campaignId: number, campaignCompanyId: number, actor: SalesActor): Promise<{ items: CampaignEmailRow[] }> {
    await openCampaignCompany(this.campaigns, campaignId, campaignCompanyId, actor);
    return { items: await this.emails.list(campaignCompanyId) };
  }

  async get(campaignId: number, campaignCompanyId: number, emailId: number, actor: SalesActor) {
    await openCampaignCompany(this.campaigns, campaignId, campaignCompanyId, actor);
    const email = await this.emails.get(emailId);
    if (!email || email.campaign_company_id !== campaignCompanyId) throw new NotFoundSalesError('This email was not found.', 'EMAIL_NOT_FOUND');
    return email;
  }

  // ------------------------------------------------------------- helpers ----

  private async repeated(campaignCompanyId: number, requestKey: string, actor: SalesActor) {
    const found = await this.emails.byRequest(actor.emp_id, requestKey);
    if (!found) return null;
    if (found.campaign_company_id !== campaignCompanyId) throw new ConflictSalesError('This email was already used for another company. Open the form again.', 'EMAIL_REQUEST_REUSED');
    return this.emails.get(found.email_id);
  }

  private async read(documents: EmailDocument[]) {
    const files = [];
    for (const d of documents) {
      const content = await this.files.read(d.file_url);
      if (!content) throw new FieldValidationError([{ field: 'document_ids', message: `${d.name}: the file could not be read. Try again, or upload it again in the Document Catalogue.` }]);
      files.push({ file_name: d.file_name, mime_type: d.mime_type, content });
    }
    return files;
  }

  private async deliver(login: { email: string; password: string }, me: EmailSender, m: { to: string; cc: string[]; bcc: string[]; subject: string; body: string; message_id: string; attachments: { file_name: string; mime_type: string; content: Buffer }[] }) {
    try {
      return await this.server.send(login, { from_name: me.name, to: m.to, cc: m.cc, bcc: m.bcc, subject: m.subject, html: emailDocument(m.body), text: htmlToText(m.body), message_id: m.message_id, attachments: m.attachments });
    } catch {
      return { kind: 'unknown' as const, message: 'Something went wrong while sending. Check your Sent folder before you send it again.' };
    }
  }
}
