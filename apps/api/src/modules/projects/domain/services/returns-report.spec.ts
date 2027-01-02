import { buildReturnsReport, type ReturnEvent } from './returns-report';

const dev = { employee_id: 1, name: 'Dev' };
const dev2 = { employee_id: 2, name: 'Other dev' };
const qa = { employee_id: 3, name: 'Tester' };
const ev = (over: Partial<ReturnEvent>): ReturnEvent => ({
  kind: 'task', id: 10, code: 'P-1', title: 'T', reason: 'qa_failed', note: null, at: '2027-01-01T10:00:00.000Z', returned_by: qa, developers: [dev], ...over,
});

describe('returns report', () => {
  const events = [ev({}), ev({ kind: 'bug', id: 5, code: 'BUG-1', at: '2027-01-02T10:00:00.000Z', developers: [dev] }), ev({ id: 11, reason: 'reopened', developers: [dev, dev2], returned_by: null })];

  it('counts per developer and per person who returned the work, newest first', () => {
    const r = buildReturnsReport(events);
    expect(r).toMatchObject({ total: 3, qa_failed: 2, sent_back: 0, reopened: 1 });
    expect(r.items[0].code).toBe('BUG-1');
    expect(r.by_developer).toEqual([
      { ...dev, tasks: 2, bugs: 1, total: 3 },
      { ...dev2, tasks: 1, bugs: 0, total: 1 },
    ]);
    expect(r.by_returner).toEqual([{ ...qa, tasks: 1, bugs: 1, total: 2 }]);
  });

  it('keeps only what a chosen person did or returned', () => {
    expect(buildReturnsReport(events, 2).items.map((i) => i.id)).toEqual([11]);
    expect(buildReturnsReport(events, 3).total).toBe(2);
    expect(buildReturnsReport(events, 99).total).toBe(0);
  });
});
