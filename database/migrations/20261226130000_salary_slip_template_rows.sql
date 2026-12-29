-- migrate:up
UPDATE document_templates
SET content_html = '<div style="font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto; padding: 24px; color: #1e293b;">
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
        <th style="text-align: left; padding: 8px; border: 1px solid #cbd5e1; width: 50%;">Earnings</th>
        <th style="text-align: left; padding: 8px; border: 1px solid #cbd5e1; width: 50%;">Deductions</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="padding: 0; border: 1px solid #e2e8f0; vertical-align: top;">
          <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
            <tbody>{{earnings_rows}}</tbody>
          </table>
        </td>
        <td style="padding: 0; border: 1px solid #e2e8f0; vertical-align: top;">
          <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
            <tbody>{{deductions_rows}}</tbody>
          </table>
        </td>
      </tr>
      <tr style="background: #f8fafc; font-weight: bold;">
        <td style="padding: 8px; border: 1px solid #cbd5e1;">
          <div style="display: flex; justify-content: space-between;"><span>Total Earnings</span><span>{{gross_pay}}</span></div>
        </td>
        <td style="padding: 8px; border: 1px solid #cbd5e1;">
          <div style="display: flex; justify-content: space-between;"><span>Total Deductions</span><span>{{total_deductions}}</span></div>
        </td>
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
    updated_at = NOW()
WHERE code = 'tpl_monthly_salary_slip_std';

-- migrate:down
-- No-op: preserves updated template layout
SELECT 1;
