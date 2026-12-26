import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PayrollService } from './payroll.service';

describe('PayrollService - Template Master & Self-Service Salary Slips', () => {
  const makeService = () => {
    const prisma: any = {
      $queryRaw: jest.fn(),
      $executeRaw: jest.fn().mockResolvedValue(1),
      document_templates: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
      },
    };
    const calc: any = {};
    return { service: new PayrollService(prisma, calc), prisma };
  };

  it('rejects generateSalarySlips when selected template is invalid or inactive', async () => {
    const { service, prisma } = makeService();
    prisma.$queryRaw.mockResolvedValueOnce([{ payroll_run_id: 1, status: 'LOCKED' }]);
    prisma.document_templates.findFirst.mockResolvedValueOnce(null);

    await expect(
      service.generateSalarySlips(2026, 12, 1, { template_id: 99 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('generates slips for selected emp_ids with rendered_html snapshot', async () => {
    const { service, prisma } = makeService();
    prisma.$queryRaw
      .mockResolvedValueOnce([{ payroll_run_id: 5, status: 'LOCKED' }])
      .mockResolvedValueOnce([
        {
          payroll_employee_id: 11,
          emp_id: 42,
          employee_name: 'Aarav Patel',
          employee_code: 'EMP-0042',
          role_name: 'Developer',
          department_names: 'Engineering',
          paid_days: 30,
          total_working_days: 31,
          bank_name: 'HDFC',
          account_number: '1234567890',
          basic_salary: 40000,
          ot_amount: 0,
          ot_hours: 0,
          employee_pf: 1800,
          total_deductions: 0,
          gross_earnings: 40000,
          total_salary: 38200,
        },
      ])
      .mockResolvedValueOnce([]) // existingSlips
      .mockResolvedValueOnce([]); // adjustments

    prisma.document_templates.findFirst.mockResolvedValueOnce({
      template_id: 8,
      name: 'Monthly Slip v1',
      content_html: '<div>{{employee_name}} - {{pay_period}} - {{net_pay}}</div>',
    });

    const res = await service.generateSalarySlips(2026, 12, 1, {
      template_id: 8,
      emp_ids: [42],
    });

    expect(res.generated_count).toBe(1);
    expect(res.template_id).toBe(8);
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('throws NotFoundException in getMyReleasedSlip when slip is not released for that employee', async () => {
    const { service, prisma } = makeService();
    prisma.$queryRaw.mockResolvedValueOnce([]);

    await expect(service.getMyReleasedSlip(2026, 12, 42)).rejects.toThrow(NotFoundException);
  });

  it('reports per-employee failures without silently skipping and never hard deletes unreleased slips', async () => {
    const { service, prisma } = makeService();
    prisma.$queryRaw
      .mockResolvedValueOnce([{ payroll_run_id: 5, status: 'LOCKED' }])
      .mockResolvedValueOnce([
        {
          payroll_employee_id: 11,
          emp_id: 42,
          employee_name: 'Aarav Patel',
          employee_code: 'EMP-0042',
          role_name: 'Developer',
          department_names: 'Engineering',
          paid_days: 30,
          total_working_days: 31,
          bank_name: 'HDFC',
          account_number: '1234567890',
          basic_salary: 40000,
          ot_amount: 0,
          ot_hours: 0,
          employee_pf: 1800,
          total_deductions: 0,
          gross_earnings: 40000,
          total_salary: 38200,
        },
      ])
      .mockResolvedValueOnce([{ payroll_slip_id: 100, revision_number: 1, status: 'GENERATED' }]) // existing unreleased slip
      .mockResolvedValueOnce([]); // adjustments

    prisma.document_templates.findFirst.mockResolvedValueOnce({
      template_id: 8,
      name: 'Monthly Slip v1',
      content_html: '<div>{{employee_name}}</div>',
    });

    const res = await service.generateSalarySlips(2026, 12, 1, {
      template_id: 8,
      emp_ids: [42, 999],
    });

    expect(res.generated_count).toBe(1);
    expect(res.failed_count).toBe(1);
    expect(res.failures[0].emp_id).toBe(999);
    // 1st $executeRaw = UPDATE status = REPLACED (no DELETE), 2nd $executeRaw = INSERT R2
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(2);
  });

  it('reads from saved snapshot_data in getEmployeeSalarySlip without recalculating adjustments', async () => {
    const { service, prisma } = makeService();
    const savedSnapshot = {
      company: { name: 'Vernoxy' },
      slip: { slip_number: 'SLIP-202612-0042', revision_number: 1, status: 'GENERATED' },
      employee: { emp_id: 42, name: 'Frozen Name' },
      attendance: { paid_days: 30 },
      earnings: [{ label: 'Basic Salary', amount: 40000 }],
      deductions: [],
      totals: { net_salary: 40000 },
    };

    prisma.$queryRaw
      .mockResolvedValueOnce([{ payroll_run_id: 5, status: 'LOCKED' }])
      .mockResolvedValueOnce([{ payroll_employee_id: 11, emp_id: 42 }])
      .mockResolvedValueOnce([
        {
          slip_number: 'SLIP-202612-0042',
          revision_number: 1,
          status: 'RELEASED',
          rendered_html: '<div>Frozen HTML</div>',
          snapshot_data: savedSnapshot,
        },
      ]);

    const res = await service.getEmployeeSalarySlip(2026, 12, 42);
    expect(res.employee.name).toBe('Frozen Name');
    expect(res.slip.rendered_html).toBe('<div>Frozen HTML</div>');
    expect(res.slip.status).toBe('RELEASED');
    // Only 3 queries (run, emp, slip) — never queries payroll_adjustments
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(3);
  });
});
