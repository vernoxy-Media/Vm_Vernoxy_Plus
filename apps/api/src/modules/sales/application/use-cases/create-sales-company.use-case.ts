import {
  SalesCompanyRepositoryPort,
  SalesCompanyDetail,
} from '../ports/sales-company.repository.port';
import { SalesActor } from '../ports/sales-access-policy.port';
import {
  FieldValidationError,
  DuplicateCompanyError,
  ForbiddenSalesError,
  NotFoundSalesError,
} from '../../domain/errors/sales.errors';
import { applyCompanyDefaults, validateCompany } from '../../domain/services/company-validator.service';
import { mergeCompanyFields, mergeContact } from '../../domain/services/company-input.service';
import { canEditSalesCompany } from '../../domain/services/company-duplicate.service';
import {
  computeCompanyDiff,
  IncomingContactEntry,
  MergeMode,
  planCompanyMerge,
} from '../../domain/services/company-merge.service';

export interface CreateSalesCompanyInput {
  company: Record<string, unknown>;
  contact?: Record<string, unknown>;
  extra_contacts?: IncomingContactEntry[];
  /** The user confirmed "This is a different company" after a duplicate warning. */
  confirm_duplicate?: boolean;
  /** Merge into an existing company instead of creating a new one. */
  merge_mode?: MergeMode;
  target_company_id?: number;
  actor_emp_id: number;
  actor?: Pick<SalesActor, 'emp_id' | 'is_admin' | 'is_sales'>;
}

function explicitNonBlankKeys(raw: Record<string, unknown>): Set<string> {
  const keys = new Set<string>();
  for (const [k, v] of Object.entries(raw)) {
    if (v !== undefined && v !== null && !(typeof v === 'string' && v.trim() === '')) {
      keys.add(k);
    }
  }
  return keys;
}

export class CreateSalesCompanyUseCase {
  constructor(private readonly repo: SalesCompanyRepositoryPort) {}

  async execute(input: CreateSalesCompanyInput): Promise<SalesCompanyDetail & { duplicate_confirmed: boolean }> {
    const fields = applyCompanyDefaults(mergeCompanyFields(null, input.company));
    const contact = mergeContact(null, input.contact);

    const errors = validateCompany(fields, contact);
    if (errors.length > 0) throw new FieldValidationError(errors);

    const explicitKeys = explicitNonBlankKeys(input.company);
    const incoming = {
      fields,
      explicitKeys,
      contact: contact.name || contact.mobile || contact.email || contact.designation ? contact : null,
      extraContacts: input.extra_contacts,
    };

    const matches = await this.repo.findDuplicates({
      name: fields.name,
      city: fields.city,
      mobile: contact.mobile,
      email: contact.email,
    });

    const canEdit = input.actor ? canEditSalesCompany(input.actor) : true;

    if (input.merge_mode) {
      if (!canEdit) {
        throw new ForbiddenSalesError('You do not have permission to edit existing companies.');
      }
      const targetId = input.target_company_id ?? matches[0]?.company_id;
      if (!targetId) {
        throw new NotFoundSalesError('Matching company not found.', 'COMPANY_NOT_FOUND', 'company_id');
      }
      const existing = await this.repo.getDetail(targetId);
      if (!existing) {
        throw new NotFoundSalesError('Matching company not found.', 'COMPANY_NOT_FOUND', 'company_id');
      }
      const plan = planCompanyMerge(existing, incoming, input.merge_mode);
      if (this.repo.mergeCompany) {
        await this.repo.mergeCompany({
          company_id: targetId,
          plan,
          actor_emp_id: input.actor_emp_id,
          mode: input.merge_mode,
        });
      }
      const updated = await this.repo.getDetail(targetId);
      if (!updated) throw new Error('Company was updated but could not be read back');
      return { ...updated, duplicate_confirmed: false };
    }

    if (matches.length > 0 && !input.confirm_duplicate) {
      const first = await this.repo.getDetail(matches[0].company_id);
      const enriched = matches.map((m, idx) =>
        idx === 0 && first ? { ...m, diffs: computeCompanyDiff(first, incoming) } : m,
      );
      throw new DuplicateCompanyError(enriched, canEdit);
    }

    const created = await this.repo.create({
      fields,
      contact,
      actor_emp_id: input.actor_emp_id,
      confirmed_duplicates: input.confirm_duplicate ? matches : [],
    });

    const detail = await this.repo.getDetail(created.company_id);
    if (!detail) throw new Error('Company was created but could not be read back');
    return { ...detail, duplicate_confirmed: input.confirm_duplicate === true && matches.length > 0 };
  }
}
