import { randomBytes } from 'crypto';
import { ConflictSalesError, FieldValidationError, ForbiddenSalesError } from '../../domain/errors/sales.errors';
import { SalesActor } from '../ports/sales-access-policy.port';
import type { MailboxSecretPort } from '../ports/sales-email.port';
import type { SalesWhatsAppRepositoryPort, WhatsAppKeys, WhatsAppServerPort } from '../ports/sales-whatsapp.port';

export interface ConnectWhatsAppInput {
  phone_number_id?: string;
  waba_id?: string;
  app_id?: string;
  app_secret?: string;
  access_token?: string;
}
const OWNER = 'whatsapp';

/** The WhatsApp Business number of the company. Only the Admin sees or changes it. */
export class WhatsAppAccountUseCases {
  constructor(
    private readonly repo: SalesWhatsAppRepositoryPort,
    private readonly secret: MailboxSecretPort,
    private readonly server: WhatsAppServerPort,
  ) {}

  async get(actor: SalesActor) {
    this.adminOnly(actor);
    const a = await this.repo.account();
    const on = a !== null && a.status !== 'Disconnected';
    return {
      /** False until MAILBOX_SECRET is set on the server. */
      available: this.secret.ready,
      status: a?.status ?? 'Disconnected',
      phone_number_id: a?.phone_number_id ?? null,
      waba_id: a?.waba_id ?? null,
      app_id: a?.app_id ?? null,
      display_phone: on ? a.display_phone : null,
      verified_name: on ? a.verified_name : null,
      problem: a?.status === 'Reconnect needed' ? a.last_error : null,
      connected_at: on ? a.connected_at : null,
      token_expires_at: on ? a.token_expires_at : null,
      last_webhook_at: on ? a.last_webhook_at : null,
      verify_token: on ? a.verify_token : null,
    };
  }

  async connect(input: ConnectWhatsAppInput, actor: SalesActor) {
    this.adminOnly(actor);
    if (!this.secret.ready) throw new ConflictSalesError('The server has no MAILBOX_SECRET yet, so the keys cannot be stored safely. Set it first.', 'WHATSAPP_NOT_SET_UP');
    const v = Object.fromEntries((['phone_number_id', 'waba_id', 'app_id', 'app_secret', 'access_token'] as const).map((k) => [k, (input[k] ?? '').trim()])) as Required<ConnectWhatsAppInput>;
    const errors = [
      ...(['phone_number_id', 'waba_id', 'app_id'] as const).filter((k) => !/^\d{5,30}$/.test(v[k])).map((field) => ({ field, message: v[field] ? 'This ID has only digits. Copy it from Meta.' : 'Please fill this field.' })),
      ...(['app_secret', 'access_token'] as const).filter((k) => !/^[\x21-\x7e]+$/.test(v[k])).map((field) => ({ field, message: v[field] ? 'This does not look right. Copy it from Meta again.' : 'Please fill this field.' })),
    ];
    if (errors.length > 0) throw new FieldValidationError(errors);

    const keys: WhatsAppKeys = { phone_number_id: v.phone_number_id, waba_id: v.waba_id, app_id: v.app_id, app_secret: v.app_secret, token: v.access_token };
    const r = await this.server.connect(keys);
    if ('problem' in r) {
      if (r.field) throw new FieldValidationError([{ field: r.field, message: r.problem.message }]);
      throw new ConflictSalesError(r.problem.message, 'WHATSAPP_PROBLEM');
    }
    await this.repo.connect(
      {
        phone_number_id: keys.phone_number_id,
        waba_id: keys.waba_id,
        app_id: keys.app_id,
        display_phone: r.ok.display_phone,
        verified_name: r.ok.verified_name,
        token_expires_at: r.ok.expires_at,
        token_enc: this.secret.seal(keys.token, OWNER),
        app_secret_enc: this.secret.seal(keys.app_secret, OWNER),
        verify_token: randomBytes(24).toString('hex'),
      },
      actor.emp_id,
    );
    return this.get(actor);
  }

  async disconnect(actor: SalesActor) {
    this.adminOnly(actor);
    await this.repo.disconnect(actor.emp_id);
    return this.get(actor);
  }

  /** The number messages go out from, or null when nothing can be sent. */
  async sender(): Promise<string | null> {
    const a = await this.repo.account();
    return a?.status === 'Connected' && this.secret.ready ? a.display_phone : null;
  }

  /** The keys to call WhatsApp with. Throws when there are none, so nothing is saved as sent. */
  async keys(): Promise<WhatsAppKeys> {
    const a = await this.repo.account();
    if (!a || a.status !== 'Connected' || !a.token_enc || !a.app_secret_enc) throw new ConflictSalesError('WhatsApp is not connected. Ask your Admin.', 'WHATSAPP_NOT_CONNECTED');
    const token = this.secret.open(a.token_enc, OWNER);
    const app_secret = this.secret.open(a.app_secret_enc, OWNER);
    if (token === null || app_secret === null) {
      await this.refused('The saved keys can no longer be read. Connect WhatsApp again.');
      throw new ConflictSalesError('WhatsApp has to be connected again. Ask your Admin.', 'WHATSAPP_NOT_CONNECTED');
    }
    return { phone_number_id: a.phone_number_id, waba_id: a.waba_id, app_id: a.app_id, app_secret, token };
  }

  refused(reason: string): Promise<void> {
    return this.repo.needsReconnect(reason);
  }

  /** What an update of Meta is checked with. It also works while the token has to be renewed. */
  async forWebhook(): Promise<{ phone_number_id: string; waba_id: string; verify_token: string; app_secret: string } | null> {
    const a = await this.repo.account();
    const app_secret = a?.app_secret_enc ? this.secret.open(a.app_secret_enc, OWNER) : null;
    return a && app_secret ? { phone_number_id: a.phone_number_id, waba_id: a.waba_id, verify_token: a.verify_token, app_secret } : null;
  }

  private adminOnly(actor: SalesActor) {
    if (!actor.is_admin) throw new ForbiddenSalesError('Only the Admin can manage the WhatsApp Business connection.');
  }
}
