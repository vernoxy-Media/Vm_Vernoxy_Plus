import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { LicenseAdminGuard, LicenseManagerGuard } from './license-manager.guard';

const ADMIN = 1;
const MANAGER = 2;
const EMPLOYEE = 3;
const policy = { canManageOrganization: async (id: number) => id === ADMIN } as any;
const settings = { isEmployeeManager: async (id: number) => id === MANAGER } as any;
const as = (empId?: number) => ({ switchToHttp: () => ({ getRequest: () => ({ user: empId ? { emp_id: empId } : undefined }) }) }) as unknown as ExecutionContext;

describe('license access', () => {
  const manager = new LicenseManagerGuard(policy, settings);
  const admin = new LicenseAdminGuard(policy);

  it('lets an Admin and a License Manager open the register', async () => {
    await expect(manager.canActivate(as(ADMIN))).resolves.toBe(true);
    await expect(manager.canActivate(as(MANAGER))).resolves.toBe(true);
  });
  it('keeps every other employee out', async () => {
    await expect(manager.canActivate(as(EMPLOYEE))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(manager.canActivate(as())).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('lets only an Admin change who the managers are', async () => {
    await expect(admin.canActivate(as(ADMIN))).resolves.toBe(true);
    await expect(admin.canActivate(as(MANAGER))).rejects.toBeInstanceOf(ForbiddenException);
  });
});
