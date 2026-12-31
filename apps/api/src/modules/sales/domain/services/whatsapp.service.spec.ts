import { approvalFrom, approvalReason, canMove, errorText, preferenceIn, providerName, showNumber, templateMediaProblem, templateTextProblem, toProviderText, whatsappNumber, windowUntil } from './whatsapp.service';

describe('WhatsApp rules', () => {
  it.each([
    ['98250 12345', '919825012345'], ['+91-98250-12345', '919825012345'], ['09825012345', '919825012345'], ['919825012345', '919825012345'], ['0091 9825012345', '919825012345'],
    ['+1 (650) 555-1234', '16505551234'], ['9190001234', '919190001234'],
    ['', null], ['12345', null], ['+91 98250', null], ['98250 12345 / 98250 12346', null], ['no number', null], ['0000000000', null], ['+0123456789', null],
  ])('reads the number %s', (raw, want) => expect(whatsappNumber(raw)).toBe(want));

  it('shows a number', () => expect([showNumber('919825012345'), showNumber('16505551234')]).toEqual(['+91 98250 12345', '+16505551234']));

  it('refuses what Meta would refuse in a template', () => {
    expect(templateTextProblem('Dear {{ContactPersonName}}, hello from us.')).toBeNull();
    for (const bad of ['', '{{CompanyName}} hello', 'Thanks {{EmployeeName}}', 'Thanks {{EmployeeName}}.', 'Dear {{CompanyName}} {{EmployeeName}} hello', 'Pay {{1}} now', 'x'.repeat(1025)]) expect(templateTextProblem(bad)).not.toBeNull();
    expect(templateMediaProblem('a.PDF')).toBeNull();
    expect(templateMediaProblem('a.docx')).not.toBeNull();
  });

  it('numbers every place of a field', () => {
    expect(toProviderText('Dear {{ContactPersonName}} of {{ companyname }}, {{ContactPersonName}} ok')).toEqual({
      text: 'Dear {{1}} of {{2}}, {{3}} ok', keys: ['ContactPersonName', 'CompanyName', 'ContactPersonName'],
    });
    expect(providerName('Intro – नमस्ते 2', 36)).toBe('intro_2_10');
    expect(providerName('नमस्ते', 36)).toBe('template_10');
  });

  it('only moves a status forward', () => {
    expect([canMove('Sending', 'Sent'), canMove('Sending', 'Read'), canMove('Sent', 'Failed'), canMove('Delivered', 'Read')]).toEqual([true, true, true, true]);
    expect([canMove('Read', 'Delivered'), canMove('Sent', 'Sent'), canMove('Delivered', 'Failed'), canMove('Failed', 'Sent')]).toEqual([false, false, false, false]);
  });

  it('explains approvals and errors', () => {
    expect([approvalFrom('approved'), approvalFrom('DISABLED'), approvalFrom('FLAGGED')]).toEqual(['Approved', 'Paused', null]);
    expect(approvalReason('REJECTED', 'INVALID_FORMAT')).toContain('format');
    expect(approvalReason('APPROVED', 'NONE')).toBeNull();
    expect(errorText(131047, 'x')).toContain('24 hours');
    expect(errorText(1, 'Odd')).toBe('WhatsApp did not accept it: Odd');
  });

  it('understands stop, start and the 24 hours', () => {
    expect([preferenceIn(' STOP. '), preferenceIn('Unsubscribe'), preferenceIn('Start'), preferenceIn('Please stop by our office')]).toEqual(['stop', 'stop', 'resume', null]);
    expect(windowUntil(new Date(0), 1000)).toEqual(new Date(24 * 3600_000));
    expect([windowUntil(new Date(0), 25 * 3600_000), windowUntil(null)]).toEqual([null, null]);
  });
});
