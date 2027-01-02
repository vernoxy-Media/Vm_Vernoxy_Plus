import { lockBlockedMessage } from './payroll.service';

describe('lockBlockedMessage', () => {
  it('names the employees with an error and the overtime that waits', () => {
    const text = lockBlockedMessage([{ employee_name: 'Asha', message: 'Salary is 0' }], 2);
    expect(text).toContain('Asha (Salary is 0)');
    expect(text).toContain('2 overtime entries');
  });

  it('shortens a long list', () => {
    const errors = Array.from({ length: 8 }, (_, i) => ({ employee_name: `E${i + 1}`, message: 'No salary' }));
    const text = lockBlockedMessage(errors, 0);
    expect(text).toContain('8 employee(s)');
    expect(text).toContain('and 3 more');
    expect(text).not.toContain('E6');
  });
});
