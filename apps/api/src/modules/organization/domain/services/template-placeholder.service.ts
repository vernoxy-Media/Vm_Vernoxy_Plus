export type PlaceholderFormat = 'text' | 'date' | 'currency' | 'number' | 'html_rows';

export interface PlaceholderDefinition {
  key: string;
  token: string;
  label: string;
  data_source: string;
  format: PlaceholderFormat;
  sample_value: string;
  /** True when the rendered value is pre-formatted safe HTML rows (not escaped again). */
  raw_html?: boolean;
}

const HR_LETTER_PLACEHOLDERS: PlaceholderDefinition[] = [
  {
    key: 'current_date',
    token: '{{current_date}}',
    label: 'Current Date',
    data_source: 'system.today',
    format: 'date',
    sample_value: '26 Dec 2026',
  },
  {
    key: 'issue_date',
    token: '{{issue_date}}',
    label: 'Issue Date',
    data_source: 'system.today',
    format: 'date',
    sample_value: '23 December 2026',
  },
  {
    key: 'full_name',
    token: '{{full_name}}',
    label: 'Full Name',
    data_source: 'employees.name',
    format: 'text',
    sample_value: 'Riya Shah',
  },
  {
    key: 'employee_name',
    token: '{{employee_name}}',
    label: 'Employee Name',
    data_source: 'employees.name',
    format: 'text',
    sample_value: 'Aarav Patel',
  },
  {
    key: 'employee_code',
    token: '{{employee_code}}',
    label: 'Employee Code',
    data_source: 'employees.employee_code',
    format: 'text',
    sample_value: 'EMP-0042',
  },
  {
    key: 'designation',
    token: '{{designation}}',
    label: 'Designation',
    data_source: 'roles.role_name',
    format: 'text',
    sample_value: 'Software Engineer',
  },
  {
    key: 'department',
    token: '{{department}}',
    label: 'Department',
    data_source: 'employee_departments -> departments.name',
    format: 'text',
    sample_value: 'Engineering',
  },
  {
    key: 'joining_date',
    token: '{{joining_date}}',
    label: 'Joining Date',
    data_source: 'employees.joining_date',
    format: 'date',
    sample_value: '01 Jan 2027',
  },
  {
    key: 'proposed_joining_date',
    token: '{{proposed_joining_date}}',
    label: 'Proposed Joining Date',
    data_source: 'draft.proposed_joining_date | employees.joining_date',
    format: 'date',
    sample_value: '01 Jan 2027',
  },
  {
    key: 'offer_valid_till_date',
    token: '{{offer_valid_till_date}}',
    label: 'Offer Valid Till Date',
    data_source: 'draft.offer_valid_till_date',
    format: 'date',
    sample_value: '10 Jan 2027',
  },
  {
    key: 'salary',
    token: '{{salary}}',
    label: 'Salary',
    data_source: 'employees.salary',
    format: 'currency',
    sample_value: '50,000',
  },
  {
    key: 'pf',
    token: '{{pf}}',
    label: 'Provident Fund',
    data_source: 'employees.pf',
    format: 'currency',
    sample_value: '1,800',
  },
  {
    key: 'employee_address',
    token: '{{employee_address}}',
    label: 'Employee Address',
    data_source: 'employees.address',
    format: 'text',
    sample_value: 'Surat, Gujarat',
  },
  {
    key: 'reporting_manager',
    token: '{{reporting_manager}}',
    label: 'Reporting Manager',
    data_source: 'employees.reporting_manager -> employees.name',
    format: 'text',
    sample_value: 'Krishna',
  },
  {
    key: 'shift',
    token: '{{shift}}',
    label: 'Shift',
    data_source: 'employees.shift',
    format: 'text',
    sample_value: 'General Shift (09:30 AM - 06:30 PM)',
  },
  {
    key: 'probation',
    token: '{{probation}}',
    label: 'Probation Period',
    data_source: 'employees.probation_period',
    format: 'text',
    sample_value: '3 Months',
  },
  {
    key: 'termination_date',
    token: '{{termination_date}}',
    label: 'Exit / Termination Date',
    data_source: 'employees.termination_date | system.today',
    format: 'date',
    sample_value: '31 Dec 2026',
  },
];

const INTERNSHIP_PLACEHOLDERS: PlaceholderDefinition[] = [
  {
    key: 'ref_no',
    token: '{{ref_no}}',
    label: 'Reference Number',
    data_source: 'system.ref_no',
    format: 'text',
    sample_value: 'VM/HR/2026/008',
  },
  {
    key: 'current_date',
    token: '{{current_date}}',
    label: 'Current Date',
    data_source: 'system.today',
    format: 'date',
    sample_value: '23 December 2026',
  },
  {
    key: 'issue_date',
    token: '{{issue_date}}',
    label: 'Issue Date',
    data_source: 'system.today',
    format: 'date',
    sample_value: '23 December 2026',
  },
  {
    key: 'full_name',
    token: '{{full_name}}',
    label: 'Full Name',
    data_source: 'employees.name',
    format: 'text',
    sample_value: 'Riya Shah',
  },
  {
    key: 'employee_name',
    token: '{{employee_name}}',
    label: 'Intern Name',
    data_source: 'employees.name',
    format: 'text',
    sample_value: 'Riya Shah',
  },
  {
    key: 'employee_code',
    token: '{{employee_code}}',
    label: 'Employee Code',
    data_source: 'employees.employee_code',
    format: 'text',
    sample_value: 'EMP-0042',
  },
  {
    key: 'designation',
    token: '{{designation}}',
    label: 'Designation',
    data_source: 'roles.role_name',
    format: 'text',
    sample_value: 'Software Intern',
  },
  {
    key: 'department',
    token: '{{department}}',
    label: 'Department',
    data_source: 'employee_departments -> departments.name',
    format: 'text',
    sample_value: 'Engineering',
  },
  {
    key: 'start_date',
    token: '{{start_date}}',
    label: 'Internship Start Date',
    data_source: 'employees.joining_date',
    format: 'date',
    sample_value: '01 Jul 2026',
  },
  {
    key: 'joining_date',
    token: '{{joining_date}}',
    label: 'Joining / Start Date',
    data_source: 'employees.joining_date',
    format: 'date',
    sample_value: '01 Jul 2026',
  },
  {
    key: 'end_date',
    token: '{{end_date}}',
    label: 'Internship End Date',
    data_source: 'employees.termination_date | employees.probation_end_date | system.today',
    format: 'date',
    sample_value: '31 Dec 2026',
  },
  {
    key: 'termination_date',
    token: '{{termination_date}}',
    label: 'Completion / End Date',
    data_source: 'employees.termination_date | employees.probation_end_date | system.today',
    format: 'date',
    sample_value: '31 Dec 2026',
  },
  {
    key: 'reporting_manager',
    token: '{{reporting_manager}}',
    label: 'Reporting Manager',
    data_source: 'employees.reporting_manager -> employees.name',
    format: 'text',
    sample_value: 'Krishna',
  },
  {
    key: 'shift',
    token: '{{shift}}',
    label: 'Shift / Schedule',
    data_source: 'employees.shift',
    format: 'text',
    sample_value: 'General Shift (09:30 AM - 06:30 PM)',
  },
  {
    key: 'employee_address',
    token: '{{employee_address}}',
    label: 'Address',
    data_source: 'employees.address',
    format: 'text',
    sample_value: 'Surat, Gujarat',
  },
  {
    key: 'college_name',
    token: '{{college_name}}',
    label: 'College / University',
    data_source: 'candidates.college_name',
    format: 'text',
    sample_value: 'Veer Narmad South Gujarat University',
  },
  {
    key: 'course',
    token: '{{course}}',
    label: 'Course',
    data_source: 'candidates.course',
    format: 'text',
    sample_value: 'B.Tech Computer Engineering',
  },
  {
    key: 'roll_number',
    token: '{{roll_number}}',
    label: 'Roll Number',
    data_source: 'candidates.roll_number',
    format: 'text',
    sample_value: '24bce508',
  },
  {
    key: 'working_days',
    token: '{{working_days}}',
    label: 'Working Days',
    data_source: 'draft.working_days',
    format: 'text',
    sample_value: 'Monday to Friday',
  },
  {
    key: 'office_hours',
    token: '{{office_hours}}',
    label: 'Office Hours',
    data_source: 'draft.office_hours',
    format: 'text',
    sample_value: '10:00 AM – 06:00 PM',
  },
  {
    key: 'duration_months',
    token: '{{duration_months}}',
    label: 'Duration (Months)',
    data_source: 'draft.duration_months',
    format: 'text',
    sample_value: 'three',
  },
];

const SALARY_SLIP_PLACEHOLDERS: PlaceholderDefinition[] = [
  {
    key: 'company_name',
    token: '{{company_name}}',
    label: 'Company Name',
    data_source: 'system.company_profile',
    format: 'text',
    sample_value: 'Vernoxy Pulse Solutions Pvt. Ltd.',
  },
  {
    key: 'company_address',
    token: '{{company_address}}',
    label: 'Company Address',
    data_source: 'system.company_profile',
    format: 'text',
    sample_value: '401-404, Cyber City, Ring Road, Surat, Gujarat - 395007',
  },
  {
    key: 'payroll_month',
    token: '{{payroll_month}}',
    label: 'Payroll Month',
    data_source: 'payroll_runs.payroll_month',
    format: 'text',
    sample_value: 'December',
  },
  {
    key: 'payroll_year',
    token: '{{payroll_year}}',
    label: 'Payroll Year',
    data_source: 'payroll_runs.payroll_year',
    format: 'number',
    sample_value: '2026',
  },
  {
    key: 'pay_period',
    token: '{{pay_period}}',
    label: 'Pay Period',
    data_source: 'payroll_runs.payroll_month + payroll_runs.payroll_year',
    format: 'text',
    sample_value: 'December 2026',
  },
  {
    key: 'slip_number',
    token: '{{slip_number}}',
    label: 'Slip Number',
    data_source: 'payroll_salary_slips.slip_number',
    format: 'text',
    sample_value: 'SLIP-202612-0042',
  },
  {
    key: 'issue_date',
    token: '{{issue_date}}',
    label: 'Issue Date',
    data_source: 'system.today',
    format: 'date',
    sample_value: '23 December 2026',
  },
  {
    key: 'full_name',
    token: '{{full_name}}',
    label: 'Full Name',
    data_source: 'employees.name',
    format: 'text',
    sample_value: 'Riya Shah',
  },
  {
    key: 'employee_name',
    token: '{{employee_name}}',
    label: 'Employee Name',
    data_source: 'payroll_employees.employee_name',
    format: 'text',
    sample_value: 'Aarav Patel',
  },
  {
    key: 'employee_code',
    token: '{{employee_code}}',
    label: 'Employee Code',
    data_source: 'payroll_employees.employee_code',
    format: 'text',
    sample_value: 'EMP-0042',
  },
  {
    key: 'designation',
    token: '{{designation}}',
    label: 'Designation',
    data_source: 'payroll_employees.role_name',
    format: 'text',
    sample_value: 'Software Engineer',
  },
  {
    key: 'department',
    token: '{{department}}',
    label: 'Department',
    data_source: 'payroll_employees.department_names',
    format: 'text',
    sample_value: 'Engineering',
  },
  {
    key: 'bank_account',
    token: '{{bank_account}}',
    label: 'Bank & Account',
    data_source: 'payroll_employees.bank_name + payroll_employees.account_number',
    format: 'text',
    sample_value: 'HDFC Bank (XXXX-XXXX-1234)',
  },
  {
    key: 'total_days',
    token: '{{total_days}}',
    label: 'Total Working Days',
    data_source: 'payroll_employees.total_working_days',
    format: 'number',
    sample_value: '31',
  },
  {
    key: 'paid_days',
    token: '{{paid_days}}',
    label: 'Paid Days',
    data_source: 'payroll_employees.paid_days',
    format: 'number',
    sample_value: '30',
  },
  {
    key: 'present_days',
    token: '{{present_days}}',
    label: 'Present Days',
    data_source: 'payroll_employees.present_days',
    format: 'number',
    sample_value: '28',
  },
  {
    key: 'lop_days',
    token: '{{lop_days}}',
    label: 'LOP Days',
    data_source: 'payroll_employees.lop_days',
    format: 'number',
    sample_value: '1',
  },
  {
    key: 'pay_date',
    token: '{{pay_date}}',
    label: 'Pay Date',
    data_source: 'payroll_runs.payment_date',
    format: 'date',
    sample_value: '31/12/2026',
  },
  {
    key: 'basic_salary',
    token: '{{basic_salary}}',
    label: 'Basic Salary',
    data_source: 'payroll_employees.basic_salary',
    format: 'currency',
    sample_value: '₹25,000.00',
  },
  {
    key: 'ot_amount',
    token: '{{ot_amount}}',
    label: 'Overtime Amount',
    data_source: 'payroll_employees.ot_amount',
    format: 'currency',
    sample_value: '₹2,500.00',
  },
  {
    key: 'total_additions',
    token: '{{total_additions}}',
    label: 'Total Additions',
    data_source: 'payroll_employees.total_additions',
    format: 'currency',
    sample_value: '₹2,500.00',
  },
  {
    key: 'earnings_rows',
    token: '{{earnings_rows}}',
    label: 'Earnings Breakdown',
    data_source: 'payroll_employees + payroll_adjustments (ADDITION)',
    format: 'html_rows',
    sample_value:
      '<tr style="background: rgba(255,255,255,0.45);"><td style="padding: 7px 10px; border-bottom: 1px solid #CBD5DF; font-size: 12pt; color: #2A3038;">Basic Salary</td><td style="padding: 7px 10px; border-bottom: 1px solid #CBD5DF; text-align: right; font-size: 12pt; color: #2A3038; white-space: nowrap;">₹25,000.00</td></tr><tr style="background: rgba(243,247,251,0.72);"><td style="padding: 7px 10px; border-bottom: 1px solid #CBD5DF; font-size: 12pt; color: #2A3038;">Overtime Pay (4 hrs)</td><td style="padding: 7px 10px; border-bottom: 1px solid #CBD5DF; text-align: right; font-size: 12pt; color: #2A3038; white-space: nowrap;">₹2,500.00</td></tr>',
    raw_html: true,
  },
  {
    key: 'gross_pay',
    token: '{{gross_pay}}',
    label: 'Gross Earnings',
    data_source: 'payroll_employees.gross_earnings',
    format: 'currency',
    sample_value: '₹27,500.00',
  },
  {
    key: 'employee_pf',
    token: '{{employee_pf}}',
    label: 'Employee PF',
    data_source: 'payroll_employees.employee_pf',
    format: 'currency',
    sample_value: '₹1,800.00',
  },
  {
    key: 'deductions_rows',
    token: '{{deductions_rows}}',
    label: 'Deductions Breakdown',
    data_source: 'payroll_employees.employee_pf + payroll_adjustments (DEDUCTION)',
    format: 'html_rows',
    sample_value:
      '<tr style="background: rgba(255,255,255,0.45);"><td style="padding: 7px 10px; border-bottom: 1px solid #CBD5DF; font-size: 12pt; color: #2A3038;">Provident Fund (Employee)</td><td style="padding: 7px 10px; border-bottom: 1px solid #CBD5DF; text-align: right; font-size: 12pt; color: #2A3038; white-space: nowrap;">₹1,800.00</td></tr><tr style="background: rgba(243,247,251,0.72);"><td style="padding: 7px 10px; border-bottom: 1px solid #CBD5DF; font-size: 12pt; color: #2A3038;">Professional Tax</td><td style="padding: 7px 10px; border-bottom: 1px solid #CBD5DF; text-align: right; font-size: 12pt; color: #2A3038; white-space: nowrap;">₹200.00</td></tr>',
    raw_html: true,
  },
  {
    key: 'total_deductions',
    token: '{{total_deductions}}',
    label: 'Total Deductions',
    data_source: 'payroll_employees.employee_pf + payroll_employees.total_deductions',
    format: 'currency',
    sample_value: '₹2,000.00',
  },
  {
    key: 'net_pay',
    token: '{{net_pay}}',
    label: 'Net Salary Payable',
    data_source: 'payroll_employees.total_salary',
    format: 'currency',
    sample_value: '₹25,500.00',
  },
  {
    key: 'net_pay_words',
    token: '{{net_pay_words}}',
    label: 'Net Salary in Words',
    data_source: 'payroll_employees.total_salary (in words)',
    format: 'text',
    sample_value: 'Twenty Five Thousand Five Hundred Rupees Only',
  },
];

const PLACEHOLDER_REGISTRY: Record<string, PlaceholderDefinition[]> = {
  quotation: [],
  salary_slip: SALARY_SLIP_PLACEHOLDERS,
  internship_confirmation: INTERNSHIP_PLACEHOLDERS,
  internship_completion: INTERNSHIP_PLACEHOLDERS,
  offer_letter: HR_LETTER_PLACEHOLDERS,
  joining_letter: HR_LETTER_PLACEHOLDERS,
  experience_letter: HR_LETTER_PLACEHOLDERS,
  relieving_letter: HR_LETTER_PLACEHOLDERS,
  nda_signed: HR_LETTER_PLACEHOLDERS,
  nda: HR_LETTER_PLACEHOLDERS,
  salary_slip_final: HR_LETTER_PLACEHOLDERS,
};

export function escapePlaceholderHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class TemplatePlaceholderService {
  getRegistryForCategory(category: string): PlaceholderDefinition[] {
    return PLACEHOLDER_REGISTRY[category] ?? [];
  }

  findUnknownPlaceholders(category: string, html: string): string[] {
    const allowedKeys = new Set(this.getRegistryForCategory(category).map((p) => p.key));
    const matches = html.match(/\{\{([^}]+)\}\}/g) ?? [];
    const unknown = new Set<string>();

    for (const token of matches) {
      const key = token.slice(2, -2).trim();
      if (!allowedKeys.has(key)) {
        unknown.add(token);
      }
    }
    return Array.from(unknown);
  }

  render(category: string, templateHtml: string, values: Record<string, string | number | null | undefined>): string {
    const defs = this.getRegistryForCategory(category);
    const byKey = new Map(defs.map((d) => [d.key, d]));

    return templateHtml.replace(/\{\{([^}]+)\}\}/g, (full, rawKey: string) => {
      const key = rawKey.trim();
      const def = byKey.get(key);
      if (!def) {
        return full;
      }
      const rawVal = values[key];
      const strVal = rawVal === undefined || rawVal === null ? '' : String(rawVal);
      return def.raw_html ? strVal : escapePlaceholderHtml(strVal);
    });
  }

  renderWithSampleData(category: string, templateHtml: string): string {
    const defs = this.getRegistryForCategory(category);
    const byKey = new Map(defs.map((d) => [d.key, d]));

    return templateHtml.replace(/\{\{([^}]+)\}\}/g, (_full, rawKey: string) => {
      const key = rawKey.trim();
      const def = byKey.get(key);
      if (!def) {
        const label = key
          .replace(/_/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase());
        return `<mark style="background:#fef3c7;color:#92400e;padding:1px 6px;border-radius:4px;font-weight:600;">[${escapePlaceholderHtml(label)}]</mark>`;
      }
      if (!def.sample_value) {
        return `<mark style="background:#fef3c7;color:#92400e;padding:1px 6px;border-radius:4px;font-weight:600;">[${escapePlaceholderHtml(def.label)}]</mark>`;
      }
      if (def.raw_html) {
        return def.sample_value.replace(
          /(<td\b[^>]*>)([\s\S]*?)(<\/td>)/gi,
          (_m, open: string, inner: string, close: string) =>
            `${open}<span class="tpl-sample-placeholder">${inner}</span>${close}`,
        );
      }
      return `<span class="tpl-sample-placeholder">${escapePlaceholderHtml(def.sample_value)}</span>`;
    });
  }
}
