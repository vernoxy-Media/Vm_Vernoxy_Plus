import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { linkHref, openFields, splitAddresses } from './email';

describe('email helpers', () => {
  it('splits addresses and finds open fields', () => {
    assert.deepEqual(splitAddresses(' a@b.in, c@d.in;e@f.in '), ['a@b.in', 'c@d.in', 'e@f.in']);
    assert.deepEqual(openFields('Hi {{CompanyWebsite}}', '<p>{{ CompanyWebsite }} {{EmployeeName}}</p>'), ['Company Website', 'Employee Name']);
  });
  it('makes a safe link', () => {
    assert.equal(linkHref('vernoxy.com'), 'https://vernoxy.com');
    assert.equal(linkHref('deep@vernoxy.com'), 'mailto:deep@vernoxy.com');
    assert.equal(linkHref('https://a.in/x?y=1'), 'https://a.in/x?y=1');
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'hello', '']) assert.equal(linkHref(bad), null);
  });
});
