import { Inject, Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import type { Request, RequestHandler, Response } from 'express';
import { AUTH_TOKENS } from '../../application/ports/tokens';
import type { Clock, EmployeeAuthRepository, TokenService } from '../../application/ports/auth.ports';
import { NetworkBlockedAuthException } from '../../application/errors/auth.errors';
import { NetworkAccessService } from '../../application/services/network-access.service';
import { resolveClientNetwork } from './client-network';

export const FILE_COOKIE = 'pulse_files';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const signature = (sessionId: string) =>
  createHmac('sha256', process.env.FILE_URL_SECRET ?? '').update(`file-session:${sessionId}`).digest('hex');

/** Opens uploaded files and nothing else: no API route reads this cookie. */
export const signFileSession = (sessionId: string) => `${sessionId}.${signature(sessionId)}`;

export function readFileSession(cookie: unknown): string | null {
  if (typeof cookie !== 'string') return null;
  const [sessionId = '', sig = ''] = cookie.split('.');
  if (!UUID.test(sessionId)) return null;
  const expected = Buffer.from(signature(sessionId));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given) ? sessionId : null;
}

/** Uploaded files are served only to a signed-in employee who may use the app from this network. */
@Injectable()
export class FileAccessService {
  constructor(
    @Inject(AUTH_TOKENS.TokenService) private readonly tokens: TokenService,
    @Inject(AUTH_TOKENS.SessionRepository) private readonly sessions: { findById(id: string): Promise<{ emp_id: number } | null> },
    @Inject(AUTH_TOKENS.EmployeeAuthRepository) private readonly employees: EmployeeAuthRepository,
    @Inject(AUTH_TOKENS.Clock) private readonly clock: Clock,
    @Inject(NetworkAccessService) private readonly networkAccess: NetworkAccessService,
  ) {}

  protect(serve: RequestHandler): RequestHandler {
    return (req, res, next) => {
      // Profile photos are served by FilesController, which checks the signature in the link
      if (req.path.startsWith('/profile-photos/')) return next();
      this.assertAllowed(req)
        .then((signedIn) => {
          if (!signedIn) return this.refuse(res, 401, 'Unauthorized', 'Please sign in to open this file.');
          res.setHeader('Cache-Control', 'private, no-cache');
          return serve(req, res, next);
        })
        .catch((err) => {
          if (err instanceof NetworkBlockedAuthException) return this.refuse(res, 403, 'Forbidden', err.message, err.code);
          next(err);
        });
    };
  }

  private async assertAllowed(req: Request): Promise<boolean> {
    const session = await this.findSession(req);
    if (!session) return false;
    const auth = await this.employees.findRequestAuth(session.id, session.empId);
    if (!auth || auth.revoked_at !== null || new Date(auth.expires_at) <= this.clock.now()) return false;
    if (auth.status !== 'Active' || auth.deleted_at !== null) return false;
    await this.networkAccess.assertAllowed(
      { empId: auth.emp_id, ip: resolveClientNetwork(req).ip, sessionId: session.id, action: 'Open a file' },
      auth.network,
    );
    return true;
  }

  private async findSession(req: Request): Promise<{ id: string; empId: number } | null> {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) {
      try {
        const payload = await this.tokens.verifyAccessToken(header.slice(7).trim());
        return { id: payload.sid, empId: Number(payload.sub) };
      } catch {
        return null;
      }
    }
    const id = readFileSession(req.cookies?.[FILE_COOKIE]);
    const session = id ? await this.sessions.findById(id) : null;
    return id && session ? { id, empId: session.emp_id } : null;
  }

  private refuse(res: Response, status: number, title: string, detail: string, code?: string) {
    res.status(status).type('application/problem+json').json({ type: 'about:blank', title, status, detail, ...(code ? { code } : {}) });
  }
}
