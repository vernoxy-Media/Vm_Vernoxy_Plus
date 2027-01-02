import { isQaRoleName } from './qa-role';

describe('isQaRoleName', () => {
  it.each(['QA', 'Sr. QA Engineer', 'Software Tester', 'Quality Assurance Lead', 'qa-engineer', 'Test Engineer'])('%s is a tester', (n) => expect(isQaRoleName(n)).toBe(true));
  it.each(['Developer', 'Project Manager', 'Aqaba Sales', 'Contest Manager', '', null, undefined])('%s is not', (n) => expect(isQaRoleName(n)).toBe(false));
});
