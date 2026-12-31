import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
  Inject,
} from '@nestjs/common';
import { Request } from 'express';
import { AUTH_TOKENS } from '../../application/ports/tokens';
import {
  TokenService,
  SessionRepository,
  EmployeeAuthRepository,
  Clock,
} from '../../application/ports/auth.ports';
import { NetworkAccessService } from '../../application/services/network-access.service';
import { NetworkBlockedAuthException } from '../../application/errors/auth.errors';
import { resolveClientNetwork } from '../http/client-network';

export interface AuthenticatedUser {
  emp_id: number;
  session_id: string;
  name: string;
  email: string;
  role_id: number;
  role_name: string;
  dep_id: number;
  must_change_password: boolean;
  is_admin?: boolean;
}

/** The 403 the web app recognises by its code and answers with the "office network only" screen. */
export function networkBlockedHttp(err: NetworkBlockedAuthException): ForbiddenException {
  return new ForbiddenException({ statusCode: 403, error: 'Forbidden', message: err.message, code: err.code });
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(AUTH_TOKENS.TokenService)
    private readonly tokenService: TokenService,
    @Inject(AUTH_TOKENS.SessionRepository)
    private readonly sessionRepo: SessionRepository,
    @Inject(AUTH_TOKENS.EmployeeAuthRepository)
    private readonly employeeRepo: EmployeeAuthRepository,
    @Inject(AUTH_TOKENS.Clock)
    private readonly clock: Clock,
    @Inject(NetworkAccessService)
    private readonly networkAccess: NetworkAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    let authHeader = request.headers['authorization'];

    if (!authHeader && request.query && typeof request.query.token === 'string') {
      authHeader = `Bearer ${request.query.token}`;
    }

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing or invalid Authorization header');
    }

    const token = authHeader.slice(7).trim();
    let payload;
    try {
      payload = await this.tokenService.verifyAccessToken(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }

    const empId = Number(payload.sub);
    const sessionId = payload.sid;

    if (typeof sessionId !== 'string' || !UUID_RE.test(sessionId) || !Number.isInteger(empId)) {
      throw new UnauthorizedException('Session is revoked or expired');
    }

    // Session and employee in one query: this guard runs on every request, and each round trip to the DB counts.
    const auth = await this.employeeRepo.findRequestAuth(sessionId, empId);
    if (!auth) {
      // Tell apart a missing session and a missing employee, as before.
      throw new UnauthorizedException(
        (await this.sessionRepo.findById(sessionId)) ? 'Employee is inactive or not found' : 'Session is revoked or expired',
      );
    }
    if (auth.revoked_at !== null || new Date(auth.expires_at).getTime() <= this.clock.now().getTime()) {
      throw new UnauthorizedException('Session is revoked or expired');
    }
    const emp = auth;
    if (emp.status !== 'Active' || emp.deleted_at !== null) {
      throw new UnauthorizedException('Employee is inactive or not found');
    }

    try {
      await this.networkAccess.assertAllowed(
        { empId, ip: resolveClientNetwork(request).ip, sessionId, action: `${request.method} ${request.path}` },
        auth.network,
      );
    } catch (err) {
      if (err instanceof NetworkBlockedAuthException) throw networkBlockedHttp(err);
      throw err;
    }

    const mustChangePassword = Boolean(auth.must_change_password);

    request.user = {
      emp_id: emp.emp_id,
      session_id: auth.session_id,
      name: emp.name,
      email: emp.email,
      role_id: emp.role_id,
      role_name: emp.role_name,
      dep_id: emp.dep_id,
      must_change_password: mustChangePassword,
      is_admin: auth.network.is_admin,
    };

    // If must_change_password is true, only allow GET /auth/me, POST /auth/password/change, and POST /auth/logout
    if (mustChangePassword) {
      const path = request.path || request.url;
      const method = request.method.toUpperCase();

      const isAllowed =
        (method === 'GET' && path.endsWith('/auth/me')) ||
        (method === 'POST' && path.endsWith('/auth/password/change')) ||
        (method === 'POST' && path.endsWith('/auth/logout'));

      if (!isAllowed) {
        throw new ForbiddenException('Password change required before accessing other endpoints');
      }
    }

    return true;
  }
}
