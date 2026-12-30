import { SalesActor } from '../ports/sales-access-policy.port';

/** May this person create campaigns and manage their own: the Admin, or a holder of the "Can manage campaigns" right. */
export const canManageCampaigns = (actor: SalesActor): boolean => actor.is_admin || actor.can_manage_campaigns === true;

/** The Admin manages every campaign; a Campaign Manager only the ones that are theirs. */
export const canManageCampaign = (actor: SalesActor, managerEmpId: number | null): boolean =>
  actor.is_admin || (actor.can_manage_campaigns === true && managerEmpId === actor.emp_id);

/** May this person open the Campaign Management screens at all. */
export const canOpenCampaigns = (actor: SalesActor): boolean => canManageCampaigns(actor) || actor.is_sales;
