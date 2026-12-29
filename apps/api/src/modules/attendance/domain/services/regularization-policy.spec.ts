import { checkPolicy, earliestAllowedDate, normalizePolicy, parsePolicy, planApprovalLevels, DEFAULT_REGULARIZATION_POLICY } from './regularization-policy';

// 16 Nov 2026, 12:00 in India
const NOW = new Date('2026-11-16T06:30:00.000Z');
const ok = { workDate: '2026-11-14', usedThisMonth: 0, hasNote: true, hasAttachment: true };

describe('normalizePolicy', () => {
  it('uses the defaults for nothing, nonsense and damaged JSON', () => {
    expect(normalizePolicy(null)).toEqual(DEFAULT_REGULARIZATION_POLICY);
    expect(normalizePolicy({ monthly_limit: -1, past_days_limit: 'x', approval_flow: 'boss' })).toEqual(DEFAULT_REGULARIZATION_POLICY);
    expect(parsePolicy('{oops')).toEqual(DEFAULT_REGULARIZATION_POLICY);
  });
  it('keeps 0, which means no limit', () => {
    expect(normalizePolicy({ monthly_limit: 0, past_days_limit: 0 })).toMatchObject({ monthly_limit: 0, past_days_limit: 0 });
  });
});

describe('checkPolicy', () => {
  const policy = DEFAULT_REGULARIZATION_POLICY;
  it('allows the last day inside the window and refuses the one before', () => {
    expect(earliestAllowedDate(policy, NOW)).toBe('2026-11-09');
    expect(checkPolicy(policy, { ...ok, workDate: '2026-11-09' }, NOW)).toBeNull();
    expect(checkPolicy(policy, { ...ok, workDate: '2026-11-08' }, NOW)?.code).toBe('TOO_OLD');
  });
  it('refuses the request after the monthly limit', () => {
    expect(checkPolicy(policy, { ...ok, usedThisMonth: 2 }, NOW)).toBeNull();
    expect(checkPolicy(policy, { ...ok, usedThisMonth: 3 }, NOW)?.code).toBe('MONTHLY_LIMIT');
    expect(checkPolicy({ ...policy, monthly_limit: 0 }, { ...ok, usedThisMonth: 30 }, NOW)).toBeNull();
  });
  it('asks for a note and a proof only when the policy says so', () => {
    expect(checkPolicy(policy, { ...ok, hasNote: false, hasAttachment: false }, NOW)).toBeNull();
    expect(checkPolicy({ ...policy, note_required: true }, { ...ok, hasNote: false }, NOW)?.code).toBe('NOTE_REQUIRED');
    expect(checkPolicy({ ...policy, attachment_required: true }, { ...ok, hasAttachment: false }, NOW)?.code).toBe('ATTACHMENT_REQUIRED');
  });
});

describe('planApprovalLevels', () => {
  it('goes to the manager and then HR', () => {
    expect(planApprovalLevels('manager_hr', 7)).toEqual([
      { level: 1, levelName: 'Reporting Manager', approverId: 7 },
      { level: 2, levelName: 'HR', approverId: null },
    ]);
    expect(planApprovalLevels('manager', 7)).toHaveLength(1);
    expect(planApprovalLevels('hr', 7)).toEqual([{ level: 1, levelName: 'HR', approverId: null }]);
  });
  it('never leaves a request without an approver', () => {
    for (const flow of ['manager_hr', 'manager', 'hr'] as const) {
      expect(planApprovalLevels(flow, null)).toEqual([{ level: 1, levelName: 'HR', approverId: null }]);
    }
  });
});
