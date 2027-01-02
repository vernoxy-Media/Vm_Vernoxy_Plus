import { SalesActor } from '../ports/sales-access-policy.port';
import { LeadWorkContext } from '../ports/sales-work.repository.port';
import { ConflictSalesError, ForbiddenSalesError, NotFoundSalesError } from '../../domain/errors/sales.errors';
import { canWorkOnLead } from '../../domain/services/lead-workflow.service';

export function assertLeadFound(lead: LeadWorkContext | null): LeadWorkContext {
  if (!lead) throw new NotFoundSalesError('Lead not found', 'LEAD_NOT_FOUND', 'id');
  return lead;
}

/** Only the Lead By user or the Admin works on a lead. */
export function assertCanWork(lead: LeadWorkContext, actor: SalesActor): void {
  if (!canWorkOnLead({ lead_by_id: lead.lead_by_id }, actor)) {
    throw new ForbiddenSalesError('Only the Lead By user or the Admin can work on this lead.');
  }
}

/**
 * Who may open a lead: the same people who see it in the lead list (the Lead By user and the Admin), and whoever has a
 * follow-up on it, because they need the lead to do that follow-up.
 */
export async function assertCanViewLead(
  lead: { lead_id: number; lead_by_id: number | null },
  actor: SalesActor,
  repo: { hasFollowUpOnLead(leadId: number, empId: number): Promise<boolean> },
): Promise<void> {
  if (canWorkOnLead({ lead_by_id: lead.lead_by_id }, actor)) return;
  if (await repo.hasFollowUpOnLead(lead.lead_id, actor.emp_id)) return;
  throw new ForbiddenSalesError('You can open only your own leads. Ask the Lead By user or the Admin.');
}

/** A Converted lead is read-only (BFD section 9). */
export function assertNotLocked(lead: LeadWorkContext): void {
  if (lead.stage === 'Converted') {
    throw new ConflictSalesError('This lead is converted to a client and is read-only.', 'LEAD_LOCKED');
  }
}
