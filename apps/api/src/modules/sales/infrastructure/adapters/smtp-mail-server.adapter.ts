import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { MailboxLogin, MailProblem, MailServerPort, OutgoingEmail } from '../../application/ports/sales-email.port';

type SmtpError = Error & { code?: string; command?: string; responseCode?: number; response?: string };

/**
 * The mail server of the company (Hostinger by default). The host comes from the server settings and never from a person,
 * so a password only ever goes to that server, and only over an encrypted connection.
 */
@Injectable()
export class SmtpMailServerAdapter implements MailServerPort {
  private readonly logger = new Logger(SmtpMailServerAdapter.name);
  readonly host = process.env.MAILBOX_SMTP_HOST || 'smtp.hostinger.com';
  private readonly port = Number(process.env.MAILBOX_SMTP_PORT || 465);
  private readonly imapHost = process.env.MAILBOX_IMAP_HOST ?? 'imap.hostinger.com';
  private readonly imapPort = Number(process.env.MAILBOX_IMAP_PORT || 993);

  private connect({ email, password }: MailboxLogin) {
    const local = ['localhost', '127.0.0.1'].includes(this.host);
    return nodemailer.createTransport({
      host: this.host,
      port: this.port,
      secure: this.port === 465,
      requireTLS: this.port !== 465 && !local,
      auth: { user: email, pass: password },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 60_000,
    });
  }

  async check(login: MailboxLogin): Promise<MailProblem | null> {
    const smtp = this.connect(login);
    try {
      await smtp.verify();
      return null;
    } catch (err) {
      return this.problem(err as SmtpError, true);
    } finally {
      smtp.close();
    }
  }

  async send(login: MailboxLogin, email: OutgoingEmail): Promise<MailProblem | null> {
    const raw = await this.build(login.email, email);
    const smtp = this.connect(login);
    try {
      const info = await smtp.sendMail({ envelope: { from: login.email, to: [email.to, ...email.cc, ...email.bcc] }, raw });
      const refused = ((info.rejected ?? []) as (string | { address: string })[]).map((r) => (typeof r === 'string' ? r : r.address));
      if (refused.includes(email.to)) return { kind: 'refused', message: `The mail server does not accept the address ${email.to}.` };
      if (refused.length > 0) this.logger.warn(`An email went out, but ${refused.length} copy address(es) were refused.`);
    } catch (err) {
      return this.problem(err as SmtpError, false);
    } finally {
      smtp.close();
    }
    // The email is out. The copy in the Sent folder comes after, and nobody has to wait for it.
    void this.keepCopy(login, raw);
    return null;
  }

  /** The finished message. Hidden recipients are only in the envelope, never in its text. */
  private async build(from: string, e: OutgoingEmail): Promise<Buffer> {
    const composer = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' });
    const info = await composer.sendMail({
      from: { name: e.from_name, address: from },
      to: e.to,
      cc: e.cc,
      subject: e.subject,
      html: e.html,
      text: e.text,
      messageId: e.message_id,
      attachments: e.attachments.map((a) => ({ filename: a.file_name, contentType: a.mime_type, content: a.content })),
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    return info.message as Buffer;
  }

  private async keepCopy({ email, password }: MailboxLogin, raw: Buffer): Promise<void> {
    if (!this.imapHost) return;
    const imap = new ImapFlow({ host: this.imapHost, port: this.imapPort, secure: true, auth: { user: email, pass: password }, logger: false, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 60_000 });
    // Without a listener a broken connection would stop the whole server
    imap.on('error', () => undefined);
    try {
      await imap.connect();
      const sent = (await imap.list()).find((box) => box.specialUse === '\\Sent');
      await imap.append(sent?.path ?? 'Sent', raw, ['\\Seen']);
      await imap.logout();
    } catch (err) {
      this.logger.warn(`An email was sent, but its copy was not saved in the Sent folder: ${(err as SmtpError).code ?? 'mail server problem'}`);
      imap.close();
    }
  }

  private problem(err: SmtpError, checking: boolean): MailProblem {
    // Only codes go to the log: the full error can hold the login
    this.logger.warn(`Mailbox ${checking ? 'check' : 'send'} failed: ${err.code ?? err.name} ${err.responseCode ?? ''}`);
    if (err.code === 'EAUTH' || err.responseCode === 535) {
      return { kind: 'login', message: `${this.host} did not accept this email and password. Use the password of the mailbox itself, not of Pulse.` };
    }
    if (err.code === 'EENVELOPE' && (err.responseCode ?? 0) >= 500) return { kind: 'refused', message: `The mail server refused the address: ${this.reply(err)}` };
    if (err.responseCode) return { kind: 'refused', message: `The mail server refused the email: ${this.reply(err)}` };
    if (checking || err.command === 'CONN' || ['ECONNREFUSED', 'EDNS', 'ENOTFOUND', 'ETLS'].includes(err.code ?? '')) {
      return { kind: 'offline', message: `The mail server (${this.host}) could not be reached, so nothing was sent. Try again in a few minutes or tell your Admin.` };
    }
    return { kind: 'unknown', message: 'The mail server did not answer in time. Check your Sent folder before you send it again.' };
  }

  private reply = (err: SmtpError): string => (err.response ?? String(err.responseCode)).replace(/\s+/g, ' ').slice(0, 300);
}
