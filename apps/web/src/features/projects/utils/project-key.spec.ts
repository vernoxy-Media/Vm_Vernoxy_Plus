import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanProjectKeyInput, projectKeyError, suggestProjectKey } from './project-key';

describe('project key', () => {
  it('suggests a key from the name like Jira', () => {
    assert.equal(suggestProjectKey('Pulse Web App'), 'PWA');
    assert.equal(suggestProjectKey('Mobile'), 'MOB');
    assert.equal(suggestProjectKey('2026 Website'), 'WEB');
    assert.equal(suggestProjectKey('Task Sync Kit'), 'PRJ');
    assert.equal(suggestProjectKey('   '), '');
  });

  it('keeps only capitals and digits while typing', () => {
    assert.equal(cleanProjectKeyInput('pw-a 1'), 'PWA1');
    assert.equal(cleanProjectKeyInput('abcdefghijklm'), 'ABCDEFGHIJ');
  });

  it('explains a bad key', () => {
    assert.equal(projectKeyError('PWA'), null);
    assert.match(projectKeyError('') ?? '', /required/);
    assert.match(projectKeyError('P') ?? '', /2 to 10/);
    assert.match(projectKeyError('1PW') ?? '', /letter/);
    assert.match(projectKeyError('BUG') ?? '', /reserved/);
  });
});
