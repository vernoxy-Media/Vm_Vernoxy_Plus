import { MAX_DEAL_VALUE, readLeadDeal } from './lead-deal.service';

const empty = { expected_value: null, expected_close_date: null };
const today = '2027-01-02';

describe('deal value and expected close date of a lead', () => {
  it('both are optional', () => {
    expect(readLeadDeal({}, empty, today)).toEqual({ deal: empty, errors: [] });
  });

  it('rounds the value to paise and keeps a field that was not sent', () => {
    const saved = { expected_value: 100, expected_close_date: '2027-03-01' };
    expect(readLeadDeal({ expected_value: 2500.456 }, saved, today).deal).toEqual({ expected_value: 2500.46, expected_close_date: '2027-03-01' });
  });

  it('null or an empty text clears a field', () => {
    const saved = { expected_value: 100, expected_close_date: '2027-03-01' };
    expect(readLeadDeal({ expected_value: null, expected_close_date: '' }, saved, today).deal).toEqual(empty);
  });

  it('refuses a negative, unreadable or too large value', () => {
    for (const v of [-1, 'abc', MAX_DEAL_VALUE * 10]) {
      expect(readLeadDeal({ expected_value: v }, empty, today).errors.map((e) => e.field)).toEqual(['expected_value']);
    }
  });

  it('refuses a new date in the past and a date that does not exist', () => {
    for (const d of ['2027-01-01', '2027-02-30', 'soon']) {
      expect(readLeadDeal({ expected_close_date: d }, empty, today).errors.map((e) => e.field)).toEqual(['expected_close_date']);
    }
    expect(readLeadDeal({ expected_close_date: today }, empty, today).errors).toEqual([]);
  });

  it('an old close date may stay while the value is corrected', () => {
    const saved = { expected_value: 100, expected_close_date: '2026-12-01' };
    expect(readLeadDeal({ expected_value: 90, expected_close_date: '2026-12-01' }, saved, today).errors).toEqual([]);
  });
});
