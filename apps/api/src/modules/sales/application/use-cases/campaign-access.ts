import { ConflictSalesError, ForbiddenSalesError, NotFoundSalesError } from '../../domain/errors/sales.errors';
import { SalesActor } from '../ports/sales-access-policy.port';
import type { CampaignCompanyContext, SalesCampaignRepositoryPort } from '../ports/sales-campaign.repository.port';

/** May this person create campaigns and manage their own: the Admin, or a holder of the "Can manage campaigns" right. */
export const canManageCampaigns = (actor: SalesActor): boolean => actor.is_admin || actor.can_manage_campaigns === true;

/** The Admin manages every campaign; a Campaign Manager only the ones that are theirs. */
export const canManageCampaign = (actor: SalesActor, managerEmpId: number | null): boolean =>
  actor.is_admin || (actor.can_manage_campaigns === true && managerEmpId === actor.emp_id);

/** May this person open the Campaign Management screens at all. */
export const canOpenCampaigns = (actor: SalesActor): boolean => canManageCampaigns(actor) || actor.is_sales;

/** The company in the campaign, when this person manages the campaign or has the company assigned. */
export async function openCampaignCompany(
  campaigns: SalesCampaignRepositoryPort,
  campaignId: number,
  campaignCompanyId: number,
  actor: SalesActor,
): Promise<CampaignCompanyContext & { manages: boolean }> {
  const ctx = await campaigns.getCampaignCompany(campaignId, campaignCompanyId);
  if (!ctx) throw new NotFoundSalesError('This company is not in the campaign.', 'CAMPAIGN_COMPANY_NOT_FOUND');
  const manages = canManageCampaign(actor, ctx.manager_emp_id);
  if (!manages && ctx.campaign_status === 'Draft') throw new NotFoundSalesError('This campaign was not found.', 'CAMPAIGN_NOT_FOUND');
  if (!manages && ctx.assigned_to !== actor.emp_id) throw new ForbiddenSalesError('This company is assigned to someone else.');
  return { ...ctx, manages };
}

export function requireActiveCampaign(ctx: CampaignCompanyContext, what: string): void {
  if (ctx.campaign_status !== 'Active') {
    throw new ConflictSalesError(`This campaign is ${ctx.campaign_status.toLowerCase()}, so ${what} now.`, 'CAMPAIGN_NOT_ACTIVE');
  }
}
