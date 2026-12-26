import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as crypto from 'crypto';

export interface QuotationPdfTokenPayload {
  ownerType: 'client' | 'lead';
  ownerId: number;
  quotationId: number;
  empId: number;
  exp: number;
}

const DEFAULT_TTL_SECONDS = 60;

@Injectable()
export class QuotationPdfTokenService {
  private readonly secret: string;

  constructor() {
    this.secret =
      process.env.QUOTATION_PDF_SECRET ||
      process.env.JWT_PRIVATE_KEY ||
      process.env.CRON_SECRET ||
      crypto.randomBytes(32).toString('hex');
  }

  sign(
    payload: Omit<QuotationPdfTokenPayload, 'exp'>,
    ttlSeconds: number = DEFAULT_TTL_SECONDS,
  ): string {
    const full: QuotationPdfTokenPayload = {
      ...payload,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    };
    const encoded = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', this.secret).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  verify(token: string): QuotationPdfTokenPayload {
    if (!token || typeof token !== 'string') {
      throw new UnauthorizedException('Missing PDF access token');
    }
    const parts = token.split('.');
    if (parts.length !== 2) {
      throw new UnauthorizedException('Invalid PDF access token');
    }
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', this.secret).update(encoded).digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Invalid PDF access token signature');
    }
    let parsed: QuotationPdfTokenPayload;
    try {
      parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    } catch {
      throw new UnauthorizedException('Malformed PDF access token');
    }
    if (
      !parsed ||
      (parsed.ownerType !== 'client' && parsed.ownerType !== 'lead') ||
      !Number.isInteger(parsed.ownerId) ||
      !Number.isInteger(parsed.quotationId) ||
      !Number.isInteger(parsed.empId) ||
      typeof parsed.exp !== 'number'
    ) {
      throw new UnauthorizedException('Invalid PDF access token payload');
    }
    if (Math.floor(Date.now() / 1000) > parsed.exp) {
      throw new UnauthorizedException('PDF link has expired. Please click Preview or Download again.');
    }
    return parsed;
  }
}
