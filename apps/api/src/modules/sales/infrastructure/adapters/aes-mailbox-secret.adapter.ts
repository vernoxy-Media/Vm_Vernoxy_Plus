import { Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { MailboxSecretPort } from '../../application/ports/sales-email.port';

/**
 * AES-256-GCM with a key made from MAILBOX_SECRET, which lives outside the database: a copy of the database alone opens
 * nothing. The employee id is part of the seal, so a row copied to another person cannot be opened either.
 */
@Injectable()
export class AesMailboxSecretAdapter implements MailboxSecretPort {
  private readonly key: Buffer | null;

  constructor() {
    const secret = process.env.MAILBOX_SECRET ?? '';
    this.key = secret.length >= 32 ? createHash('sha256').update(secret).digest() : null;
  }

  get ready(): boolean {
    return this.key !== null;
  }

  seal(text: string, owner: number | 'whatsapp'): string {
    if (!this.key) throw new Error('MAILBOX_SECRET is not set');
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv).setAAD(Buffer.from(`mailbox:${owner}`));
    const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return ['v1', iv, cipher.getAuthTag(), data].map((p) => (typeof p === 'string' ? p : p.toString('base64'))).join('.');
  }

  open(sealed: string, owner: number | 'whatsapp'): string | null {
    const [version, iv, tag, data] = sealed.split('.');
    if (!this.key || version !== 'v1' || data === undefined) return null;
    try {
      const d = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64'), { authTagLength: 16 });
      d.setAAD(Buffer.from(`mailbox:${owner}`)).setAuthTag(Buffer.from(tag, 'base64'));
      return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
    } catch {
      return null;
    }
  }
}
