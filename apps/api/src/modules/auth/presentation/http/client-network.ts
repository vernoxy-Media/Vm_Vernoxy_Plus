import { createHash, timingSafeEqual } from 'crypto';
import type { IncomingHttpHeaders } from 'http';
import { normalizeIp } from '../../domain/services/network-access.rules';

const MIN_SECRET_LENGTH = 32;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.split(',')[0]?.trim();
const digest = (text: string) => createHash('sha256').update(text).digest();

export interface ClientNetwork {
  /** The visitor's public address, or null when it cannot be trusted. */
  ip: string | null;
  verified: boolean;
}

/**
 * Where a request really comes from.
 *
 * Anyone can call the API directly and write any address into X-Forwarded-For, so that header alone proves nothing.
 * The web app's host (Vercel) adds WEB_PROXY_SECRET to what it passes on (see apps/web/vercel.json) and puts the
 * visitor's address in the forwarded headers itself; only then are they believed. Without a proxy in front (a
 * developer's computer) the address of the connection is used.
 */
export function resolveClientNetwork(req: { headers: IncomingHttpHeaders; socket?: { remoteAddress?: string } }): ClientNetwork {
  const secret = process.env.WEB_PROXY_SECRET ?? '';
  const sent = first(req.headers['x-pulse-proxy-secret']) ?? '';
  if (secret.length >= MIN_SECRET_LENGTH && timingSafeEqual(digest(sent), digest(secret))) {
    const ip = normalizeIp(first(req.headers['x-vercel-forwarded-for']) ?? first(req.headers['x-forwarded-for']));
    return { ip, verified: ip !== null };
  }
  const proxied = Boolean(req.headers['x-forwarded-for'] || req.headers['x-vercel-id'] || req.headers['cf-ray']);
  const ip = proxied ? null : normalizeIp(req.socket?.remoteAddress);
  return { ip, verified: ip !== null };
}
