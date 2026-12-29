import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EmployeeDocumentService } from './employee-document.service';

describe('EmployeeDocumentService (Internship Confirmation Template Selection)', () => {
  function makePrismaMock() {
    return {
      $queryRaw: jest.fn(),
      $executeRaw: jest.fn().mockResolvedValue(1),
    } as any;
  }

  const baseEmployeeRow = {
    emp_id: 12,
    employee_code: 'EMP-0012',
    name: 'Riya Shah',
    address: 'Surat, Gujarat',
    joining_date: '2026-07-01T00:00:00.000Z',
    shift: 'Morning (10:00 AM - 06:00 PM)',
    probation_period: '3 Months',
    status: 'Onboarding',
    role_name: 'Software Intern',
    primary_dep_name: 'Engineering',
    manager_name: 'Krishna',
    salary: 15000,
    pf: 0,
  };

  it('throws BadRequestException when template_id is missing for internship_confirmation', async () => {
    const prisma = makePrismaMock();
    prisma.$queryRaw
      .mockResolvedValueOnce([baseEmployeeRow]) // employee
      .mockResolvedValueOnce([{ name: 'Engineering' }]); // departments

    const service = new EmployeeDocumentService(prisma);

    await expect(
      service.generateDraft(12, { document_type: 'internship_confirmation' }, 1),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when template_id does not exist or is deleted', async () => {
    const prisma = makePrismaMock();
    prisma.$queryRaw
      .mockResolvedValueOnce([baseEmployeeRow])
      .mockResolvedValueOnce([{ name: 'Engineering' }])
      .mockResolvedValueOnce([]); // template lookup empty

    const service = new EmployeeDocumentService(prisma);

    await expect(
      service.generateDraft(
        12,
        { document_type: 'internship_confirmation', template_id: 999 },
        1,
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('throws BadRequestException when template_id is inactive', async () => {
    const prisma = makePrismaMock();
    prisma.$queryRaw
      .mockResolvedValueOnce([baseEmployeeRow])
      .mockResolvedValueOnce([{ name: 'Engineering' }])
      .mockResolvedValueOnce([
        {
          template_id: 5,
          name: 'Inactive Intern Template',
          document_type: 'internship_confirmation',
          is_active: false,
          content_html: '<p>Inactive</p>',
        },
      ]);

    const service = new EmployeeDocumentService(prisma);

    await expect(
      service.generateDraft(
        12,
        { document_type: 'internship_confirmation', template_id: 5 },
        1,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws BadRequestException when template_id belongs to another document type', async () => {
    const prisma = makePrismaMock();
    prisma.$queryRaw
      .mockResolvedValueOnce([baseEmployeeRow])
      .mockResolvedValueOnce([{ name: 'Engineering' }])
      .mockResolvedValueOnce([
        {
          template_id: 2,
          name: 'Offer Letter Standard',
          document_type: 'offer_letter',
          is_active: true,
          content_html: '<p>Offer</p>',
        },
      ]);

    const service = new EmployeeDocumentService(prisma);

    await expect(
      service.generateDraft(
        12,
        { document_type: 'internship_confirmation', template_id: 2 },
        1,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('renders selected template B with employee placeholders and saves draft for non-issued row', async () => {
    const prisma = makePrismaMock();
    const templateB = {
      template_id: 22,
      name: 'Internship Confirmation B',
      document_type: 'internship_confirmation',
      is_active: true,
      content_html:
        '<div class="layout-b">{{employee_name}} | {{employee_code}} | {{employee_address}} | {{designation}} | {{department}} | {{joining_date}} | {{reporting_manager}} | {{shift}}</div>',
    };

    const existingDoc = {
      doc_id: 100,
      emp_id: 12,
      category: 'given_to_employee',
      document_type: 'internship_confirmation',
      title: 'Internship Confirmation Letter',
      is_ticked: true,
      status: 'draft',
      draft_content: '<div class="layout-b">...</div>',
      template_id: 22,
      template_name: 'Internship Confirmation B',
      created_at: '2026-12-28T00:00:00.000Z',
    };

    prisma.$queryRaw
      .mockResolvedValueOnce([baseEmployeeRow]) // employee
      .mockResolvedValueOnce([{ name: 'Engineering' }]) // departments
      .mockResolvedValueOnce([templateB]) // template by id
      .mockResolvedValueOnce([{ college_name: 'VNSGU' }]) // candidate college_name
      .mockResolvedValueOnce([{ status: 'not_ticked' }]) // current doc status
      // getEmployeeDocuments(12):
      .mockResolvedValueOnce([{ emp_id: 12, status: 'Onboarding' }])
      .mockResolvedValueOnce([existingDoc])
      // PREDEFINED_DOCS inserts for missing docs (16 other predefined docs)
      .mockResolvedValue([existingDoc]);

    const service = new EmployeeDocumentService(prisma);

    const res = await service.generateDraft(
      12,
      { document_type: 'internship_confirmation', template_id: 22 },
      1,
    );

    expect(res.draft_content).toContain('class="layout-b"');
    expect(res.draft_content).toContain('Riya Shah');
    expect(res.draft_content).toContain('EMP-0012');
    expect(res.draft_content).toContain('Surat, Gujarat');
    expect(res.draft_content).toContain('Software Intern');
    expect(res.draft_content).toContain('Engineering');
    expect(res.draft_content).toContain('Krishna');
    expect(res.draft_content).toContain('Morning (10:00 AM - 06:00 PM)');
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    expect(res.document.template_name).toBe('Internship Confirmation B');
  });

  it('does not overwrite an already issued document during generateDraft until finalizeDraft', async () => {
    const prisma = makePrismaMock();
    const templateB = {
      template_id: 22,
      name: 'Internship Confirmation B',
      document_type: 'internship_confirmation',
      is_active: true,
      content_html: '<div class="layout-b">{{employee_name}}</div>',
    };
    const issuedDoc = {
      doc_id: 100,
      emp_id: 12,
      category: 'given_to_employee',
      document_type: 'internship_confirmation',
      title: 'Internship Confirmation Letter',
      is_ticked: true,
      status: 'issued',
      draft_content: '<div class="layout-a">Original Issued</div>',
      template_id: 11,
      template_name: 'Internship Confirmation A',
      created_at: '2026-12-28T00:00:00.000Z',
    };

    prisma.$queryRaw
      .mockResolvedValueOnce([baseEmployeeRow])
      .mockResolvedValueOnce([{ name: 'Engineering' }])
      .mockResolvedValueOnce([templateB])
      .mockResolvedValueOnce([{ college_name: 'VNSGU' }])
      .mockResolvedValueOnce([{ status: 'issued' }]) // already issued!
      .mockResolvedValueOnce([{ emp_id: 12, status: 'Onboarding' }])
      .mockResolvedValueOnce([issuedDoc])
      .mockResolvedValue([issuedDoc]);

    const service = new EmployeeDocumentService(prisma);

    const res = await service.generateDraft(
      12,
      { document_type: 'internship_confirmation', template_id: 22 },
      1,
    );

    expect(res.draft_content).toContain('class="layout-b"');
    // Must NOT update employee_documents while status is 'issued'
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
    expect(res.document.status).toBe('issued');
    expect(res.document.template_id).toBe(11);
  });
});
