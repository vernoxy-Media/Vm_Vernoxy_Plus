import test from 'node:test';
import assert from 'node:assert/strict';
import { hasTemplateContent, validateTemplateForm } from './template-form';

test('an editor that only looks empty has no content', () => {
  for (const html of ['', '<p></p>', '<p>  </p><p><br></p>', '<p>&nbsp;</p>', '<h1></h1><hr>', '<table><tbody><tr><td><p></p></td></tr></tbody></table>']) {
    assert.equal(hasTemplateContent(html), false, html);
  }
});

test('text or a placeholder is content', () => {
  assert.equal(hasTemplateContent('<p>Dear all</p>'), true);
  assert.equal(hasTemplateContent('<p>{{employee_name}}</p>'), true);
});

test('every required field is reported at once', () => {
  assert.deepEqual(Object.keys(validateTemplateForm({ name: ' ', category: '', purpose: '', contentHtml: '<p></p>' })), ['name', 'category', 'purpose', 'content']);
  assert.deepEqual(validateTemplateForm({ name: 'Slip', category: 'salary_slip', purpose: 'Monthly', contentHtml: '<p>Hi</p>' }), {});
});
