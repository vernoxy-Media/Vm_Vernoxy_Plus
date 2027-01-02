import test from 'node:test';
import assert from 'node:assert/strict';
import { isQaRoleName } from './qa-role';

test('a tester is recognised by the name of the role', () => {
  for (const n of ['QA', 'Sr. QA Engineer', 'Software Tester', 'Quality Assurance Lead']) assert.equal(isQaRoleName(n), true, n);
  for (const n of ['Developer', 'Contest Manager', '', null]) assert.equal(isQaRoleName(n), false, String(n));
});
