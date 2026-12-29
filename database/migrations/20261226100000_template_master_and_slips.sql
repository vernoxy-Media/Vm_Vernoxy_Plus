-- migrate:up
-- 1. Extend document_templates for Template Master (purpose + soft delete)
ALTER TABLE document_templates
    ADD COLUMN IF NOT EXISTS purpose TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS deleted_by INTEGER NULL REFERENCES employees(emp_id);

-- Keep the seeded exit final settlement summary separate from monthly salary slip templates
UPDATE document_templates
SET document_type = 'salary_slip_final'
WHERE code = 'tpl_salary_slip_final'
  AND document_type = 'salary_slip';

-- Backfill purpose on existing seeded templates if blank
UPDATE document_templates
SET purpose = COALESCE(NULLIF(TRIM(purpose), ''), NULLIF(TRIM(description), ''), name)
WHERE TRIM(purpose) = '';

CREATE INDEX IF NOT EXISTS idx_document_templates_type_active
    ON document_templates (document_type, is_active)
    WHERE deleted_at IS NULL;

-- 2. Extend payroll_salary_slips to store rendered HTML snapshot at generation time (AC 15)
ALTER TABLE payroll_salary_slips
    ADD COLUMN IF NOT EXISTS rendered_html TEXT NULL,
    ADD COLUMN IF NOT EXISTS template_name VARCHAR(200) NULL;

-- 3. Seed default templates for new Template Master categories if not already present
INSERT INTO document_templates (code, name, document_type, description, purpose, content_html, is_active)
VALUES
(
    'tpl_monthly_salary_slip_std',
    'Standard Monthly Salary Slip',
    'salary_slip',
    'Default monthly salary slip template for payroll runs.',
    'Generate monthly salary slips with earnings, deductions, attendance, and net pay.',
    '<div style="font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto; padding: 24px; color: #1e293b;">
  <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1e293b; padding-bottom: 16px; margin-bottom: 20px;">
    <div>
      <h1 style="margin: 0; font-size: 20px; color: #0f172a;">{{company_name}}</h1>
      <p style="margin: 4px 0 0; font-size: 12px; color: #64748b;">{{company_address}}</p>
    </div>
    <div style="text-align: right;">
      <p style="margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #2563eb; font-weight: bold;">Salary Slip</p>
      <p style="margin: 4px 0 0; font-size: 15px; font-weight: bold;">{{pay_period}}</p>
      <p style="margin: 2px 0 0; font-size: 11px; color: #64748b;">Slip No: {{slip_number}}</p>
    </div>
  </div>
  <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12px;">
    <tr>
      <td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc;"><strong>Employee Name:</strong> {{employee_name}}</td>
      <td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc;"><strong>Employee Code:</strong> {{employee_code}}</td>
    </tr>
    <tr>
      <td style="padding: 6px 8px; border: 1px solid #e2e8f0;"><strong>Designation:</strong> {{designation}}</td>
      <td style="padding: 6px 8px; border: 1px solid #e2e8f0;"><strong>Department:</strong> {{department}}</td>
    </tr>
    <tr>
      <td style="padding: 6px 8px; border: 1px solid #e2e8f0;"><strong>Paid Days:</strong> {{paid_days}} / {{total_days}}</td>
      <td style="padding: 6px 8px; border: 1px solid #e2e8f0;"><strong>Bank / UAN:</strong> {{bank_account}}</td>
    </tr>
  </table>
  <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12px;">
    <thead>
      <tr style="background: #f1f5f9;">
        <th style="text-align: left; padding: 8px; border: 1px solid #cbd5e1;">Earnings</th>
        <th style="text-align: right; padding: 8px; border: 1px solid #cbd5e1;">Amount</th>
        <th style="text-align: left; padding: 8px; border: 1px solid #cbd5e1;">Deductions</th>
        <th style="text-align: right; padding: 8px; border: 1px solid #cbd5e1;">Amount</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="padding: 8px; border: 1px solid #e2e8f0; vertical-align: top;">{{earnings_rows}}</td>
        <td style="padding: 8px; border: 1px solid #e2e8f0; text-align: right; vertical-align: top;">{{gross_pay}}</td>
        <td style="padding: 8px; border: 1px solid #e2e8f0; vertical-align: top;">{{deductions_rows}}</td>
        <td style="padding: 8px; border: 1px solid #e2e8f0; text-align: right; vertical-align: top;">{{total_deductions}}</td>
      </tr>
    </tbody>
  </table>
  <div style="background: #0f172a; color: #ffffff; padding: 16px 20px; border-radius: 8px; display: flex; justify-content: space-between; align-items: center;">
    <div>
      <p style="margin: 0; font-size: 11px; text-transform: uppercase; color: #94a3b8;">Net Salary Payable</p>
      <p style="margin: 4px 0 0; font-size: 11px; color: #cbd5e1;">{{net_pay_words}}</p>
    </div>
    <p style="margin: 0; font-size: 22px; font-weight: bold;">{{net_pay}}</p>
  </div>
  <p style="margin-top: 20px; font-size: 11px; color: #64748b; text-align: center;">This is a computer-generated salary slip and does not require a signature.</p>
</div>',
    TRUE
),
(
    'tpl_internship_confirmation_std',
    'Standard Internship Confirmation Letter',
    'internship_confirmation',
    'Standard confirmation letter for newly onboarded interns.',
    'Confirm internship offer, role, department, and start date for an intern.',
    '<div style="font-family: Arial, sans-serif; max-width: 750px; margin: 0 auto; padding: 32px; color: #1e293b; line-height: 1.6;">
  <h2 style="margin: 0 0 4px; color: #0f172a;">INTERNSHIP CONFIRMATION LETTER</h2>
  <p style="margin: 0 0 24px; font-size: 12px; color: #64748b;">Date: {{current_date}}</p>
  <p>To,<br/><strong>{{employee_name}}</strong><br/>Employee ID: {{employee_code}}<br/>{{employee_address}}</p>
  <p><strong>Subject: Confirmation of Internship</strong></p>
  <p>Dear {{employee_name}},</p>
  <p>We are pleased to confirm your internship with our organization as <strong>{{designation}}</strong> in the <strong>{{department}}</strong> department, commencing on <strong>{{joining_date}}</strong>.</p>
  <p>During your internship, you will report to <strong>{{reporting_manager}}</strong> and follow the standard working schedule ({{shift}}).</p>
  <p>We look forward to a mutually rewarding learning experience.</p>
  <p style="margin-top: 32px;">Sincerely,<br/><strong>Human Resources</strong></p>
</div>',
    TRUE
),
(
    'tpl_internship_completion_std',
    'Standard Internship Completion Letter',
    'internship_completion',
    'Standard completion certificate/letter for interns finishing their tenure.',
    'Certify successful completion of internship tenure, role, and department.',
    '<div style="font-family: Arial, sans-serif; max-width: 750px; margin: 0 auto; padding: 32px; color: #1e293b; line-height: 1.6;">
  <h2 style="margin: 0 0 4px; color: #0f172a;">INTERNSHIP COMPLETION LETTER</h2>
  <p style="margin: 0 0 24px; font-size: 12px; color: #64748b;">Date: {{current_date}}</p>
  <p><strong>TO WHOMSOEVER IT MAY CONCERN</strong></p>
  <p>This is to certify that <strong>{{employee_name}}</strong> ({{employee_code}}) has successfully completed their internship with us as <strong>{{designation}}</strong> in the <strong>{{department}}</strong> department from <strong>{{joining_date}}</strong> to <strong>{{termination_date}}</strong>.</p>
  <p>During this period under the supervision of <strong>{{reporting_manager}}</strong>, their performance, conduct, and dedication were found to be commendable.</p>
  <p>We wish them all the best in their future endeavors.</p>
  <p style="margin-top: 32px;">Sincerely,<br/><strong>Human Resources</strong></p>
</div>',
    TRUE
)
ON CONFLICT (code) DO NOTHING;

-- migrate:down
DROP INDEX IF EXISTS idx_document_templates_type_active;
ALTER TABLE payroll_salary_slips
    DROP COLUMN IF EXISTS template_name,
    DROP COLUMN IF EXISTS rendered_html;

UPDATE document_templates
SET document_type = 'salary_slip'
WHERE code = 'tpl_salary_slip_final'
  AND document_type = 'salary_slip_final';

ALTER TABLE document_templates
    DROP COLUMN IF EXISTS deleted_by,
    DROP COLUMN IF EXISTS deleted_at,
    DROP COLUMN IF EXISTS purpose;
