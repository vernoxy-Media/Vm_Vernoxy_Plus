import { SalesLeadRepositoryPort, LeadDetail, LeadMasters } from '../ports/sales-lead.repository.port';
import { SalesActor } from '../ports/sales-access-policy.port';
import { NotFoundSalesError } from '../../domain/errors/sales.errors';
import { assertCanViewLead } from './lead-guards';

export class GetLeadUseCase {
  constructor(private readonly repo: SalesLeadRepositoryPort) {}

  /** Pass the actor when a person asks for the lead; only calls that already checked the person leave it out. */
  async execute(leadId: number, actor?: SalesActor, now: Date = new Date()): Promise<LeadDetail> {
    const detail = await this.repo.getDetail(leadId, now);
    if (!detail) throw new NotFoundSalesError('Lead not found', 'LEAD_NOT_FOUND', 'id');
    if (actor) await assertCanViewLead({ lead_id: leadId, lead_by_id: detail.lead_by?.emp_id ?? null }, actor, this.repo);
    return detail;
  }
}

export class GetLeadMastersUseCase {
  constructor(private readonly repo: SalesLeadRepositoryPort) {}

  execute(): Promise<LeadMasters> {
    return this.repo.getMasters();
  }
}
