import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileProblem, formatBytes, nameFromFile, suggestedAvailability } from './document-file';

const MB = 1024 * 1024;
const m = { formats: { pdf: 100 * MB, jpg: 5 * MB, webp: null }, max_bytes: 25 * MB, email_max_bytes: 18 * MB };

describe('document files', () => {
  it('makes a readable name and size', () => {
    assert.equal(nameFromFile('Company_Brochure-2027.pdf'), 'Company Brochure 2027');
    assert.equal(formatBytes(1536 * 1024), '1.5 MB');
    assert.equal(formatBytes(10), '1 KB');
  });

  it('refuses a wrong file before it is sent', () => {
    assert.equal(fileProblem({ name: 'a.pdf', size: 10 }, m), null);
    assert.match(fileProblem({ name: 'a.exe', size: 10 }, m) ?? '', /not allowed/);
    assert.match(fileProblem({ name: 'a.pdf', size: 0 }, m) ?? '', /empty/);
    assert.match(fileProblem({ name: 'a.pdf', size: 26 * MB }, m) ?? '', /25 MB/);
  });

  it('starts with a channel the file fits', () => {
    assert.equal(suggestedAvailability({ name: 'a.pdf', size: MB }, m), 'Both');
    assert.equal(suggestedAvailability({ name: 'a.webp', size: MB }, m), 'Email');
    assert.equal(suggestedAvailability({ name: 'a.jpg', size: 6 * MB }, m), 'Email');
    assert.equal(suggestedAvailability({ name: 'a.pdf', size: 20 * MB }, m), 'WhatsApp');
  });
});
