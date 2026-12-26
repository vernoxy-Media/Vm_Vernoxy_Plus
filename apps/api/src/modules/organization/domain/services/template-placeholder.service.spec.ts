import { TemplatePlaceholderService } from './template-placeholder.service';
import { sanitizeTemplateHtml } from './template-html.service';

describe('TemplatePlaceholderService', () => {
  const svc = new TemplatePlaceholderService();

  it('provides registry entries with key, label, data_source, format, and sample_value for all document categories', () => {
    for (const cat of [
      'salary_slip',
      'internship_confirmation',
      'internship_completion',
      'offer_letter',
      'joining_letter',
      'experience_letter',
      'relieving_letter',
    ]) {
      const defs = svc.getRegistryForCategory(cat);
      expect(defs.length).toBeGreaterThan(0);
      for (const def of defs) {
        expect(def.key).toBeTruthy();
        expect(def.label).toBeTruthy();
        expect(def.data_source).toBeTruthy();
        expect(def.format).toBeTruthy();
        expect(def.sample_value).toBeTruthy();
      }
    }
  });

  it('detects unknown placeholders for a category', () => {
    const unknown = svc.findUnknownPlaceholders(
      'internship_confirmation',
      '<p>Hello {{employee_name}}, your net pay is {{net_pay}} and {{made_up_field}}</p>',
    );
    expect(unknown).toEqual(['{{net_pay}}', '{{made_up_field}}']);
  });

  it('escapes inserted values to prevent HTML injection while leaving normal offer/joining text unchanged', () => {
    const renderedOffer = svc.render('offer_letter', '<p>Dear {{employee_name}}, Salary: {{salary}}</p>', {
      employee_name: 'Aarav <script>alert(1)</script>',
      salary: '50,000',
    });
    expect(renderedOffer).toBe('<p>Dear Aarav &lt;script&gt;alert(1)&lt;/script&gt;, Salary: 50,000</p>');
  });

  it('renders sample data preview for internship letters including start_date and end_date', () => {
    const preview = svc.renderWithSampleData(
      'internship_completion',
      '<p>{{employee_name}} ({{employee_code}}) from {{start_date}} to {{end_date}}</p>',
    );
    expect(preview).not.toContain('{{');
    expect(preview).toContain('<span class="tpl-sample-placeholder">Riya Shah</span>');
    expect(preview).toContain('<span class="tpl-sample-placeholder">EMP-0042</span>');
  });

  it('wraps earnings_rows cells in tpl-sample-placeholder and sanitizer preserves the preview class', () => {
    const preview = svc.renderWithSampleData('salary_slip', '<table><tbody>{{earnings_rows}}</tbody></table>');
    expect(preview).toContain('<span class="tpl-sample-placeholder">Basic Salary</span>');
    const sanitized = sanitizeTemplateHtml('<span class="tpl-sample-placeholder evil-class">Test</span>');
    expect(sanitized).toBe('<span class="tpl-sample-placeholder">Test</span>');
  });
});
