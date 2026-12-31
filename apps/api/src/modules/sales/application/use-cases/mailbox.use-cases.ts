import { ConflictSalesError, FieldValidationError } from '../../domain/errors/sales.errors';
import { isEmailAddress } from '../../domain/services/email.service';
import type { MailboxLogin, MailboxSecretPort, MailServerPort, SalesMailboxRepositoryPort } from '../ports/sales-email.port';

/** The mailbox an employee connects to send emails from Pulse. Everybody handles only their own. */
export class MailboxUseCases {
  constructor(
    private readonly repo: SalesMailboxRepositoryPort,
    private readonly secret: MailboxSecretPort,
    private readonly server: MailServerPort,
  ) {}

  async mine(empId: number) {
    const [box, me] = await Promise.all([this.repo.get(empId), this.repo.employee(empId)]);
    return {
      /** False until the Admin has set MAILBOX_SECRET on the server. */
      available: this.secret.ready,
      server: this.server.host,
      status: box?.status ?? 'Disconnected',
      email: box && box.status !== 'Disconnected' ? box.email : null,
      problem: box?.status === 'Reconnect needed' ? box.last_error : null,
      connected_at: box?.status === 'Connected' ? box.connected_at : null,
      suggested_email: box?.email ?? me.email,
    };
  }

  async connect(empId: number, input: { email?: string; password?: string }) {
    if (!this.secret.ready) throw new ConflictSalesError('Connecting an email account is not set up on this server yet. Ask your Admin.', 'MAILBOX_NOT_SET_UP');
    const email = input.email?.trim().toLowerCase() ?? '';
    const password = input.password ?? '';
    const errors = [
      ...(isEmailAddress(email) ? [] : [{ field: 'email', message: 'Enter the full address, for example name@company.com.' }]),
      ...(password ? [] : [{ field: 'password', message: 'Please fill this field.' }]),
    ];
    if (errors.length > 0) throw new FieldValidationError(errors);
    const problem = await this.server.check({ email, password });
    if (problem) throw problem.kind === 'login' ? new FieldValidationError([{ field: 'password', message: problem.message }]) : new ConflictSalesError(problem.message, 'MAIL_SERVER_PROBLEM');
    await this.repo.connect(empId, email, this.secret.seal(password, empId));
    return this.mine(empId);
  }

  async disconnect(empId: number) {
    await this.repo.disconnect(empId);
    return this.mine(empId);
  }

  /** The login to send with. Throws when there is none, so nothing is saved as sent. */
  async login(empId: number): Promise<MailboxLogin> {
    const box = await this.repo.get(empId);
    if (!box || box.status === 'Disconnected' || !box.secret_enc) throw new ConflictSalesError('Connect your email account first.', 'MAILBOX_NOT_CONNECTED');
    const password = box.status === 'Connected' ? this.secret.open(box.secret_enc, empId) : null;
    if (password === null) {
      if (box.status === 'Connected') await this.repo.needsReconnect(empId, 'The saved password can no longer be read. Connect the account again.');
      throw new ConflictSalesError('Your email account has to be connected again.', 'MAILBOX_NOT_CONNECTED');
    }
    return { email: box.email, password };
  }

  refused(empId: number, reason: string): Promise<void> {
    return this.repo.needsReconnect(empId, reason);
  }
}
