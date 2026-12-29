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

  it('lists only active, non-deleted salary_slip templates with sample_preview_html', async () => {
    const { service, prisma } = makeService();
    prisma.document_templates.findMany.mockResolvedValueOnce([
      {
        template_id: 2,
        code: 'tpl_salary_slip_b',
        name: 'Template B',
        purpose: 'Monthly salary slip',
        description: null,
        content_html: '<section class="tpl-b">{{employee_name}} - {{net_pay}}</section>',
      },
    ]);

    const res = await service.listSalarySlipTemplates();
    expect(prisma.document_templates.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          document_type: 'salary_slip',
          is_active: true,
          deleted_at: null,
        },
      }),
    );
    expect(res).toHaveLength(1);
    expect(res[0].name).toBe('Template B');
    expect(res[0].sample_preview_html).toContain('tpl-b');
    expect(res[0].sample_preview_html).toContain('Aarav Patel');
  });

  it('rejects generateSalarySlips when template_id is missing or invalid without falling back', async () => {
    const { service, prisma } = makeService();
    prisma.$queryRaw.mockResolvedValue([{ payroll_run_id: 1, status: 'LOCKED' }]);

    await expect(
      service.generateSalarySlips(2026, 12, 1, {} as any),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.generateSalarySlips(2026, 12, 1, { template_id: 0 }),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.document_templates.findFirst).not.toHaveBeenCalled();
  });

  it('uses Template B layout for one and for many employees with all placeholders filled', async () => {
    const { service, prisma } = makeService();
    const emp1 = {
      payroll_employee_id: 11,
      emp_id: 42,
      employee_name: 'Aarav Patel',
      employee_code: 'EMP-0042',
      role_name: 'Developer',
      department_names: 'Engineering',
      paid_days: 30,
      total_working_days: 31,
      present_days: 28,
      lop_days: 1,
      bank_name: 'HDFC',
      account_number: '1234567890',
      basic_salary: 40000,
      ot_amount: 0,
      ot_hours: 0,
      total_additions: 0,
      employee_pf: 1800,
      total_deductions: 0,
      gross_earnings: 40000,
      total_salary: 38200,
    };
    const emp2 = {
      ...emp1,
      payroll_employee_id: 12,
      emp_id: 43,
      employee_name: 'Riya Shah',
      employee_code: 'EMP-0043',
      total_salary: 48200,
    };

    prisma.$queryRaw
      .mockResolvedValueOnce([{ payroll_run_id: 5, status: 'LOCKED' }])
      .mockResolvedValueOnce([emp1, emp2])
      .mockResolvedValueOnce([]) // existingSlips emp1
      .mockResolvedValueOnce([]) // adjustments emp1
      .mockResolvedValueOnce([]) // existingSlips emp2
      .mockResolvedValueOnce([]); // adjustments emp2

    prisma.document_templates.findFirst.mockResolvedValueOnce({
      template_id: 12,
      name: 'Template B',
      content_html:
        '<div class="template-b">{{full_name}} ({{employee_code}}) - {{net_pay}} - {{net_pay_words}} - {{issue_date}}</div>',
    });

    const res = await service.generateSalarySlips(2026, 12, 1, {
      template_id: 12,
    });

    expect(res.generated_count).toBe(2);
    expect(res.template_id).toBe(12);
    expect(res.template_name).toBe('Template B');
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(2);
    const firstInsertValues = JSON.stringify(prisma.$executeRaw.mock.calls[0]);
    const secondInsertValues = JSON.stringify(prisma.$executeRaw.mock.calls[1]);
    expect(firstInsertValues).toContain('template-b');
    expect(firstInsertValues).toContain('Aarav Patel');
    expect(firstInsertValues).toContain('Thirty Eight Thousand Two Hundred Rupees Only');
    expect(secondInsertValues).toContain('template-b');
    expect(secondInsertValues).toContain('Riya Shah');
  });

  it('keeps old slips without a template viewable without falling back to another template', async () => {
    const { service, prisma } = makeService();
    const legacySnapshot = {
      company: { name: 'Vernoxy' },
      slip: { slip_number: 'SLIP-202611-0042', revision_number: 1, status: 'RELEASED' },
      employee: { emp_id: 42, name: 'Aarav Patel' },
      attendance: { paid_days: 30 },
      earnings: [{ label: 'Basic Salary', amount: 40000 }],
      deductions: [],
      totals: { net_salary: 40000 },
    };

    prisma.$queryRaw
      .mockResolvedValueOnce([{ payroll_run_id: 4, status: 'PAID' }])
      .mockResolvedValueOnce([{ payroll_employee_id: 10, emp_id: 42 }])
      .mockResolvedValueOnce([
        {
          slip_number: 'SLIP-202611-0042',
          revision_number: 1,
          status: 'RELEASED',
          template_id: null,
          template_name: null,
          rendered_html: null,
          snapshot_data: legacySnapshot,
        },
      ]);

    const res = await service.getEmployeeSalarySlip(2026, 11, 42);
    expect(res.slip.rendered_html).toBeNull();
    expect(res.slip.template_id).toBeNull();
    expect(prisma.document_templates.findFirst).not.toHaveBeenCalled();
  });
});
