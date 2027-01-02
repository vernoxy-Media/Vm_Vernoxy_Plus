import test from 'node:test';
import assert from 'node:assert/strict';
import { isCloseDateOver, parseDealValue, shortInr } from './deal';

test('a deal value is shortened the Indian way', () => {
  assert.equal(shortInr(0), '₹0');
  assert.equal(shortInr(45000), '₹45,000');
  assert.equal(shortInr(250000), '₹2.5L');
  assert.equal(shortInr(1250000), '₹12.5L');
  assert.equal(shortInr(9999999), '₹1Cr');
  assert.equal(shortInr(32500000), '₹3.25Cr');
});

test('the typed value may have commas; empty clears it; text is refused', () => {
  assert.equal(parseDealValue('2,50,000'), 250000);
  assert.equal(parseDealValue(' ₹ 1200.50 '), 1200.5);
  assert.equal(parseDealValue(''), null);
  assert.equal(parseDealValue('-5'), undefined);
  assert.equal(parseDealValue('soon'), undefined);
});

test('only an open lead can be past its close date', () => {
  assert.equal(isCloseDateOver('Qualified', '2027-01-01', '2027-01-02'), true);
  assert.equal(isCloseDateOver('Qualified', '2027-01-02', '2027-01-02'), false);
  assert.equal(isCloseDateOver('Converted', '2027-01-01', '2027-01-02'), false);
  assert.equal(isCloseDateOver('New', null, '2027-01-02'), false);
});
