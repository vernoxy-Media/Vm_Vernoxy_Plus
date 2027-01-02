import test from 'node:test';
import assert from 'node:assert/strict';
import { markdownToHtml } from './markdown';

test('what the toolbar buttons insert is formatted', () => {
  const html = markdownToHtml('# Title\n\n**bold** ~~old~~ <u>under</u>\n\n- one\n- two\n\n[link](https://example.com)');
  for (const part of ['<h1>Title</h1>', '<strong>bold</strong>', '<del>old</del>', '<u>under</u>', '<li>one</li>', '<a href="https://example.com">link</a>']) {
    assert.ok(html.includes(part), `${part} in ${html}`);
  }
});

test('a table is a table', () => {
  const html = markdownToHtml('| Name | Value |\n|---|---|\n| A | 1 |');
  assert.match(html, /<table>[\s\S]*<th>Name<\/th>[\s\S]*<td>1<\/td>/);
});

test('an article written as plain text keeps its line breaks', () => {
  assert.match(markdownToHtml('first line\nsecond line'), /first line<br>\s*second line/);
});
