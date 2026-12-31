import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { SALES_ACCESS_POLICY_PORT_TOKEN, SalesAccessPolicyPort } from '../../application/ports/sales-access-policy.port';
import { canOpenCampaigns } from '../../application/use-cases/campaign-access';
import type { SalesRequest } from './sales-access.guard';

/**
 * The campaign screens only: Sales, Admins, and people outside Sales who hold the "Can manage campaigns" right
 * (for example a Project Manager). The rest of the Sales module stays behind SalesAccessGuard. Run after JwtAuthGuard.
 */
@Injectable()
export class CampaignAccessGuard implements CanActivate {
  constructor(@Inject(SALES_ACCESS_POLICY_PORT_TOKEN) private readonly policy: SalesAccessPolicyPort) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SalesRequest>();
    const actor = request.user?.emp_id ? await this.policy.getActor(request.user.emp_id) : null;
    if (!actor || !canOpenCampaigns(actor)) {
      throw new ForbiddenException({ type: 'about:blank', title: 'Forbidden', status: 403, code: 'FORBIDDEN', detail: 'Access denied: Sales team, Campaign Manager or Admin access required' });
    }
    request.salesActor = actor;
    return true;
  }
}
