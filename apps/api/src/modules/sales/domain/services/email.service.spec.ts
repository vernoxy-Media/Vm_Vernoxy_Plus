import { cleanEmailHtml, fillFields, htmlToText, isEmailAddress, MergeValues, unknownFields, hasText } from './email.service';

const values: MergeValues = {
  CompanyName: 'A & B <Pumps>', ContactPersonName: 'Ravi', ContactPersonDesignation: null, CompanyPhoneNumber: '98', CompanyWebsite: null, EmployeeName: 'Asha\r\nBcc: x@y.in', EmployeeEmail: 'a@b.in',
};

describe('campaign emails', () => {
  it('fills the fields, and leaves one without a value visible', () => {
    expect(fillFields('Dear {{ContactPersonName}}, {{ companyname }}', values, true)).toBe('Dear Ravi, A &amp; B &lt;Pumps&gt;');
    expect(fillFields('{{CompanyName}} {{ContactPersonDesignation}}', values, false)).toBe('A & B <Pumps> {{ContactPersonDesignation}}');
    expect(fillFields('{{EmployeeName}}', values, false)).not.toMatch(/[\r\n]/);
    expect(unknownFields('{{CompanyName}} {{Compny}} {{Compny}}')).toEqual(['Compny']);
  });

  it('keeps simple formatting and drops everything else', () => {
    expect(cleanEmailHtml('<p class="x" onclick="a()">Hi <strong>you</strong></p><ul><li>One</li></ul>')).toBe('<p>Hi <strong>you</strong></p><ul><li>One</li></ul>');
    expect(cleanEmailHtml('<a href="https://a.in/?x=1&amp;y=2">Site</a>')).toBe('<a href="https://a.in/?x=1&amp;y=2" target="_blank" rel="noopener noreferrer">Site</a>');
    for (const bad of [
      '<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '<a href="javascript:alert(1)">x</a>', '<a href="java\nscript:alert(1)">x</a>',
      '<scr<script></script>ipt>alert(1)</script>', '<p title=">"onmouseover=alert(1)>x</p>', '<img src="x" onerror="alert(1)', '<!--><img src=x onerror=alert(1)>-->',
      '<svg><a href="javascript:1">x</a></svg>', '<style>p{}</style', '<a title="\' href=\'javascript:alert(1)">x</a>',
    ]) {
      const out = cleanEmailHtml(bad);
      expect(out.replace(/<\/?(?:p|a)>/g, '')).not.toMatch(/<|javascript:[^&]*"/i);
      expect(cleanEmailHtml(out)).toBe(out);
    }
  });

  it('makes a text version', () => {
    expect(htmlToText('<p>Dear A &amp; B</p><ul><li>One</li></ul><p><a href="https://a.in" target="_blank">Site</a></p>')).toBe('Dear A & B\n- One\nSite (https://a.in)');
    expect(hasText('<p>&nbsp;<br></p>')).toBe(false);
  });

  it('takes one plain address only', () => {
    for (const ok of ['deep@vernoxy.com', 'a.b+c@mail.co.in']) expect(isEmailAddress(ok)).toBe(true);
    for (const bad of ['deep.vernoxy.com', 'a@b', 'a@b.in, c@d.in', 'A <a@b.in>', 'a@b.in\r\nBcc: c@d.in', 'a@-b.in', '']) expect(isEmailAddress(bad)).toBe(false);
  });
});
