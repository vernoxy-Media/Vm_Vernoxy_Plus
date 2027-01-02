import { LeadStatusUseCases } from './lead-status.use-cases';
import { SalesReportUseCases } from './sales-report.use-cases';
import { SalesActor } from '../ports/sales-access-policy.port';
import { ConflictSalesError, FieldValidationError, ForbiddenSalesError } from '../../domain/errors/sales.errors';

const owner: SalesActor = { emp_id: 5, is_admin: false, is_sales: true };
const other: SalesActor = { emp_id: 6, is_admin: false, is_sales: true };
const admin: SalesActor = { emp_id: 1, is_admin: true, is_sales: false };
const now = new Date('2027-01-02T10:00:00Z');

function setup(stage = 'Qualified') {
  const work = {
    getLeadForWork: jest.fn().mockResolvedValue({ lead_id: 7, lead_by_id: 5, stage }),
    getLeadDeal: jest.fn().mockResolvedValue({ expected_value: 1000, expected_close_date: '2027-02-01' }),
    updateLeadDeal: jest.fn().mockResolvedValue(undefined),
  };
  return { work, uc: new LeadStatusUseCases(work as never, {} as never, {} as never) };
}

describe('deal of a lead', () => {
  it('is changed by the lead owner or the admin, and says what changed', async () => {
    const { work, uc } = setup();
    await expect(uc.updateDeal(7, { expected_value: 250000 }, owner, now)).resolves.toEqual({ expected_value: 250000, expected_close_date: '2027-02-01' });
    expect(work.updateLeadDeal).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Deal value changed', actor_emp_id: 5 }));
    await uc.updateDeal(7, { expected_value: null, expected_close_date: null }, admin, now);
    expect(work.updateLeadDeal).toHaveBeenLastCalledWith(expect.objectContaining({ summary: 'Deal value and Expected close date changed' }));
  });

  it('writes nothing when nothing changed', async () => {
    const { work, uc } = setup();
    await uc.updateDeal(7, { expected_value: 1000 }, owner, now);
    expect(work.updateLeadDeal).not.toHaveBeenCalled();
  });

  it('is refused for somebody else, for a won lead and for wrong values', async () => {
    const { work, uc } = setup();
    await expect(uc.updateDeal(7, { expected_value: 1 }, other, now)).rejects.toBeInstanceOf(ForbiddenSalesError);
    await expect(uc.updateDeal(7, { expected_value: -1 }, owner, now)).rejects.toBeInstanceOf(FieldValidationError);
    await expect(setup('Converted').uc.updateDeal(7, { expected_value: 1 }, owner, now)).rejects.toBeInstanceOf(ConflictSalesError);
    expect(work.updateLeadDeal).not.toHaveBeenCalled();
  });
});

describe('export of the sales reports', () => {
  it('needs the export right, before any data is read', async () => {
    const repo = { callAttempts: jest.fn() };
    const rights = { require: jest.fn().mockRejectedValue(new ForbiddenSalesError('no right')) };
    const uc = new SalesReportUseCases(repo as never, {} as never, rights as never);
    await expect(uc.exportCompanyCalls({}, {} as never, owner)).rejects.toBeInstanceOf(ForbiddenSalesError);
    await expect(uc.exportSummary({}, owner)).rejects.toBeInstanceOf(ForbiddenSalesError);
    expect(rights.require).toHaveBeenCalledWith(owner, 'export');
    expect(repo.callAttempts).not.toHaveBeenCalled();
  });
});
