import test from 'node:test';
import assert from 'node:assert/strict';
import { gstTermsConflict, termsWithGstIncluded } from './gst-terms';

const STANDARD =
  '<p><strong>1. Pricing &amp; Taxes:</strong><br>All prices mentioned in this quotation are exclusive of applicable taxes. GST and any other statutory charges will be levied extra, as per prevailing government norms.</p>';

test('the standard terms contradict a total that includes GST', () => {
  assert.match(gstTermsConflict(STANDARD, 18) ?? '', /includes 18% GST/);
  assert.equal(gstTermsConflict(STANDARD, 0), null);
});

test('terms that say GST is included contradict a total without it', () => {
  assert.ok(gstTermsConflict('<p>Prices are inclusive of GST.</p>', 0));
  assert.equal(gstTermsConflict('<p>Prices are inclusive of GST.</p>', 18), null);
});

test('terms that say nothing about tax never warn', () => {
  assert.equal(gstTermsConflict('<p>50% advance is required.</p>', 18), null);
  assert.equal(gstTermsConflict('', 18), null);
});

test('the corrected sentence agrees with the total', () => {
  const fixed = termsWithGstIncluded(STANDARD, 18)!;
  assert.match(fixed, /includes GST at 18%/);
  assert.equal(gstTermsConflict(fixed, 18), null);
  assert.equal(termsWithGstIncluded('<p>Taxes extra.</p>', 18), null);
});
