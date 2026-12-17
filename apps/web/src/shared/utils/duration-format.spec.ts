import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WORKING_HOURS,
  formatJiraDuration,
  parseJiraDuration,
} from './duration-format';

describe('shared web duration-format', () => {
  it('parses Jira durations across standard and custom configs', () => {
    assert.deepEqual(parseJiraDuration('1w 2d 3h 30m'), {
      valid: true,
      minutes: 5 * 8 * 60 + 2 * 8 * 60 + 210,
    });
    assert.deepEqual(parseJiraDuration('2h30m'), { valid: true, minutes: 150 });
    assert.deepEqual(parseJiraDuration('1.5h'), { valid: true, minutes: 90 });
    assert.deepEqual(
      parseJiraDuration('1d', { config: { working_hours_per_day: 6, working_days_per_week: 5 } }),
      { valid: true, minutes: 360 },
    );
    assert.equal(parseJiraDuration('bad').valid, false);
  });

  it('formats minutes without empty zero segments', () => {
    assert.equal(formatJiraDuration(0, DEFAULT_WORKING_HOURS), '0m');
    assert.equal(formatJiraDuration(90, DEFAULT_WORKING_HOURS), '1h 30m');
    assert.equal(formatJiraDuration(480, DEFAULT_WORKING_HOURS), '1d');
    assert.equal(formatJiraDuration(2400, DEFAULT_WORKING_HOURS), '1w');
  });
});
