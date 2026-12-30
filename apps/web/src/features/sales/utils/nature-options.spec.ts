import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { industryOfNature, natureFitsIndustry, naturesFor } from './nature-options';

const masters = {
  nature_of_business: ['Trader', 'Spinning Mill', 'Dye Maker'],
  nature_industry_map: { 'Spinning Mill': ['Textile'], 'Dye Maker': ['Textile', 'Chemicals'] },
};

describe('nature of business by industry', () => {
  it('offers the ones of the industry and the ones common to all', () => {
    assert.deepEqual(naturesFor(masters, 'Textile'), ['Trader', 'Spinning Mill', 'Dye Maker']);
    assert.deepEqual(naturesFor(masters, 'Chemicals'), ['Trader', 'Dye Maker']);
    assert.deepEqual(naturesFor(masters, 'Pharma'), ['Trader']);
  });

  it('offers everything until an industry is chosen', () => {
    assert.equal(naturesFor(masters, '').length, 3);
  });

  it('keeps a saved value selectable', () => {
    assert.deepEqual(naturesFor(masters, 'Pharma', 'Old value'), ['Old value', 'Trader']);
  });

  it('knows what fits and which single industry to fill in', () => {
    assert.equal(natureFitsIndustry(masters, 'Spinning Mill', 'Pharma'), false);
    assert.equal(natureFitsIndustry(masters, 'Trader', 'Pharma'), true);
    assert.equal(industryOfNature(masters, 'Spinning Mill'), 'Textile');
    assert.equal(industryOfNature(masters, 'Dye Maker'), null);
    assert.equal(industryOfNature(masters, 'Trader'), null);
  });
});
