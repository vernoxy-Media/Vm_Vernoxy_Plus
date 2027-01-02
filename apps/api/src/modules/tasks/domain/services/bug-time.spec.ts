import { computeBugTimes, totalBugSeconds } from './bug-time';

const t = (m: number) => new Date(Date.UTC(2026, 10, 14, 10, 0, 0) + m * 60_000);

describe('computeBugTimes', () => {
  it('has no time before development starts', () => {
    const r = computeBugTimes([{ at: t(0), to: 'new' }, { at: t(5), to: 'open' }, { at: t(8), to: 'ready_for_dev' }]);
    expect(r).toMatchObject({ dev_closed_seconds: 0, qa_closed_seconds: 0, dev_running_since: null, qa_running_since: null });
  });

  it('keeps the open development stretch as running', () => {
    const r = computeBugTimes([{ at: t(0), to: 'new' }, { at: t(10), to: 'dev_in_progress' }]);
    expect(r.dev_closed_seconds).toBe(0);
    expect(r.dev_running_since).toEqual(t(10));
    expect(totalBugSeconds(r, t(25))).toBe(15 * 60);
  });

  it('adds development and QA stretches', () => {
    const r = computeBugTimes([
      { at: t(0), to: 'new' },
      { at: t(10), to: 'dev_in_progress' },
      { at: t(70), to: 'ready_for_qa' },
      { at: t(80), to: 'qa_in_progress' },
      { at: t(95), to: 'done' },
    ]);
    expect(r.dev_closed_seconds).toBe(60 * 60);
    expect(r.qa_closed_seconds).toBe(15 * 60);
    expect(r.dev_running_since).toBeNull();
    expect(r.qa_running_since).toBeNull();
  });

  it('counts every round when QA fails and the bug goes back to development', () => {
    const r = computeBugTimes([
      { at: t(0), to: 'dev_in_progress' },
      { at: t(30), to: 'ready_for_qa' },
      { at: t(40), to: 'qa_in_progress' },
      { at: t(50), to: 'ready_for_dev' },
      { at: t(60), to: 'dev_in_progress' },
    ]);
    expect(r.dev_closed_seconds).toBe(30 * 60); // first round
    expect(r.qa_closed_seconds).toBe(10 * 60);
    expect(r.dev_running_since).toEqual(t(60)); // second round still open
    expect(totalBugSeconds(r, t(75))).toBe((30 + 10 + 15) * 60);
  });

  it('counts a bug opened again after Done as rework', () => {
    const r = computeBugTimes([
      { at: t(0), to: 'dev_in_progress' },
      { at: t(30), to: 'ready_for_qa' },
      { at: t(40), to: 'qa_in_progress' },
      { at: t(50), to: 'done' },
      { at: t(100), to: 'ready_for_dev' },
      { at: t(110), to: 'dev_in_progress' },
      { at: t(130), to: 'ready_for_qa' },
    ]);
    expect(r).toMatchObject({ rework_count: 1, reopen_count: 1, rework_closed_seconds: 20 * 60, dev_closed_seconds: 50 * 60 });
  });

  it('ignores moves that arrive out of order and repeated statuses', () => {
    const r = computeBugTimes([
      { at: t(20), to: 'ready_for_qa' },
      { at: t(0), to: 'dev_in_progress' },
      { at: t(5), to: 'dev_in_progress' },
    ]);
    expect(r.dev_closed_seconds).toBe(20 * 60);
  });

  it('does not count the time between pause and resume, and lists who did each stretch', () => {
    const r = computeBugTimes([
      { at: t(0), to: 'dev_in_progress', by: 7 },
      { at: t(30), to: 'timer_paused', by: 7 },
      { at: t(90), to: 'timer_resumed', by: 8 },
      { at: t(100), to: 'ready_for_qa', by: 8 },
    ]);
    expect(r.dev_closed_seconds).toBe(40 * 60);
    expect(r.sessions.map((x) => [x.kind, x.seconds / 60, x.by])).toEqual([['development', 30, 7], ['development', 10, 8]]);
  });

  it('is not running while paused, and moving on from a pause adds nothing', () => {
    const paused = computeBugTimes([{ at: t(0), to: 'qa_in_progress' }, { at: t(5), to: 'timer_paused' }]);
    expect(paused).toMatchObject({ qa_closed_seconds: 300, qa_running_since: null });
    expect(totalBugSeconds(paused, t(500))).toBe(300);
    expect(computeBugTimes([{ at: t(0), to: 'qa_in_progress' }, { at: t(5), to: 'timer_paused' }, { at: t(60), to: 'done' }]).qa_closed_seconds).toBe(300);
  });

  it('ignores a pause or resume outside development and QA, and doubles', () => {
    const r = computeBugTimes([
      { at: t(0), to: 'timer_resumed' },
      { at: t(1), to: 'ready_for_dev' },
      { at: t(2), to: 'timer_resumed' },
      { at: t(10), to: 'dev_in_progress' },
      { at: t(20), to: 'timer_paused' },
      { at: t(25), to: 'timer_paused' },
      { at: t(30), to: 'timer_resumed' },
      { at: t(35), to: 'timer_resumed' },
    ]);
    expect(r.dev_closed_seconds).toBe(600);
    expect(r.dev_running_since).toEqual(t(30));
  });
});
