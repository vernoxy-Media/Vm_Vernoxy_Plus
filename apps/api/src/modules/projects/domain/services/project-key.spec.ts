import { firstFreeProjectKey, normalizeProjectKey, projectKeyError, suggestProjectKey } from './project-key';

describe('project keys', () => {
  it('suggests initials for several words and 3 letters for one', () => {
    expect(suggestProjectKey('Pulse Web App')).toBe('PWA');
    expect(suggestProjectKey('Mobile')).toBe('MOB');
    expect(suggestProjectKey('vernoxy-pulse admin portal v2')).toBe('VPAP');
    expect(suggestProjectKey('2026 Website')).toBe('WEB');
  });

  it('falls back to PRJ when nothing usable is left', () => {
    expect(suggestProjectKey('')).toBe('PRJ');
    expect(suggestProjectKey('!!!')).toBe('PRJ');
    expect(suggestProjectKey('Task Sync Kit')).toBe('PRJ');
  });

  it('numbers a key that is already taken', () => {
    expect(firstFreeProjectKey('PWA', new Set())).toBe('PWA');
    expect(firstFreeProjectKey('PWA', new Set(['PWA', 'PWA2']))).toBe('PWA3');
    expect(firstFreeProjectKey('ABCDEFGHIJ', new Set(['ABCDEFGHIJ']))).toBe('ABCDEFGHI2');
  });

  it('accepts Jira-style keys only', () => {
    expect(normalizeProjectKey(' pwa ')).toBe('PWA');
    expect(projectKeyError('PWA')).toBeNull();
    expect(projectKeyError('MOBILE2')).toBeNull();
    expect(projectKeyError('P')).not.toBeNull();
    expect(projectKeyError('2PW')).not.toBeNull();
    expect(projectKeyError('PW-A')).not.toBeNull();
    expect(projectKeyError('ABCDEFGHIJK')).not.toBeNull();
    expect(projectKeyError('TSK')).toMatch(/reserved/);
  });
});
