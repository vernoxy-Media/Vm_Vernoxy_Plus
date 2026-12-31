import { Injectable, Logger } from '@nestjs/common';
import { Answer, OutgoingWhatsApp, WhatsAppFile, WhatsAppKeys, WhatsAppProblem, WhatsAppServerPort } from '../../application/ports/sales-whatsapp.port';
import { errorText, MediaKind } from '../../domain/services/whatsapp.service';

interface GraphError {
  message?: string;
  code?: number;
  error_user_msg?: string;
  error_data?: { details?: string };
}
type Json = Record<string, unknown>;

const HEADER = { image: 'IMAGE', video: 'VIDEO', document: 'DOCUMENT' } as const;
/** These happen before anything has left, so the message was surely not sent. */
const NOT_REACHED = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT'];

/** The WhatsApp Cloud API of Meta. The address comes from the server settings; keys and texts never go to the log. */
@Injectable()
export class MetaWhatsAppServerAdapter implements WhatsAppServerPort {
  private readonly logger = new Logger(MetaWhatsAppServerAdapter.name);
  private readonly base = (process.env.WHATSAPP_API_URL || 'https://graph.facebook.com/v27.0').replace(/\/+$/, '');

  async connect(keys: WhatsAppKeys) {
    const app = await this.call<{ data?: { is_valid?: boolean; app_id?: string; scopes?: string[]; expires_at?: number } }>(
      `/debug_token?${new URLSearchParams({ input_token: keys.token })}`, { token: `${keys.app_id}|${keys.app_secret}` });
    if ('problem' in app) return app.problem.kind === 'offline' || app.problem.kind === 'unknown' ? app : wrong('app_secret', 'Meta does not accept this App ID with this app secret.');
    const info = app.ok.data ?? {};
    if (!info.is_valid) return wrong('access_token', 'Meta does not accept this access token. It may have expired.');
    if (String(info.app_id) !== keys.app_id) return wrong('access_token', 'This access token belongs to another app.');
    const missing = ['whatsapp_business_messaging', 'whatsapp_business_management'].filter((s) => !info.scopes?.includes(s));
    if (missing.length > 0) return wrong('access_token', `This access token does not have the permission ${missing.join(' and ')}.`);

    const phone = await this.call<{ display_phone_number?: string; verified_name?: string }>(`/${keys.phone_number_id}?fields=display_phone_number,verified_name`, keys);
    if ('problem' in phone) return phone.problem.kind === 'refused' ? wrong('phone_number_id', 'This phone number ID was not found, or the token may not use it.') : phone;
    const list = await this.call<{ data?: { id: string }[] }>(`/${keys.waba_id}/phone_numbers?fields=id&limit=100`, keys);
    if ('problem' in list) return list.problem.kind === 'refused' ? wrong('waba_id', 'This WhatsApp Business account ID was not found, or the token may not use it.') : list;
    if (!list.ok.data?.some((p) => p.id === keys.phone_number_id)) return wrong('waba_id', 'The phone number does not belong to this WhatsApp Business account.');

    const updates = await this.call(`/${keys.waba_id}/subscribed_apps`, { ...keys, method: 'POST' });
    if ('problem' in updates) return updates;
    return {
      ok: {
        display_phone: phone.ok.display_phone_number ?? keys.phone_number_id,
        verified_name: phone.ok.verified_name ?? '',
        expires_at: info.expires_at ? new Date(info.expires_at * 1000) : null,
      },
    };
  }

  async submitTemplate(keys: WhatsAppKeys, t: { name: string; language: string; text: string; samples: string[]; media: { kind: MediaKind; file: WhatsAppFile } | null }): Promise<Answer<{ id: string; status: string }>> {
    const components: Json[] = [];
    if (t.media) {
      const sample = await this.sample(keys, t.media.file);
      if ('problem' in sample) return sample;
      components.push({ type: 'HEADER', format: HEADER[t.media.kind], example: { header_handle: [sample.ok] } });
    }
    components.push({ type: 'BODY', text: t.text, ...(t.samples.length > 0 ? { example: { body_text: [t.samples] } } : {}) });
    const made = await this.call<{ id?: string; status?: string }>(`/${keys.waba_id}/message_templates`, {
      ...keys, json: { name: t.name, language: t.language, category: 'MARKETING', parameter_format: 'positional', components },
    });
    if ('problem' in made) return made;
    return made.ok.id ? { ok: { id: String(made.ok.id), status: made.ok.status ?? 'PENDING' } } : { problem: { kind: 'unknown', message: 'WhatsApp gave an answer without a template ID.' } };
  }

  async templateStatus(keys: WhatsAppKeys, providerId: string): Promise<Answer<{ status: string; reason: string | null }>> {
    const t = await this.call<{ status?: string; rejected_reason?: string }>(`/${providerId}?fields=status,rejected_reason`, keys);
    return 'problem' in t ? t : { ok: { status: t.ok.status ?? '', reason: t.ok.rejected_reason ?? null } };
  }

  async upload(keys: WhatsAppKeys, file: WhatsAppFile): Promise<Answer<string>> {
    const form = new FormData();
    form.set('messaging_product', 'whatsapp');
    form.set('type', file.mime_type);
    form.set('file', new Blob([new Uint8Array(file.content)], { type: file.mime_type }), file.file_name);
    const r = await this.call<{ id?: string }>(`/${keys.phone_number_id}/media`, { ...keys, body: form, timeout: 90_000 });
    if ('problem' in r) return r;
    return r.ok.id ? { ok: r.ok.id } : { problem: { kind: 'refused', message: 'WhatsApp did not accept the file.' } };
  }

  async send(keys: WhatsAppKeys, m: OutgoingWhatsApp): Promise<Answer<{ id: string; wa_id: string | null }>> {
    const file = m.media && { id: m.media.id, ...(m.media.kind === 'document' ? { filename: m.media.file_name } : {}) };
    let content: Json;
    if ('template' in m) {
      const components: Json[] = [];
      if (m.media) components.push({ type: 'header', parameters: [{ type: m.media.kind, [m.media.kind]: file }] });
      if (m.template.values.length > 0) components.push({ type: 'body', parameters: m.template.values.map((text) => ({ type: 'text', text })) });
      content = { type: 'template', template: { name: m.template.name, language: { code: m.template.language }, ...(components.length > 0 ? { components } : {}) } };
    } else if (m.media) content = { type: m.media.kind, [m.media.kind]: { ...file, ...(m.text ? { caption: m.text } : {}) } };
    else content = { type: 'text', text: { body: m.text, preview_url: true } };

    const r = await this.call<{ messages?: { id?: string }[]; contacts?: { wa_id?: string }[] }>(`/${keys.phone_number_id}/messages`, {
      ...keys, json: { messaging_product: 'whatsapp', recipient_type: 'individual', to: m.to, biz_opaque_callback_data: m.reference, ...content },
    });
    if ('problem' in r) return r;
    const id = r.ok.messages?.[0]?.id;
    return id ? { ok: { id, wa_id: r.ok.contacts?.[0]?.wa_id ?? null } } : { problem: { kind: 'unknown', message: 'WhatsApp gave an answer without a message ID.' } };
  }

  // ----------------------------------------------------------- helpers ----

  /** A template with a file is checked with a sample of it, which goes up in two steps. */
  private async sample(keys: WhatsAppKeys, file: WhatsAppFile): Promise<Answer<string>> {
    const start = await this.call<{ id?: string }>(`/${keys.app_id}/uploads?${new URLSearchParams({ file_name: file.file_name, file_length: String(file.content.length), file_type: file.mime_type })}`, { ...keys, method: 'POST' });
    if ('problem' in start) return start;
    const done = await this.call<{ h?: string }>(`/${start.ok.id}`, {
      token: keys.token, scheme: 'OAuth', body: new Uint8Array(file.content), headers: { file_offset: '0', 'content-type': 'application/octet-stream' }, timeout: 90_000,
    });
    if ('problem' in done) return done;
    return done.ok.h ? { ok: done.ok.h } : { problem: { kind: 'refused', message: 'WhatsApp did not accept the file.' } };
  }

  private async call<T>(
    path: string,
    o: { token: string; scheme?: string; method?: string; json?: Json; body?: FormData | Uint8Array; headers?: Record<string, string>; timeout?: number },
  ): Promise<Answer<T>> {
    let res: Response;
    let body: (T & { error?: GraphError }) | null;
    try {
      res = await fetch(`${this.base}${path}`, {
        method: o.method ?? (o.json || o.body ? 'POST' : 'GET'),
        headers: { authorization: `${o.scheme ?? 'Bearer'} ${o.token}`, ...(o.json ? { 'content-type': 'application/json' } : {}), ...o.headers },
        body: o.json ? JSON.stringify(o.json) : (o.body as BodyInit | undefined),
        signal: AbortSignal.timeout(o.timeout ?? 25_000),
      });
      body = (await res.json().catch(() => null)) as typeof body;
    } catch (err) {
      const code = (err as { cause?: { code?: string } }).cause?.code ?? '';
      this.logger.warn(`WhatsApp was not reached (${code || (err as Error).name})`);
      return NOT_REACHED.includes(code)
        ? { problem: { kind: 'offline', message: 'WhatsApp could not be reached. Try again in a few minutes.' } }
        : { problem: { kind: 'unknown', message: 'WhatsApp did not answer in time.' } };
    }
    if (res.ok && body && !body.error) return { ok: body };
    return { problem: this.problem(res.status, body?.error) };
  }

  private problem(status: number, e?: GraphError): WhatsAppProblem {
    this.logger.warn(`WhatsApp answered ${status}, error ${e?.code ?? 'none'}`);
    if (!e) return { kind: 'unknown', message: `WhatsApp gave no clear answer (${status}).` };
    return { kind: e.code === 190 || status === 401 ? 'login' : 'refused', code: e.code, message: errorText(e.code, e.error_user_msg ?? e.error_data?.details ?? e.message) };
  }
}

const wrong = (field: 'app_secret' | 'access_token' | 'phone_number_id' | 'waba_id', message: string) => ({ field, problem: { kind: 'refused' as const, message } });
