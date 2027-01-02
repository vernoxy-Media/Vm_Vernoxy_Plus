import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { Request } from 'express';
import { ACCESS_POLICY_TOKEN, AccessPolicy } from '../../../auth/public-api';
import { LicenseSettingsService } from '../../application/services/license-settings.service';

const forbidden = (detail: string) =>
  new ForbiddenException({ type: 'about:blank', title: 'Forbidden', status: 403, code: 'FORBIDDEN', detail });

/** The software register, its costs and license keys: only for Admins and the people set as License Managers. */
@Injectable()
export class LicenseManagerGuard implements CanActivate {
  constructor(
    @Inject(ACCESS_POLICY_TOKEN) private readonly accessPolicy: AccessPolicy,
    private readonly settings: LicenseSettingsService,
  ) {}

  /** Also answers the web app, which shows other employees only their own software. */
  async canManage(empId: number | undefined): Promise<boolean> {
    if (!empId) return false;
    return (await this.accessPolicy.canManageOrganization(empId)) || (await this.settings.isEmployeeManager(empId));
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const empId = context.switchToHttp().getRequest<Request>().user?.emp_id;
    if (!(await this.canManage(empId))) throw forbidden('Only an Admin or a License Manager can do this.');
    return true;
  }
}

/** Who the License Managers are is the Admin's decision, so a manager cannot appoint another one. */
@Injectable()
export class LicenseAdminGuard implements CanActivate {
  constructor(@Inject(ACCESS_POLICY_TOKEN) private readonly accessPolicy: AccessPolicy) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const empId = context.switchToHttp().getRequest<Request>().user?.emp_id;
    if (!empId || !(await this.accessPolicy.canManageOrganization(empId))) throw forbidden('Only an Admin can do this.');
    return true;
  }
}
