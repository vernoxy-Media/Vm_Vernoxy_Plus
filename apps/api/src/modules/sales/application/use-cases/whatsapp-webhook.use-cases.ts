import { createHmac, timingSafeEqual } from 'crypto';
import { ForbiddenSalesError } from '../../domain/errors/sales.errors';
import { approvalFrom, approvalReason, errorText, preferenceIn } from '../../domain/services/whatsapp.service';
import type { SalesNotifierPort } from '../ports/sales-notifier.port';
import type { SalesWhatsAppRepositoryPort, SalesWhatsAppTemplateRepositoryPort, WhatsAppPerson } from '../ports/sales-whatsapp.port';
import { CampaignWhatsAppUseCases } from './campaign-whatsapp.use-cases';
import { WhatsAppAccountUseCases } from './whatsapp-account.use-cases';

// Only the parts that are used. Everything may be missing: Meta adds and leaves out fields.
interface Status {
  id?: string;
  status?: string;
  timestamp?: string;
  recipient_id?: string;
  recipient_user_id?: string;
  biz_opaque_callback_data?: string;
  errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
}
interface Incoming {
  id?: string;
  from?: string;
  from_user_id?: string;
  timestamp?: string;
  type?: string;
  context?: { id?: string };
  text?: { body?: string };
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  reaction?: { emoji?: string };
  image?: { caption?: string };
  video?: { caption?: string };
  document?: { caption?: string; filename?: string };
}
interface Change {
  field?: string;
  value?: {
    metadata?: { phone_number_id?: string };
    contacts?: { wa_id?: string; user_id?: string; profile?: { name?: string } }[];
    statuses?: Status[];
    messages?: Incoming[];
    user_preferences?: { wa_id?: string; user_id?: string; category?: string; value?: string; timestamp?: number | string }[];
    event?: string;
    message_template_id?: number | string;
    reason?: string | null;
    rejection_info?: { reason?: string };
  };
}

const STATUS = { sent: 'Sent', delivered: 'Delivered', read: 'Read', played: 'Read', failed: 'Failed' } as const;
const FILES: Record<string, string> = { image: 'Photo', video: 'Video', audio: 'Voice message', document: 'File', sticker: 'Sticker', location: 'Location', contacts: 'Contact card' };
const when = (seconds: number | string | undefined) => (Number(seconds) > 0 ? new Date(Number(seconds) * 1000) : new Date());

function same(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

/** What the customer sent, as one text. A file itself stays at WhatsApp; the history says that there was one. */
export function replyText(m: Incoming): string {
  const text = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title;
  if (text) return text.slice(0, 8000);
  if (m.type === 'reaction') return m.reaction?.emoji ? `Reacted with ${m.reaction.emoji}` : 'Removed a reaction';
  const kind = FILES[m.type ?? ''];
  if (!kind) return '[A message Pulse cannot show]';
  const more = m.image?.caption ?? m.video?.caption ?? m.document?.caption ?? m.document?.filename;
  return `[${kind}]${more ? ` ${more}` : ''}`.slice(0, 8000);
}

/** The updates Meta sends: the status of messages, replies of customers, "stop" and "start", and decisions about templates. */
export class WhatsAppWebhookUseCases {
  constructor(
    private readonly account: WhatsAppAccountUseCases,
    private readonly messages: SalesWhatsAppRepositoryPort,
    private readonly templates: SalesWhatsAppTemplateRepositoryPort,
    private readonly sending: CampaignWhatsAppUseCases,
    private readonly notifier: SalesNotifierPort,
  ) {}

  /** Meta checks the address once: it sends our secret word, and we answer with its challenge. */
  async verify(q: { mode?: unknown; token?: unknown; challenge?: unknown }): Promise<string> {
    const a = await this.account.forWebhook();
    if (!a || q.mode !== 'subscribe' || typeof q.token !== 'string' || !same(q.token, a.verify_token)) throw new ForbiddenSalesError('The verify token is not right.');
    return String(q.challenge ?? '');
  }

  /** Every part is tried. If one fails the whole call fails, and Meta sends it again; doing a part twice changes nothing. */
  async receive(raw: Buffer | undefined, signature: string | undefined): Promise<void> {
    const a = await this.account.forWebhook();
    if (!a || !raw || !signature || !same(signature, `sha256=${createHmac('sha256', a.app_secret).update(raw).digest('hex')}`)) throw new ForbiddenSalesError('The signature is not right.');
    const body = JSON.parse(raw.toString('utf8')) as { entry?: { id?: string; changes?: Change[] }[] };
    let failure: unknown = null;
    const run = async (fn: () => Promise<void>) => {
      try {
        await fn();
      } catch (err) {
        failure = failure ?? err;
      }
    };
    await run(() => this.messages.webhookSeen());
    for (const entry of body.entry ?? []) {
      if (entry.id !== a.waba_id) continue;
      for (const { field, value: v } of entry.changes ?? []) {
        if (!v) continue;
        if (field === 'message_template_status_update') await run(() => this.template(v));
        // The account can have more numbers; only ours is handled
        else if (v.metadata?.phone_number_id !== a.phone_number_id) continue;
        else if (field === 'messages') {
          for (const s of v.statuses ?? []) await run(() => this.status(s, v.contacts?.[0]));
          for (const m of v.messages ?? []) await run(() => this.reply(m, v));
        } else if (field === 'user_preferences') {
          for (const p of v.user_preferences ?? []) {
            if (p.category === 'marketing_messages' && (p.value === 'stop' || p.value === 'resume')) await run(() => this.messages.remember({ phone: p.wa_id, user_id: p.user_id }, { opted_out: p.value === 'stop' ? when(p.timestamp) : null }));
          }
        }
      }
    }
    if (failure) throw failure;
  }

  private async status(s: Status, contact?: { wa_id?: string; user_id?: string }) {
    const status = STATUS[s.status as keyof typeof STATUS];
    if (!status || !s.id) return;
    const ref = /^(\d{1,9}):([0-9a-f-]{36})$/i.exec(s.biz_opaque_callback_data ?? '');
    const e = s.errors?.[0];
    const error = status === 'Failed' ? errorText(e?.code, e?.error_data?.details ?? e?.message ?? e?.title) : null;
    const m = await this.messages.applyStatus({ ...(ref ? { message_id: Number(ref[1]), request_key: ref[2] } : {}), provider_message_id: s.id, status, at: when(s.timestamp), error });
    if (!m) return; // sent from another program with the same number
    const user_id = s.recipient_user_id ?? contact?.user_id;
    if (user_id) await this.messages.remember({ phone: m.to_phone, user_id });
    if (error) await this.sending.learn({ code: e?.code, message: error }, m.to_phone, m.template_id);
  }

  private async reply(m: Incoming, v: NonNullable<Change['value']>) {
    if (!m.id || m.type === 'system') return;
    const contact = v.contacts?.find((c) => (m.from_user_id && c.user_id === m.from_user_id) || (m.from && c.wa_id === m.from)) ?? v.contacts?.[0];
    const person: WhatsAppPerson = { phone: m.from ?? contact?.wa_id ?? null, user_id: m.from_user_id ?? contact?.user_id ?? null };
    if ((!person.phone && !person.user_id) || (await this.messages.replyKnown(m.id))) return;
    const body = replyText(m);
    const wish = preferenceIn(m.text?.body ?? m.button?.text ?? '');
    const at = when(m.timestamp);
    // Before the reply is saved: if this fails, Meta sends the message again and nothing is lost
    await this.messages.remember(person, { replied_at: at, ...(wish ? { opted_out: wish === 'stop' ? at : null } : {}) });
    const saved = await this.messages.saveReply({
      provider_message_id: m.id, answers: m.context?.id ?? null, person, from_name: contact?.profile?.name?.slice(0, 150) ?? null, kind: (m.type ?? 'unknown').slice(0, 30), body, received_at: at,
    });
    if (!saved?.notify_emp_id) return;
    await this.notifier.send([{
      recipient_emp_id: saved.notify_emp_id,
      kind: 'whatsapp_reply',
      title: wish === 'stop' ? `${saved.company_name} does not want WhatsApp messages` : `${saved.company_name} replied on WhatsApp`,
      body,
      entity_type: 'CRM_CAMPAIGN',
      entity_id: saved.campaign_id,
    }]).catch(() => undefined);
  }

  private async template(v: NonNullable<Change['value']>) {
    const status = v.event ? approvalFrom(v.event) : null;
    const t = status && v.message_template_id ? await this.templates.byProvider(String(v.message_template_id)) : null;
    if (!status || !t || t.approval_status === status) return;
    const reason = approvalReason(v.event!, v.reason, v.rejection_info?.reason);
    await this.templates.setApproval(t.template_id, status, reason);
    if (!t.owner_emp_id || status === 'Pending') return;
    await this.notifier.send([{
      recipient_emp_id: t.owner_emp_id,
      kind: 'whatsapp_template',
      title: `WhatsApp template ${status.toLowerCase()}: ${t.name}`,
      body: status === 'Approved' ? 'Your team can use it now.' : (reason ?? 'It cannot be used now.'),
      entity_type: 'CRM_CAMPAIGN',
      entity_id: null,
    }]).catch(() => undefined);
  }
}
