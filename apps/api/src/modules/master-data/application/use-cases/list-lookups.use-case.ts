import { MasterLookupRepositoryPort, MasterLookupItem } from '../ports/master-lookup.repository.port';
import { ValidationDomainError } from '../../domain/errors/master-data.errors';

export const ALLOWED_LOOKUP_TYPES = [
  'task_type',
  'issue_type',
  'task_priority',
  'task_stage',
  'task_source',
  'bug_type',
  'bug_priority',
  'bug_status',
  'break_type',
  'project_status',
  'project_type',
  'lead_source',
  'lost_reason',
  'person_department',
  'request_type',
  'attendance_reason',
  'shift_type',
  'leave_type',
  'leave_applies_to',
  'leave_calendar_color',
  'expense_payment_mode',
  'employment_type',
  'gender',
  'blood_group',
  'deactivation_reason',
  'candidate_source',
  'job_portal',
  'notice_period',
  'probation_period',
  'candidate_stage',
  'rejection_reason',
  'addition_category',
  'deduction_category',
  'day_adjustment_reason',
  // Sales CRM masters kept by the Admin
  'service_fit',
  'designation',
  'nature_of_business',
  'document_category',
  'gidc_name',
  'gidc_phase',
  'city',
  'state',
  'country',
  'call_not_received_reason',
  // Project Tech Stack lists kept by the Admin
  'tech_frontend',
  'tech_backend',
  'tech_cloud',
  'tech_database',
];

export class ListLookupsUseCase {
  constructor(private readonly repo: MasterLookupRepositoryPort) {}

  async execute(lookupType: string): Promise<MasterLookupItem[]> {
    if (!ALLOWED_LOOKUP_TYPES.includes(lookupType)) {
      throw new ValidationDomainError(
        `Invalid lookup type "${lookupType}". Allowed: ${ALLOWED_LOOKUP_TYPES.join(', ')}`,
        'INVALID_LOOKUP_TYPE',
        'type',
      );
    }
    return this.repo.getAll(lookupType);
  }
}
