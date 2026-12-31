import {
  Controller,
  Post,
  Get,
  Body,
  Req,
  Res,
  Headers,
  HttpCode,
  HttpStatus,
  HttpException,
  UseGuards,
  Inject,
  BadRequestException,
  UnauthorizedException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { Request, Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { AuthService } from '../../application/services/auth.service';
import { JwtAuthGuard, networkBlockedHttp } from '../guards/jwt-auth.guard';
import { resolveClientNetwork } from '../http/client-network';
import { FILE_COOKIE, signFileSession } from '../http/file-session';
import {
  LoginDto,
  LoginResponseDto,
  VerifyLoginDto,
  VerifyLoginResponseDto,
  ResendOtpDto,
  RefreshResponseDto,
  MeResponseDto,
  ChangePasswordDto,
  ForgotPasswordDto,
  ForgotPasswordResponseDto,
  ResetPasswordDto,
} from '../dto/auth.dto';
import {
  AuthException,
  UnauthorizedAuthException,
  BadRequestAuthException,
  TooManyRequestsAuthException,
  NetworkBlockedAuthException,
  NotFoundAuthException,
} from '../../application/errors/auth.errors';

export function mapAuthErrorToHttp(err: any): never {
  if (err instanceof NetworkBlockedAuthException) throw networkBlockedHttp(err);
  if (err instanceof NotFoundAuthException) throw new NotFoundException(err.message);
  if (err instanceof UnauthorizedAuthException) {
    throw new UnauthorizedException(err.message);
  }
  if (err instanceof BadRequestAuthException) {
    throw new BadRequestException(err.message);
  }
  if (err instanceof TooManyRequestsAuthException) {
    // 429 Too Many Requests
    throw new HttpException(
      { statusCode: 429, message: err.message, error: 'Too Many Requests' },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
  if (err instanceof AuthException) {
    throw new BadRequestException(err.message);
  }
  throw err;
}

function getClientInfo(req: Request) {
  const forwarded = req.headers['x-forwarded-for'];
  const ip = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.socket?.remoteAddress || req.ip || '';
  const userAgent = (req.headers['user-agent'] as string) || '';
  // `ip` is only for the sign-in history; `networkIp` is the address the office network rule may trust
  return { ip, userAgent, networkIp: resolveClientNetwork(req).ip };
}

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  private readonly cookieSecure: boolean;
  private readonly refreshTtlMs: number;

  constructor(
    @Inject(AuthService)
    private readonly authService: AuthService,
    private readonly prisma: PrismaService,
  ) {
    this.cookieSecure = process.env.COOKIE_SECURE === 'true';
    const refreshDays = Number(process.env.REFRESH_TOKEN_TTL_DAYS || 7);
    this.refreshTtlMs = refreshDays * 24 * 60 * 60 * 1000;
  }

  private async tryAutoPunchIn(empId: number): Promise<void> {
    try {
      const now = new Date();
      // Format current date in Asia/Kolkata timezone (e.g. "2026-10-30")
      const dateStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(now);
      const workDate = new Date(`${dateStr}T00:00:00.000Z`);

      const existing = await this.prisma.attendance_days.findFirst({
        where: {
          emp_id: empId,
          work_date: workDate,
          deleted_at: null,
        },
      });

      if (!existing) {
        // The approved place of the day; without one the office, which may ask for the location first
        const [place] = await this.prisma.$queryRaw<Array<{ mode: string }>>`
          SELECT CASE kind WHEN 'wfh' THEN 'Work From Home' WHEN 'remote' THEN 'Remote' ELSE 'On Duty' END AS mode
          FROM attendance_requests
          WHERE emp_id = ${empId} AND status = 'approved' AND kind IN ('wfh', 'remote', 'on_duty') AND ${dateStr}::date BETWEEN from_date AND to_date
          ORDER BY (day_part = 'FULL_DAY') DESC, (day_part = 'FIRST_HALF') DESC LIMIT 1`;
        if (!place && (await this.officeNeedsLocation())) return;
        const dayOfWeek = workDate.getUTCDay();
        const isWeeklyOff = dayOfWeek === 0 || dayOfWeek === 6;

        await this.prisma.attendance_days.create({
          data: {
            emp_id: empId,
            work_date: workDate,
            check_in_at: now,
            check_out_at: null,
            break_minutes: 0,
            production_minutes: 0,
            day_status: 'incomplete',
            source: 'web',
            worked_on_non_working_day: isWeeklyOff,
            note: 'Auto punched in on login',
            ...(place ? { check_in_mode: place.mode } : {}),
            created_by: empId,
          },
        });
      } else if (!existing.check_in_at) {
        await this.prisma.attendance_days.update({
          where: { attendance_id: existing.attendance_id },
          data: {
            check_in_at: now,
            source: 'web',
            updated_at: now,
            updated_by: empId,
          },
        });
      }
    } catch (e) {
      // Auto punch-in should never prevent successful login
      console.warn('Auto punch-in on login skipped or failed:', e);
    }
  }

  /** With the office radius enforced nobody is clocked in before the browser has said where they are. */
  private async officeNeedsLocation(): Promise<boolean> {
    const [row] = await this.prisma.$queryRaw<Array<{ on: boolean }>>`
      SELECT EXISTS (SELECT 1 FROM app_settings WHERE setting_key = 'attendance_rules' AND deleted_at IS NULL AND setting_value LIKE '%"geofence":"block"%')
         AND EXISTS (SELECT 1 FROM attendance_locations WHERE is_active AND deleted_at IS NULL) AS on`;
    return row?.on === true;
  }

  private setRefreshCookie(res: Response, token: string, sessionId: string) {
    // Links to uploaded files are opened by the browser itself, without the access token, so they need a cookie
    res.cookie(FILE_COOKIE, signFileSession(sessionId), {
      httpOnly: true,
      sameSite: 'strict',
      secure: this.cookieSecure,
      path: '/',
      maxAge: this.refreshTtlMs,
    });
    res.cookie('pulse_rt', token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: this.cookieSecure,
      path: '/api/v1/auth',
      maxAge: this.refreshTtlMs,
    });
  }

  private clearRefreshCookie(res: Response) {
    res.clearCookie(FILE_COOKIE, { httpOnly: true, sameSite: 'strict', secure: this.cookieSecure, path: '/' });
    res.clearCookie('pulse_rt', {
      httpOnly: true,
      sameSite: 'strict',
      secure: this.cookieSecure,
      path: '/api/v1/auth',
    });
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login with email and password. An Admin outside the office may get a challenge_id instead: finish with /auth/login/verify' })
  @ApiResponse({ status: 200, type: VerifyLoginResponseDto })
  @ApiResponse({ status: 401, description: 'Invalid email or password' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<VerifyLoginResponseDto | LoginResponseDto> {
    const { ip, userAgent, networkIp } = getClientInfo(req);
    try {
      const result = await this.authService.loginDirect(dto.email, dto.password, ip, userAgent, networkIp);
      if ('challenge_id' in result) return result;
      this.setRefreshCookie(res, result.raw_refresh_token, result.session_id);
      await this.tryAutoPunchIn(result.user.emp_id);
      return {
        access_token: result.access_token,
        token_type: result.token_type,
        expires_in: result.expires_in,
        must_change_password: result.must_change_password,
        user: result.user,
      };
    } catch (err) {
      mapAuthErrorToHttp(err);
    }
  }

  @Post('login/verify')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Verify email OTP and establish session' })
  @ApiResponse({ status: 200, type: VerifyLoginResponseDto })
  @ApiResponse({ status: 401, description: 'Invalid or expired code' })
  async verifyLogin(
    @Body() dto: VerifyLoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<VerifyLoginResponseDto> {
    const { ip, userAgent, networkIp } = getClientInfo(req);
    try {
      const result = await this.authService.verifyLoginOtp(dto.challenge_id, dto.code, ip, userAgent, networkIp);
      this.setRefreshCookie(res, result.raw_refresh_token, result.session_id);
      await this.tryAutoPunchIn(result.user.emp_id);
      return {
        access_token: result.access_token,
        token_type: result.token_type,
        expires_in: result.expires_in,
        must_change_password: result.must_change_password,
        user: result.user,
      };
    } catch (err) {
      mapAuthErrorToHttp(err);
    }
  }

  @Post('login/resend')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  @ApiOperation({ summary: 'Resend email OTP for open challenge adhering to cooldown' })
  @ApiResponse({ status: 200, type: LoginResponseDto })
  @ApiResponse({ status: 429, description: 'Cooldown or rate limit exceeded' })
  async resendOtp(
    @Body() dto: ResendOtpDto,
    @Req() req: Request,
  ): Promise<LoginResponseDto> {
    const { ip, userAgent } = getClientInfo(req);
    try {
      return await this.authService.resendLoginOtp(dto.challenge_id, ip, userAgent);
    } catch (err) {
      mapAuthErrorToHttp(err);
    }
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token and issue new access token' })
  @ApiResponse({ status: 200, type: RefreshResponseDto })
  @ApiResponse({ status: 401, description: 'Invalid, revoked, or expired refresh token' })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Headers('x-requested-with') requestedWith?: string,
  ): Promise<RefreshResponseDto> {
    if (requestedWith !== 'pulse-web') {
      throw new ForbiddenException('Missing or invalid X-Requested-With header');
    }

    const rawCookie = req.cookies?.['pulse_rt'];
    if (!rawCookie) {
      throw new UnauthorizedException('Refresh token cookie missing');
    }

    const { ip, userAgent, networkIp } = getClientInfo(req);
    try {
      const result = await this.authService.refreshToken(rawCookie, ip, userAgent, networkIp);
      this.setRefreshCookie(res, result.raw_refresh_token, result.session_id);
      return {
        access_token: result.access_token,
        expires_in: result.expires_in,
      };
    } catch (err) {
      // Blocked outside the office is not signed out: the session goes on when the person is back
      if (!(err instanceof NetworkBlockedAuthException)) this.clearRefreshCookie(res);
      mapAuthErrorToHttp(err);
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke current session and clear refresh cookie' })
  @ApiResponse({ status: 204 })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const rawCookie = req.cookies?.['pulse_rt'];
    const sessionId = req.user?.session_id;
    const { ip, userAgent } = getClientInfo(req);

    this.clearRefreshCookie(res);
    await this.authService.logout(rawCookie, sessionId, ip, userAgent);
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke all sessions for current employee' })
  @ApiResponse({ status: 204 })
  async logoutAll(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const empId = req.user!.emp_id;
    const { ip, userAgent } = getClientInfo(req);

    this.clearRefreshCookie(res);
    await this.authService.logoutAll(empId, ip, userAgent);
  }

  @Get('me')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get profile information of authenticated user' })
  @ApiResponse({ status: 200, type: MeResponseDto })
  async getMe(@Req() req: Request): Promise<MeResponseDto> {
    const empId = req.user!.emp_id;
    try {
      return await this.authService.getMe(empId);
    } catch (err) {
      mapAuthErrorToHttp(err);
    }
  }

  @Post('password/change')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change password and revoke all other sessions' })
  @ApiResponse({ status: 204 })
  async changePassword(
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
  ): Promise<void> {
    const empId = req.user!.emp_id;
    const sessionId = req.user!.session_id;
    const { ip, userAgent } = getClientInfo(req);

    try {
      await this.authService.changePassword(
        empId,
        sessionId,
        dto.current_password,
        dto.new_password,
        ip,
        userAgent,
      );
    } catch (err) {
      mapAuthErrorToHttp(err);
    }
  }

  @Post('password/forgot')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  @ApiOperation({ summary: 'Request password reset code (always returns 202)' })
  @ApiResponse({ status: 202, type: ForgotPasswordResponseDto })
  async forgotPassword(
    @Body() dto: ForgotPasswordDto,
    @Req() req: Request,
  ): Promise<ForgotPasswordResponseDto> {
    const { ip, userAgent } = getClientInfo(req);
    try {
      return await this.authService.forgotPassword(dto.email, ip, userAgent);
    } catch (err) {
      mapAuthErrorToHttp(err);
    }
  }

  @Post('password/reset')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Reset password using email OTP and revoke all sessions' })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 400, description: 'Invalid email or reset code' })
  async resetPassword(
    @Body() dto: ResetPasswordDto,
    @Req() req: Request,
  ): Promise<void> {
    const { ip, userAgent } = getClientInfo(req);
    try {
      await this.authService.resetPassword(dto.email, dto.code, dto.new_password, ip, userAgent);
    } catch (err) {
      mapAuthErrorToHttp(err);
    }
  }
}
