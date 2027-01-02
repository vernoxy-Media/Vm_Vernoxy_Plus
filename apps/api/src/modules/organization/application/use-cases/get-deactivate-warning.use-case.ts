import { EmployeeRepositoryPort, OpenWork } from '../ports/employee.repository.port';
import { NotFoundDomainError } from '../../domain/errors/organization.errors';

export interface DeactivateWarningResult {
  open_work: OpenWork;
  direct_reports_count: number;
  direct_reports: Array<{
    emp_id: number;
    name: string;
    email: string;
  }>;
}

export class GetDeactivateWarningUseCase {
  constructor(private readonly employeeRepo: EmployeeRepositoryPort) {}

  async execute(empId: number): Promise<DeactivateWarningResult> {
    const employee = await this.employeeRepo.findById(empId);
    if (!employee) {
      throw new NotFoundDomainError('Employee', empId);
    }

    const [directReports, openWork] = await Promise.all([this.employeeRepo.getDirectReports(empId), this.employeeRepo.getOpenWork(empId)]);
    return {
      direct_reports_count: directReports.length,
      direct_reports: directReports,
      open_work: openWork,
    };
  }
}
