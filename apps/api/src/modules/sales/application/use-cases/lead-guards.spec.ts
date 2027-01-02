import { ForbiddenSalesError } from '../../domain/errors/sales.errors';
import type { SalesActor } from '../ports/sales-access-policy.port';
import { tallyRows } from './import.use-cases';
import { assertCanViewLead } from './lead-guards';

const actor = (emp_id: number, is_admin = false) => ({ emp_id, is_admin, role: is_admin ? 'admin' : 'sales_user' }) as unknown as SalesActor;
const repo = (has: boolean) => ({ hasFollowUpOnLead: jest.fn().mockResolvedValue(has) });
const lead = { lead_id: 5, lead_by_id: 10 };

describe('assertCanViewLead', () => {
  it('lets the Lead By user open the lead without asking for follow-ups', async () => {
    const r = repo(false);
    await expect(assertCanViewLead(lead, actor(10), r)).resolves.toBeUndefined();
    expect(r.hasFollowUpOnLead).not.toHaveBeenCalled();
  });

  it('lets somebody with a follow-up on the lead open it', async () => {
    await expect(assertCanViewLead(lead, actor(11), repo(true))).resolves.toBeUndefined();
  });

  it('refuses everybody else', async () => {
    await expect(assertCanViewLead(lead, actor(11), repo(false))).rejects.toBeInstanceOf(ForbiddenSalesError);
  });
});

describe('tallyRows', () => {
  it('counts every row once and keeps combined rows apart, so the numbers add up to the file', () => {
    const rows = [{ status: 'created' }, { status: 'created', message: 'Combined with row 2' }, { status: 'error' }, { status: 'skipped' }, { status: 'failed' }, { status: 'updated' }];
    const t = tallyRows(rows as Parameters<typeof tallyRows>[0]);
    expect(t).toEqual({ created: 1, combined: 1, errors: 1, skipped: 1, failed: 1, updated: 1 });
    expect(Object.values(t).reduce((a, b) => a + b, 0)).toBe(rows.length);
  });
});
