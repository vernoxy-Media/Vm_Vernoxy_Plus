import test from 'node:test';
import assert from 'node:assert/strict';
import { patchSearch, readAddress } from './address-state';

const DEFAULTS = { q: '', status: 'all', page: '1' };

test('a filter that is not in the address has its default', () => {
  assert.deepEqual(readAddress(new URLSearchParams('status=new'), DEFAULTS), { q: '', status: 'new', page: '1' });
});

test('a change keeps the other parameters and drops a filter that is back at its default', () => {
  assert.equal(patchSearch('?tab=x&status=new&page=3', { page: '1', q: 'TEST' }, DEFAULTS).toString(), 'tab=x&status=new&q=TEST');
});

test('two changes one after the other both stay', () => {
  const first = patchSearch('', { q: 'a' }, DEFAULTS).toString();
  assert.equal(patchSearch(first, { page: '2' }, DEFAULTS).toString(), 'q=a&page=2');
});
