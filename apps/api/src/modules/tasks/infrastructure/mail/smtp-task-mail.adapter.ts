import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import type { TaskMailMessage, TaskMailPort } from '../../domain/ports/task-mail.port';

@Injectable()
export class SmtpTaskMailAdapter implements TaskMailPort {
  private readonly logger = new Logger(SmtpTaskMailAdapter.name);
  private transporter: nodemailer.Transporter | null = null;
  private readonly from = process.env.MAIL_FROM || 'Vernoxy Pulse <no-reply@vernoxy.com>';

  private getTransporter(): nodemailer.Transporter {
    if (this.transporter) return this.transporter;
    const host = process.env.SMTP_HOST || 'localhost';
    const port = Number(process.env.SMTP_PORT || 1025);
    const user = (process.env.SMTP_USER || '').trim();
    const rawPass = (process.env.SMTP_PASS || '').trim();
    const pass = host.includes('gmail.com') ? rawPass.replace(/\s+/g, '') : rawPass;
    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: user ? { user, pass } : undefined,
    });
    return this.transporter;
  }

  async send(message: TaskMailMessage): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      throw new Error('SmtpTaskMailAdapter must not be called in test environment');
    }
    const transporter = this.getTransporter();
    await transporter.sendMail({
      from: this.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    this.logger.log(`Sent task email "${message.subject}" to ${message.to.replace(/(.{2})(.*)(@.*)/, '$1***$3')}`);
  }
}

@Injectable()
export class InMemoryTaskMailAdapter implements TaskMailPort {
  public sentEmails: Array<TaskMailMessage & { sentAt: Date }> = [];
  public failNext = false;

  async send(message: TaskMailMessage): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('Simulated SMTP failure');
    }
    this.sentEmails.push({ ...message, sentAt: new Date() });
  }

  clear(): void {
    this.sentEmails = [];
    this.failNext = false;
  }
}
