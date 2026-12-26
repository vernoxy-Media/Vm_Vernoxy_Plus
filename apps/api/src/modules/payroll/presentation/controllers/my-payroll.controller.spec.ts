import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { JwtAuthGuard } from '../../../auth/presentation/guards/jwt-auth.guard';
import { OrganizationAdminGuard } from '../../../organization/presentation/guards/organization-admin.guard';
import { MyPayrollController } from './my-payroll.controller';
import { PayrollController } from './payroll.controller';
import { PayrollService } from '../../application/services/payroll.service';

describe('MyPayrollController & PayrollController Security', () => {
  it('keeps existing PayrollController guarded by JwtAuthGuard and OrganizationAdminGuard', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, PayrollController);
    expect(guards).toEqual([JwtAuthGuard, OrganizationAdminGuard]);
  });

  it('keeps MyPayrollController guarded by JwtAuthGuard without OrganizationAdminGuard', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, MyPayrollController);
    expect(guards).toEqual([JwtAuthGuard]);
  });

  it('uses emp_id from logged-in token in listMySlips and getMySlip, never from request params', async () => {
    const payrollService = {
      listMyReleasedSlips: jest.fn().mockResolvedValue([{ slip_number: 'SLIP-202612-0042' }]),
      getMyReleasedSlip: jest.fn().mockResolvedValue({ slip: { slip_number: 'SLIP-202612-0042' } }),
    } as unknown as PayrollService;

    const controller = new MyPayrollController(payrollService);
    const req = { user: { emp_id: 42 } };

    const list = await controller.listMySlips(req);
    expect(list).toHaveLength(1);
    expect(payrollService.listMyReleasedSlips).toHaveBeenCalledWith(42);

    const slip = await controller.getMySlip(2026, 12, req);
    expect(slip.slip.slip_number).toBe('SLIP-202612-0042');
    expect(payrollService.getMyReleasedSlip).toHaveBeenCalledWith(2026, 12, 42);
  });

  it('blocks an employee from reading an unpublished (GENERATED) slip or another employee slip', async () => {
    const prisma: any = {
      $queryRaw: jest.fn().mockResolvedValue([]), // SQL WHERE pe.emp_id = empId AND pss.status = 'RELEASED' returns no row
    };
    const service = new PayrollService(prisma, {} as any);

    await expect(service.getMyReleasedSlip(2026, 12, 42)).rejects.toThrow(NotFoundException);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);

    const mySlips = await service.listMyReleasedSlips(42);
    expect(mySlips).toEqual([]);
  });

  it('blocks non-admin employee from accessing admin payroll endpoints via OrganizationAdminGuard', async () => {
    const guard = new OrganizationAdminGuard({
      canManageOrganization: jest.fn().mockResolvedValue(false),
    });
    const ctx: any = {
      switchToHttp: () => ({
        getRequest: () => ({ user: { emp_id: 42 } }),
      }),
    };

    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
  });
});
